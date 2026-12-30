
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
import re
from uuid import uuid4
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile

from fastapi import APIRouter, File, Form, Header, HTTPException, UploadFile
from pypdf import PdfReader

from app.models import (
    InterviewMessage,
    InterviewReport,
    InterviewResponse,
    ReportsListResponse,
)
from app.ai import ask_ai, generate_interview_report
from app.profile import get_saved_cv, get_user_id
from app.rag import get_job, list_jobs, retrieve_questions
from app.reports import (
    build_qa_pairs,
    delete_report,
    get_report,
    list_reports,
    save_report,
)
from app.supabase_client import (
    is_supabase_enabled,
    supabase_select,
    supabase_upsert,
)


router = APIRouter(
    prefix="/interview",
    tags=["Interview"]
)

WORD_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

# In-memory session fallback when Supabase is not configured
interviews = {}


def _load_session(session_id: str) -> dict | None:
    if is_supabase_enabled():
        rows = supabase_select(
            "interview_sessions",
            {
                "select": (
                    "session_id,user_id,job_id,job_title,job_description,"
                    "cv_file_name,cv_text,messages,used_question_ids,"
                    "report_id,report_message_count"
                ),
                "session_id": f"eq.{session_id}",
                "limit": "1",
            },
        )
        if not rows:
            return None
        row = rows[0]
        return {
            "messages": list(row.get("messages") or []),
            "cv_text": row.get("cv_text") or "",
            "cv_file_name": row.get("cv_file_name"),
            "job_id": row.get("job_id") or "",
            "job_title": row.get("job_title") or "",
            "job_description": row.get("job_description") or "",
            "used_question_ids": set(row.get("used_question_ids") or []),
            "user_id": row.get("user_id"),
            "report_id": row.get("report_id"),
            "report_message_count": int(row.get("report_message_count") or 0),
        }
    return interviews.get(session_id)


def _save_session(session_id: str, session: dict) -> None:
    if is_supabase_enabled():
        supabase_upsert(
            "interview_sessions",
            {
                "session_id": session_id,
                "user_id": session.get("user_id"),
                "job_id": session.get("job_id") or "",
                "job_title": session.get("job_title") or "",
                "job_description": session.get("job_description") or "",
                "cv_file_name": session.get("cv_file_name"),
                "cv_text": session.get("cv_text") or "",
                "messages": list(session.get("messages") or []),
                "used_question_ids": sorted(session.get("used_question_ids") or []),
                "report_id": session.get("report_id"),
                "report_message_count": int(session.get("report_message_count") or 0),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
            on_conflict="session_id",
        )
        return
    interviews[session_id] = session


def clean_cv_text(text: str) -> str:
    text = text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    lines = [line.strip() for line in text.split("\n")]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def extract_cv_text(content: bytes, file_type: str, source_label: str = "selected") -> str:

    if file_type == "PDF":
        try:
            reader = PdfReader(BytesIO(content))
            if reader.is_encrypted:
                raise HTTPException(
                    status_code=415,
                    detail=f"The {source_label} PDF is password-protected and could not be read."
                )
            extracted = "\n".join(
                page.extract_text() or ""
                for page in reader.pages
            )
            return clean_cv_text(extracted)
        except HTTPException:
            raise
        except Exception as error:
            raise HTTPException(
                status_code=415,
                detail=f"The {source_label} PDF could not be read."
            ) from error

    if file_type == "DOCX":
        try:
            with ZipFile(BytesIO(content)) as archive:
                document = ElementTree.fromstring(
                    archive.read("word/document.xml")
                )

            paragraphs = []
            for paragraph in document.iter(f"{WORD_NS}p"):
                runs = [
                    node.text or ""
                    for node in paragraph.iter(f"{WORD_NS}t")
                ]
                line = "".join(runs).strip()
                if line:
                    paragraphs.append(line)

            return clean_cv_text("\n".join(paragraphs))

        except (BadZipFile, KeyError, ElementTree.ParseError) as error:
            raise HTTPException(
                status_code=415,
                detail=f"The {source_label} DOCX CV could not be read."
            ) from error

    return clean_cv_text(content.decode("utf-8", errors="replace"))


@router.get("/jobs")
async def get_jobs():
    return {"jobs": list_jobs()}


@router.get("/reports", response_model=ReportsListResponse)
async def get_saved_reports(x_profile_id: str | None = Header(default=None)):
    user_id = get_user_id(x_profile_id)
    return ReportsListResponse(reports=list_reports(user_id))


@router.get("/reports/{report_id}", response_model=InterviewReport)
async def get_saved_report(
    report_id: str,
    x_profile_id: str | None = Header(default=None),
):
    user_id = get_user_id(x_profile_id) if x_profile_id else None
    report = get_report(report_id, user_id=user_id)
    if report is None:
        raise HTTPException(status_code=404, detail="Interview report not found.")
    return InterviewReport(**report)


@router.delete("/reports/{report_id}")
async def remove_saved_report(
    report_id: str,
    x_profile_id: str | None = Header(default=None),
):
    user_id = get_user_id(x_profile_id)
    deleted = delete_report(report_id, user_id=user_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Interview report not found.")
    return {"success": True}


@router.post("/start", response_model=InterviewResponse)
async def start_interview(
    job_role: str = Form(...),
    cv: UploadFile | None = File(default=None),
    x_profile_id: str | None = Header(default=None),
):

    job = get_job(job_role.strip())
    if job is None:
        raise HTTPException(
            status_code=400,
            detail="Please choose a valid target job role."
        )

    session_id = str(uuid4())

    # Start with an empty conversation history
    messages = []

    cv_text = ""
    cv_file_name = None
    user_id = get_user_id(x_profile_id) if x_profile_id else None

    # Read uploaded CV or retrieve saved CV
    if cv is not None:

        cv_file_name = Path(cv.filename or "uploaded_cv").name
        file_name = cv_file_name.lower()

        content = await cv.read(5 * 1024 * 1024 + 1)

        if not content:
            raise HTTPException(
                status_code=400,
                detail="The selected CV file is empty."
            )

        if len(content) > 5 * 1024 * 1024:
            raise HTTPException(
                status_code=413,
                detail="CV file must be smaller than 5 MB."
            )

        if file_name.endswith(".pdf"):
            if not content.startswith(b"%PDF-"):
                raise HTTPException(
                    status_code=415,
                    detail="The selected file is not a valid PDF."
                )
            file_type = "PDF"

        elif file_name.endswith(".docx"):
            file_type = "DOCX"

        elif file_name.endswith((".txt", ".md")) or cv.content_type in {
            "text/plain",
            "text/markdown"
        }:
            file_type = "TEXT"

        else:
            raise HTTPException(
                status_code=415,
                detail="Please upload a TXT, Markdown, PDF, or DOCX CV file."
            )

        cv_text = extract_cv_text(content, file_type, source_label="selected")

    else:

        if not x_profile_id:
            raise HTTPException(
                status_code=400,
                detail="Upload a CV here or save one to your Profile first."
            )

        user_id = get_user_id(x_profile_id)

        saved_cv = get_saved_cv(user_id)

        if saved_cv is None:
            raise HTTPException(
                status_code=404,
                detail="No saved CV found. Upload one here or save one in your Profile."
            )

        cv_file_name = saved_cv["file_name"]
        cv_text = extract_cv_text(
            saved_cv["content"],
            saved_cv["file_type"],
            source_label="saved"
        )

    if not cv_text.strip():
        raise HTTPException(
            status_code=422,
            detail="Could not extract readable text from your CV. Please upload a text-based PDF, DOCX, TXT, or Markdown file."
        )

    # Retrieve top job-specific questions from RAG based on the candidate's CV
    rag_questions, rag_mode = await retrieve_questions(
        job_id=job["id"],
        query_text=cv_text,
        top_k=3,
    )
    used_question_ids = {q["id"] for q in rag_questions}

    # Generate the first interview question
    try:

        first_question = await ask_ai(
            messages,
            cv_text=cv_text,
            job_title=job["title"],
            job_description=job["description"],
            rag_questions=rag_questions,
        )

        # Save the AI's first question
        messages.append({
            "role": "assistant",
            "content": first_question
        })

        # Save conversation, job role, RAG tracking, and CV for this session
        _save_session(
            session_id,
            {
                "messages": messages,
                "cv_text": cv_text,
                "cv_file_name": cv_file_name,
                "job_id": job["id"],
                "job_title": job["title"],
                "job_description": job["description"],
                "used_question_ids": used_question_ids,
                "user_id": user_id,
                "report_id": None,
                "report_message_count": 0,
            },
        )

        return InterviewResponse(
            session_id=session_id,
            response=first_question,
            cv_file_name=cv_file_name,
            job_id=job["id"],
            job_title=job["title"],
            rag_mode=rag_mode,
            rag_questions_count=len(rag_questions),
        )

    except Exception as error:
        raise HTTPException(
            status_code=503,
            detail=str(error).strip() or f"Interview generation failed ({type(error).__name__})."
        )


@router.post("/{session_id}/answer", response_model=InterviewResponse)
async def submit_answer(
    session_id: str,
    request: InterviewMessage
):

    interview = _load_session(session_id)
    if interview is None:
        raise HTTPException(
            status_code=404,
            detail="Interview session not found"
        )

    candidate_message = request.message.strip()
    if not candidate_message:
        raise HTTPException(
            status_code=400,
            detail="Please enter an answer before sending."
        )

    messages = interview["messages"]
    cv_text = interview["cv_text"]
    cv_file_name = interview.get("cv_file_name")
    job_id = interview.get("job_id")
    job_title = interview.get("job_title", "")
    job_description = interview.get("job_description", "")
    used_question_ids = interview.setdefault("used_question_ids", set())

    # Save the candidate's answer
    messages.append({
        "role": "user",
        "content": candidate_message
    })

    try:

        rag_questions = []
        rag_mode = "none"
        if job_id:
            rag_questions, rag_mode = await retrieve_questions(
                job_id=job_id,
                query_text=f"{job_title} {candidate_message}",
                top_k=2,
                exclude_ids=used_question_ids,
            )
            used_question_ids.update(q["id"] for q in rag_questions)

        # Send the complete conversation history, CV, job role, and retrieved questions to the AI
        ai_response = await ask_ai(
            messages,
            cv_text=cv_text,
            job_title=job_title,
            job_description=job_description,
            rag_questions=rag_questions,
        )

        # Save the AI's response
        messages.append({
            "role": "assistant",
            "content": ai_response
        })
        _save_session(session_id, interview)

        return InterviewResponse(
            session_id=session_id,
            response=ai_response,
            cv_file_name=cv_file_name,
            job_id=job_id,
            job_title=job_title or None,
            rag_mode=rag_mode,
            rag_questions_count=len(rag_questions),
        )

    except Exception as error:

        # Remove the candidate's answer if AI generation fails
        messages.pop()

        raise HTTPException(
            status_code=503,
            detail=str(error).strip() or f"Interview generation failed ({type(error).__name__})."
        )


@router.post("/{session_id}/report", response_model=InterviewReport)
async def create_interview_report(
    session_id: str,
    x_profile_id: str | None = Header(default=None),
):
    interview = _load_session(session_id)
    if interview is None:
        raise HTTPException(
            status_code=404,
            detail="Interview session not found."
        )

    messages = interview["messages"]
    qa_pairs = build_qa_pairs(messages)

    if not qa_pairs:
        raise HTTPException(
            status_code=400,
            detail="Answer at least one question before generating your interview report."
        )

    # Return cached report if no new answers were added since the last report generation
    cached_report_id = interview.get("report_id")
    if cached_report_id and interview.get("report_message_count") == len(qa_pairs):
        existing = get_report(cached_report_id)
        if existing is not None:
            return InterviewReport(**existing)

    job_id = interview.get("job_id") or "general"
    job_title = interview.get("job_title") or "Technical Interview"
    job_description = interview.get("job_description") or ""
    cv_text = interview.get("cv_text") or ""
    cv_file_name = interview.get("cv_file_name")
    user_id = interview.get("user_id") or (get_user_id(x_profile_id) if x_profile_id else "anonymous")

    report_data, generation_mode = await generate_interview_report(
        qa_pairs=qa_pairs,
        cv_text=cv_text,
        job_title=job_title,
        job_description=job_description,
    )

    saved = save_report(
        user_id=user_id,
        session_id=session_id,
        job_id=job_id,
        job_title=job_title,
        cv_file_name=cv_file_name,
        questions_answered=len(qa_pairs),
        report_data=report_data,
        generation_mode=generation_mode,
    )

    interview["report_id"] = saved["report_id"]
    interview["report_message_count"] = len(qa_pairs)
    _save_session(session_id, interview)

    return InterviewReport(**saved)
