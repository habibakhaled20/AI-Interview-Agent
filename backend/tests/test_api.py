from io import BytesIO
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import profile as profile_module
from app import reports as reports_module
from app.ai import get_llm_config
from app.main import app
from app.rag import _should_skip_ollama_embeddings
from app.reports import build_qa_pairs, extract_json_object, normalize_report
from app.supabase_client import _headers as supabase_headers
from app.supabase_client import is_supabase_enabled


@pytest.fixture
def supabase_store(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://demo-project.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_dummy_test_key")

    stores = {
        "profile_cvs": {},
        "interview_sessions": {},
        "interview_reports": {},
    }

    def fake_select(table, params):
        store = stores[table]
        if table == "profile_cvs":
            uid = params["user_id"].removeprefix("eq.")
            return [store[uid]] if uid in store else []
        if table == "interview_sessions":
            sid = params["session_id"].removeprefix("eq.")
            return [store[sid]] if sid in store else []
        if table == "interview_reports":
            if "report_id" in params:
                rid = params["report_id"].removeprefix("eq.")
                row = store.get(rid)
                if not row:
                    return []
                if "user_id" in params and row["user_id"] != params["user_id"].removeprefix("eq."):
                    return []
                return [{"report_json": row["report_json"]}]
            uid = params["user_id"].removeprefix("eq.")
            return [r for r in store.values() if r["user_id"] == uid]
        return []

    def fake_upsert(table, payload, *, on_conflict=None):
        key_field = "user_id" if table == "profile_cvs" else "session_id"
        stores[table][payload[key_field]] = payload
        return payload

    def fake_insert(table, payload):
        stores[table][payload["report_id"]] = payload
        return payload

    def fake_delete(table, params):
        store = stores[table]
        if table == "profile_cvs":
            uid = params["user_id"].removeprefix("eq.")
            return 1 if store.pop(uid, None) else 0
        if table == "interview_reports":
            rid = params["report_id"].removeprefix("eq.")
            row = store.get(rid)
            if not row:
                return 0
            if "user_id" in params and row["user_id"] != params["user_id"].removeprefix("eq."):
                return 0
            store.pop(rid)
            return 1
        return 0

    with (
        patch("app.profile.supabase_select", side_effect=fake_select),
        patch("app.profile.supabase_upsert", side_effect=fake_upsert),
        patch("app.profile.supabase_delete", side_effect=fake_delete),
        patch("app.interview.supabase_select", side_effect=fake_select),
        patch("app.interview.supabase_upsert", side_effect=fake_upsert),
        patch("app.reports.supabase_select", side_effect=fake_select),
        patch("app.reports.supabase_insert", side_effect=fake_insert),
        patch("app.reports.supabase_delete", side_effect=fake_delete),
    ):
        yield stores


@pytest.fixture
def client(supabase_store):
    return TestClient(app)


def test_health_and_jobs(client):
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json() == {"status": "healthy"}

    jobs_resp = client.get("/api/interview/jobs")
    assert jobs_resp.status_code == 200
    jobs = jobs_resp.json()["jobs"]
    assert len(jobs) == 8
    assert any(job["id"] == "ml-engineer" for job in jobs)


def test_extract_json_object_and_normalize_report():
    raw = 'Here is the result:\n```json\n{"overall_score": 120, "strengths": ["Clear reasoning"], "question_breakdown": [{"question_number": 1, "score": 82, "feedback": "Good explanation"}]}\n```'
    parsed = extract_json_object(raw)
    assert parsed is not None
    assert parsed["overall_score"] == 120

    qa_pairs = [
        {"question_number": 1, "question": "What is overfitting?", "answer": "When a model memorizes training data and fails to generalize."},
    ]
    normalized = normalize_report(parsed, qa_pairs, "Junior Machine Learning Engineer")
    assert normalized["overall_score"] == 100
    assert len(normalized["dimension_scores"]) == 4
    assert normalized["question_breakdown"][0]["question"] == "What is overfitting?"
    assert normalized["question_breakdown"][0]["score"] == 82
    assert normalized["strengths"] == ["Clear reasoning"]


def test_build_qa_pairs():
    messages = [
        {"role": "assistant", "content": "Tell me about overfitting."},
        {"role": "user", "content": "It happens when variance is too high."},
        {"role": "assistant", "content": "How do you fix it?"},
        {"role": "user", "content": "Regularization and more data."},
        {"role": "assistant", "content": "Great, what about cross-validation?"},
    ]
    pairs = build_qa_pairs(messages)
    assert len(pairs) == 2
    assert pairs[0]["question_number"] == 1
    assert pairs[1]["answer"] == "Regularization and more data."


def test_full_interview_and_report_lifecycle(client, supabase_store):
    profile_id = str(uuid4())
    fake_cv = BytesIO(b"Python PyTorch machine learning engineer with RAG project experience.")

    mock_ask = AsyncMock(side_effect=[
        "Welcome! Can you explain how you reduced overfitting in your PyTorch project?",
        "Nice point about dropout. How would you prevent data leakage during preprocessing?",
    ])
    mock_report = AsyncMock(return_value=(
        {
            "overall_score": 81,
            "readiness_level": "Interview Ready",
            "summary": "Solid technical foundation with clear ML reasoning.",
            "dimension_scores": [
                {"name": "Technical Accuracy", "score": 82, "comment": "Accurate concepts."},
                {"name": "Depth & Reasoning", "score": 78, "comment": "Good use of trade-offs."},
                {"name": "Communication Clarity", "score": 85, "comment": "Clear and structured."},
                {"name": "Role & CV Alignment", "score": 79, "comment": "Grounded in CV project."},
            ],
            "strengths": ["Clear explanation of overfitting."],
            "weaknesses": ["Could quantify validation gains."],
            "improvements": ["Share concrete metrics from experiments."],
            "question_breakdown": [
                {
                    "question_number": 1,
                    "question": "Welcome! Can you explain how you reduced overfitting in your PyTorch project?",
                    "answer": "I used dropout, early stopping, and L2 regularization because validation loss diverged.",
                    "score": 81,
                    "feedback": "Directly addressed the question with reasoning.",
                    "improvement": "Mention the exact validation score improvement.",
                }
            ],
        },
        "ai",
    ))

    with (
        patch("app.interview.retrieve_questions", new=AsyncMock(return_value=([], "keyword"))),
        patch("app.interview.ask_ai", new=mock_ask),
        patch("app.interview.generate_interview_report", new=mock_report),
    ):
        start = client.post(
            "/api/interview/start",
            headers={"X-Profile-ID": profile_id},
            data={"job_role": "ml-engineer"},
            files={"cv": ("resume.txt", fake_cv, "text/plain")},
        )
        assert start.status_code == 200
        session_id = start.json()["session_id"]
        assert session_id in supabase_store["interview_sessions"]

        # Report before answering returns 400
        early_report = client.post(
            f"/api/interview/{session_id}/report",
            headers={"X-Profile-ID": profile_id},
        )
        assert early_report.status_code == 400

        # Blank answer is rejected cleanly
        blank_answer = client.post(
            f"/api/interview/{session_id}/answer",
            json={"message": "   "},
        )
        assert blank_answer.status_code == 400

        # Submit valid answer
        ans = client.post(
            f"/api/interview/{session_id}/answer",
            json={"message": "I used dropout, early stopping, and L2 regularization because validation loss diverged."},
        )
        assert ans.status_code == 200
        assert len(supabase_store["interview_sessions"][session_id]["messages"]) == 3

        # Generate report
        rep = client.post(
            f"/api/interview/{session_id}/report",
            headers={"X-Profile-ID": profile_id},
        )
        assert rep.status_code == 200
        report_data = rep.json()
        assert report_data["overall_score"] == 81
        assert report_data["generation_mode"] == "ai"
        assert report_data["questions_answered"] == 1
        report_id = report_data["report_id"]

        # Repeated request returns cached report without calling LLM again
        rep_cached = client.post(
            f"/api/interview/{session_id}/report",
            headers={"X-Profile-ID": profile_id},
        )
        assert rep_cached.status_code == 200
        assert rep_cached.json()["report_id"] == report_id
        assert mock_report.await_count == 1

    # Persisted reports appear in list and detail endpoints
    listing = client.get("/api/interview/reports", headers={"X-Profile-ID": profile_id})
    assert listing.status_code == 200
    assert len(listing.json()["reports"]) == 1

    detail = client.get(f"/api/interview/reports/{report_id}", headers={"X-Profile-ID": profile_id})
    assert detail.status_code == 200
    assert detail.json()["report_id"] == report_id

    # Delete removes it
    deleted = client.delete(f"/api/interview/reports/{report_id}", headers={"X-Profile-ID": profile_id})
    assert deleted.status_code == 200
    assert client.get("/api/interview/reports", headers={"X-Profile-ID": profile_id}).json()["reports"] == []


def test_llm_provider_resolution_and_rag_skip(monkeypatch):
    for key in ("LLM_PROVIDER", "GROQ_API_KEY", "GEMINI_API_KEY", "LLM_API_KEY", "OLLAMA_BASE_URL", "OLLAMA_EMBED_URL"):
        monkeypatch.delenv(key, raising=False)

    assert get_llm_config()["provider"] == "ollama"
    assert _should_skip_ollama_embeddings() is False

    monkeypatch.setenv("GROQ_API_KEY", "test-groq-key")
    cfg = get_llm_config()
    assert cfg["provider"] == "groq"
    assert cfg["url"] == "https://api.groq.com/openai/v1/chat/completions"
    assert _should_skip_ollama_embeddings() is True

    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    cfg = get_llm_config()
    assert cfg["provider"] == "gemini"
    assert _should_skip_ollama_embeddings() is True

    monkeypatch.setenv("OLLAMA_EMBED_URL", "http://my-ollama:11434/api/embed")
    assert _should_skip_ollama_embeddings() is False


def test_supabase_storage_paths(client, monkeypatch):
    assert is_supabase_enabled() is True
    secret_headers = supabase_headers()
    assert secret_headers["apikey"] == "sb_secret_dummy_test_key"
    assert "Authorization" not in secret_headers

    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "eyJ.legacy.jwt")
    jwt_headers = supabase_headers()
    assert jwt_headers["Authorization"] == "Bearer eyJ.legacy.jwt"

    profile_id = str(uuid4())
    pdf_bytes = b"%PDF-1.4\n%test cv\n"

    saved = client.put(
        "/api/profile/cv",
        headers={"X-Profile-ID": profile_id},
        files={"file": ("cv.pdf", BytesIO(pdf_bytes), "application/pdf")},
    )
    assert saved.status_code == 200
    assert saved.json()["cv"]["file_name"] == "cv.pdf"

    fetched = client.get("/api/profile/cv", headers={"X-Profile-ID": profile_id})
    assert fetched.status_code == 200
    assert fetched.json()["cv"]["file_name"] == "cv.pdf"

    decoded = profile_module.get_saved_cv(profile_id)
    assert decoded is not None
    assert decoded["content"] == pdf_bytes

    saved_report = reports_module.save_report(
        user_id=profile_id,
        session_id="sess-1",
        job_id="ml-engineer",
        job_title="Junior Machine Learning Engineer",
        cv_file_name="cv.pdf",
        questions_answered=1,
        report_data={
            "overall_score": 80,
            "readiness_level": "Interview Ready",
            "summary": "Great session.",
            "dimension_scores": [],
            "strengths": ["Clear"],
            "weaknesses": ["Brief"],
            "improvements": ["Add metrics"],
            "question_breakdown": [],
        },
        generation_mode="ai",
    )
    rid = saved_report["report_id"]
    assert len(reports_module.list_reports(profile_id)) == 1
    assert reports_module.get_report(rid, user_id=profile_id)["overall_score"] == 80
    assert reports_module.delete_report(rid, user_id=profile_id) is True

    removed = client.delete("/api/profile/cv", headers={"X-Profile-ID": profile_id})
    assert removed.status_code == 200
    assert client.get("/api/profile/cv", headers={"X-Profile-ID": profile_id}).json()["cv"] is None
