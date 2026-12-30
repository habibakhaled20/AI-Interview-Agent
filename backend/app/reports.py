from contextlib import closing
from datetime import datetime, timezone
import json
import re
import sqlite3
from typing import Any
from uuid import uuid4

from app import profile as profile_module
from app.supabase_client import (
    is_supabase_enabled,
    supabase_delete,
    supabase_insert,
    supabase_select,
)

DEFAULT_DIMENSIONS = [
    ("Technical Accuracy", "Correctness of core concepts and terminology."),
    ("Depth & Reasoning", "Explanation of trade-offs, implementation details, and why decisions work."),
    ("Communication Clarity", "Structure, conciseness, and ease of following each answer."),
    ("Role & CV Alignment", "Connection between answers, the target job role, and CV experience."),
]


def _clamp_score(value: Any, default: int = 60) -> int:
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return default
    return max(0, min(100, int(round(numeric))))


def readiness_label(score: int) -> str:
    if score >= 85:
        return "Strong Hire Ready"
    if score >= 70:
        return "Interview Ready"
    if score >= 50:
        return "Developing"
    return "Needs Practice"


def _connect_db() -> sqlite3.Connection:
    db_path = profile_module.DATABASE_PATH
    db_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(db_path)
    connection.row_factory = sqlite3.Row
    connection.execute(
        """CREATE TABLE IF NOT EXISTS interview_reports (
            report_id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            session_id TEXT NOT NULL,
            job_id TEXT NOT NULL,
            job_title TEXT NOT NULL,
            cv_file_name TEXT,
            created_at TEXT NOT NULL,
            questions_answered INTEGER NOT NULL,
            overall_score INTEGER NOT NULL,
            readiness_level TEXT NOT NULL,
            summary TEXT NOT NULL,
            generation_mode TEXT NOT NULL,
            report_json TEXT NOT NULL
        )"""
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_interview_reports_user_created "
        "ON interview_reports (user_id, created_at DESC)"
    )
    return connection


def build_qa_pairs(messages: list[dict]) -> list[dict]:
    pairs: list[dict] = []
    pending_question: str | None = None

    for item in messages:
        role = item.get("role")
        content = (item.get("content") or "").strip()
        if not content:
            continue

        if role == "assistant":
            pending_question = content
        elif role == "user" and pending_question:
            pairs.append({
                "question_number": len(pairs) + 1,
                "question": pending_question,
                "answer": content,
            })
            pending_question = None

    return pairs


def extract_json_object(raw_text: str) -> dict | None:
    text = (raw_text or "").strip()
    if not text:
        return None

    # Strip markdown code fences if present
    fenced = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, flags=re.DOTALL | re.IGNORECASE)
    if fenced:
        text = fenced.group(1).strip()

    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else None
    except ValueError:
        pass

    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        try:
            parsed = json.loads(text[start : end + 1])
            return parsed if isinstance(parsed, dict) else None
        except ValueError:
            return None

    return None


def _clean_string_list(value: Any, fallback: list[str], max_items: int = 6) -> list[str]:
    if not isinstance(value, list):
        return fallback
    cleaned = [str(item).strip() for item in value if str(item).strip()]
    return cleaned[:max_items] if cleaned else fallback


def _score_answer_heuristic(answer: str) -> tuple[int, str, str]:
    words = re.findall(r"[a-zA-Z0-9+#.-]+", answer)
    word_count = len(words)
    lower = answer.lower()

    if word_count <= 4 or any(
        phrase in lower
        for phrase in ("i don't know", "idk", "not sure", "no idea", "skip")
    ):
        return (
            35,
            "This response was very brief or expressed uncertainty, so key technical details were missing.",
            "Give a direct definition first, then walk through one concrete example from a project or coursework.",
        )

    has_reasoning = any(
        marker in lower
        for marker in ("because", "therefore", "trade-off", "tradeoff", "for example", "however", "whereas", "result", "improved", "reduced")
    )
    has_metrics = bool(re.search(r"\b\d+(?:\.\d+)?%|\b\d+x\b|\bms\b|\baccuracy\b|\bf1\b|\blatency\b", lower))

    score = 52 + min(word_count, 75) * 0.4
    if has_reasoning:
        score += 10
    if has_metrics:
        score += 6
    final_score = _clamp_score(score)

    if final_score >= 78:
        feedback = "Strong, well-developed answer with clear reasoning and relevant technical detail."
        improvement = "Tighten the structure (problem -> approach -> trade-off -> result) to sound even sharper."
    elif final_score >= 60:
        feedback = "Good foundational answer that addresses the question, though it could go deeper on specifics."
        improvement = "Include concrete implementation details, edge cases, or measurable outcomes to strengthen this answer."
    else:
        feedback = "Your answer touches on the topic but is somewhat short and leaves out important technical reasoning."
        improvement = "Expand on how the concept works under the hood and why you would choose it over alternatives."

    return final_score, feedback, improvement


def build_fallback_report(qa_pairs: list[dict], job_title: str) -> dict:
    breakdown = []
    scores = []
    detailed_count = 0
    reasoning_count = 0

    for pair in qa_pairs:
        score, feedback, improvement = _score_answer_heuristic(pair["answer"])
        scores.append(score)
        words = len(re.findall(r"[a-zA-Z0-9+#.-]+", pair["answer"]))
        if words >= 25:
            detailed_count += 1
        if any(
            marker in pair["answer"].lower()
            for marker in ("because", "trade-off", "tradeoff", "for example", "however", "whereas")
        ):
            reasoning_count += 1

        breakdown.append({
            "question_number": pair["question_number"],
            "question": pair["question"],
            "answer": pair["answer"],
            "score": score,
            "feedback": feedback,
            "improvement": improvement,
        })

    overall = _clamp_score(sum(scores) / len(scores)) if scores else 0
    total = max(len(qa_pairs), 1)
    depth_score = _clamp_score(48 + (detailed_count / total) * 28 + (reasoning_count / total) * 16)
    clarity_score = _clamp_score(overall + 4 if detailed_count >= 1 else overall - 4)
    alignment_score = _clamp_score(overall + 2 if total >= 3 else overall - 3)

    dimension_scores = [
        {
            "name": "Technical Accuracy",
            "score": overall,
            "comment": "Estimated from answer completeness across the completed session (enable Ollama for full semantic grading).",
        },
        {
            "name": "Depth & Reasoning",
            "score": depth_score,
            "comment": f"{reasoning_count} of {len(qa_pairs)} answer(s) included explicit reasoning, examples, or trade-offs.",
        },
        {
            "name": "Communication Clarity",
            "score": clarity_score,
            "comment": f"Averaged {sum(len(p['answer'].split()) for p in qa_pairs) // total} words per answer.",
        },
        {
            "name": "Role & CV Alignment",
            "score": alignment_score,
            "comment": f"Evaluated against the {job_title} session transcript.",
        },
    ]

    strengths = []
    weaknesses = []
    if detailed_count > 0:
        strengths.append(f"Provided substantive responses on {detailed_count} of {len(qa_pairs)} question(s).")
    if reasoning_count > 0:
        strengths.append("Used reasoning cues and examples to justify your approach.")
    if len(qa_pairs) >= 3:
        strengths.append(f"Sustained a multi-turn {job_title} practice session.")
    if not strengths:
        strengths.append("Completed the interview session and established a baseline for improvement.")

    if detailed_count < len(qa_pairs):
        weaknesses.append("Some answers were brief and could include deeper technical justification.")
    if reasoning_count < len(qa_pairs):
        weaknesses.append("Trade-offs, failure modes, and concrete examples were missing in several responses.")
    if len(qa_pairs) < 3:
        weaknesses.append("Short interview session—answer more follow-up questions for a fuller evaluation.")
    if not weaknesses:
        weaknesses.append("Continue practicing tougher follow-ups and edge-case scenarios.")

    improvements = [
        "Structure answers clearly: state the concept, explain how it works, give a project example, and mention one trade-off.",
        f"Review core {job_title} fundamentals and practice quantifying results (accuracy, latency, scale, or impact).",
        "Run another session with at least 4–6 answers and re-check your report once Ollama AI grading is available.",
    ]

    return {
        "overall_score": overall,
        "readiness_level": readiness_label(overall),
        "summary": (
            f"Quick structured feedback for your {job_title} interview across "
            f"{len(qa_pairs)} answered question(s). Estimated readiness score is {overall}/100 "
            f"({readiness_label(overall)}). Note: full AI evaluation was unavailable, so this report "
            "uses automated transcript analysis as a fallback."
        ),
        "dimension_scores": dimension_scores,
        "strengths": strengths,
        "weaknesses": weaknesses,
        "improvements": improvements,
        "question_breakdown": breakdown,
    }


def normalize_report(raw: dict, qa_pairs: list[dict], job_title: str) -> dict:
    fallback = build_fallback_report(qa_pairs, job_title)

    # Normalize dimension scores
    raw_dims = raw.get("dimension_scores")
    dimension_scores: list[dict] = []
    if isinstance(raw_dims, list):
        for idx, item in enumerate(raw_dims[:4]):
            if not isinstance(item, dict):
                continue
            default_name, default_comment = DEFAULT_DIMENSIONS[min(idx, len(DEFAULT_DIMENSIONS) - 1)]
            dimension_scores.append({
                "name": str(item.get("name") or default_name).strip(),
                "score": _clamp_score(item.get("score"), fallback["overall_score"]),
                "comment": str(item.get("comment") or default_comment).strip(),
            })

    if len(dimension_scores) < len(DEFAULT_DIMENSIONS):
        existing_names = {d["name"].lower() for d in dimension_scores}
        for dim in fallback["dimension_scores"]:
            if len(dimension_scores) >= 4:
                break
            if dim["name"].lower() not in existing_names:
                dimension_scores.append(dim)

    # Normalize question-by-question breakdown mapped to actual transcript Q&A pairs
    raw_breakdown = raw.get("question_breakdown")
    raw_by_num: dict[int, dict] = {}
    if isinstance(raw_breakdown, list):
        for idx, entry in enumerate(raw_breakdown, start=1):
            if not isinstance(entry, dict):
                continue
            try:
                num = int(entry.get("question_number", idx))
            except (TypeError, ValueError):
                num = idx
            raw_by_num[num] = entry

    breakdown = []
    for pair in qa_pairs:
        num = pair["question_number"]
        fb_entry = fallback["question_breakdown"][num - 1]
        ai_entry = raw_by_num.get(num, {})
        breakdown.append({
            "question_number": num,
            "question": pair["question"],
            "answer": pair["answer"],
            "score": _clamp_score(ai_entry.get("score"), fb_entry["score"]),
            "feedback": str(ai_entry.get("feedback") or fb_entry["feedback"]).strip(),
            "improvement": str(ai_entry.get("improvement") or fb_entry["improvement"]).strip(),
        })

    default_overall = (
        _clamp_score(sum(d["score"] for d in dimension_scores) / len(dimension_scores))
        if dimension_scores
        else fallback["overall_score"]
    )
    overall_score = _clamp_score(raw.get("overall_score"), default_overall)

    raw_readiness = str(raw.get("readiness_level") or "").strip()
    readiness = raw_readiness if raw_readiness else readiness_label(overall_score)
    summary = str(raw.get("summary") or fallback["summary"]).strip()

    return {
        "overall_score": overall_score,
        "readiness_level": readiness,
        "summary": summary,
        "dimension_scores": dimension_scores,
        "strengths": _clean_string_list(raw.get("strengths"), fallback["strengths"]),
        "weaknesses": _clean_string_list(raw.get("weaknesses"), fallback["weaknesses"]),
        "improvements": _clean_string_list(raw.get("improvements"), fallback["improvements"]),
        "question_breakdown": breakdown,
    }


def save_report(
    *,
    user_id: str,
    session_id: str,
    job_id: str,
    job_title: str,
    cv_file_name: str | None,
    questions_answered: int,
    report_data: dict,
    generation_mode: str,
) -> dict:
    report_id = str(uuid4())
    created_at = datetime.now(timezone.utc).isoformat()

    full_report = {
        "report_id": report_id,
        "session_id": session_id,
        "job_id": job_id,
        "job_title": job_title,
        "cv_file_name": cv_file_name,
        "created_at": created_at,
        "questions_answered": questions_answered,
        "overall_score": report_data["overall_score"],
        "readiness_level": report_data["readiness_level"],
        "summary": report_data["summary"],
        "dimension_scores": report_data["dimension_scores"],
        "strengths": report_data["strengths"],
        "weaknesses": report_data["weaknesses"],
        "improvements": report_data["improvements"],
        "question_breakdown": report_data["question_breakdown"],
        "generation_mode": generation_mode,
    }

    if is_supabase_enabled():
        supabase_insert(
            "interview_reports",
            {
                "report_id": report_id,
                "user_id": user_id,
                "session_id": session_id,
                "job_id": job_id,
                "job_title": job_title,
                "cv_file_name": cv_file_name,
                "created_at": created_at,
                "questions_answered": questions_answered,
                "overall_score": full_report["overall_score"],
                "readiness_level": full_report["readiness_level"],
                "summary": full_report["summary"],
                "generation_mode": generation_mode,
                "report_json": full_report,
            },
        )
        return full_report

    with closing(_connect_db()) as connection, connection:
        connection.execute(
            """INSERT INTO interview_reports (
                report_id, user_id, session_id, job_id, job_title, cv_file_name,
                created_at, questions_answered, overall_score, readiness_level,
                summary, generation_mode, report_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                report_id,
                user_id,
                session_id,
                job_id,
                job_title,
                cv_file_name,
                created_at,
                questions_answered,
                full_report["overall_score"],
                full_report["readiness_level"],
                full_report["summary"],
                generation_mode,
                json.dumps(full_report),
            ),
        )

    return full_report


def list_reports(user_id: str) -> list[dict]:
    if is_supabase_enabled():
        return supabase_select(
            "interview_reports",
            {
                "select": (
                    "report_id,session_id,job_id,job_title,cv_file_name,"
                    "created_at,questions_answered,overall_score,readiness_level,"
                    "summary,generation_mode"
                ),
                "user_id": f"eq.{user_id}",
                "order": "created_at.desc",
            },
        )

    with closing(_connect_db()) as connection, connection:
        rows = connection.execute(
            """SELECT report_id, session_id, job_id, job_title, cv_file_name,
                      created_at, questions_answered, overall_score, readiness_level,
                      summary, generation_mode
               FROM interview_reports
               WHERE user_id = ?
               ORDER BY created_at DESC""",
            (user_id,),
        ).fetchall()
    return [dict(row) for row in rows]


def get_report(report_id: str, user_id: str | None = None) -> dict | None:
    if is_supabase_enabled():
        params = {
            "select": "report_json",
            "report_id": f"eq.{report_id}",
            "limit": "1",
        }
        if user_id:
            params["user_id"] = f"eq.{user_id}"
        rows = supabase_select("interview_reports", params)
        if not rows:
            return None
        payload = rows[0].get("report_json")
        if isinstance(payload, str):
            return json.loads(payload)
        return payload if isinstance(payload, dict) else None

    with closing(_connect_db()) as connection, connection:
        if user_id:
            row = connection.execute(
                "SELECT report_json FROM interview_reports WHERE report_id = ? AND user_id = ?",
                (report_id, user_id),
            ).fetchone()
        else:
            row = connection.execute(
                "SELECT report_json FROM interview_reports WHERE report_id = ?",
                (report_id,),
            ).fetchone()
    if row is None:
        return None
    return json.loads(row["report_json"])


def delete_report(report_id: str, user_id: str) -> bool:
    if is_supabase_enabled():
        deleted_count = supabase_delete(
            "interview_reports",
            {
                "report_id": f"eq.{report_id}",
                "user_id": f"eq.{user_id}",
            },
        )
        return deleted_count > 0

    with closing(_connect_db()) as connection, connection:
        cursor = connection.execute(
            "DELETE FROM interview_reports WHERE report_id = ? AND user_id = ?",
            (report_id, user_id),
        )
        return cursor.rowcount > 0
