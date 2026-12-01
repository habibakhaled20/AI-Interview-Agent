
from io import BytesIO
from uuid import uuid4

from fastapi import APIRouter, File, HTTPException, UploadFile
from pypdf import PdfReader

from app.models import InterviewMessage, InterviewResponse
from app.ai import ask_ai

router = APIRouter(
    prefix="/interview",
    tags=["Interview"]
)

# Temporary interview storage
interviews = {}


@router.post("/start", response_model=InterviewResponse)
async def start_interview(cv: UploadFile | None = File(default=None)):

    session_id = str(uuid4())
    messages = []
    cv_text = ""

    if cv is not None:
        if cv.content_type not in {"text/plain", "text/markdown", "application/pdf"}:
            raise HTTPException(
                status_code=415,
                detail="Please upload a TXT, Markdown, or PDF CV file."
            )

        content = await cv.read()
        if len(content) > 5 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="CV file must be smaller than 5 MB.")

        if cv.content_type == "application/pdf":
            reader = PdfReader(BytesIO(content))
            cv_text = "\n".join(page.extract_text() or "" for page in reader.pages)
        else:
            cv_text = content.decode("utf-8", errors="replace")

    try:
        first_question = await ask_ai(messages, cv_text=cv_text)

        messages.append({
            "role": "assistant",
            "content": first_question
        })

        interviews[session_id] = {
            "messages": messages,
            "cv_text": cv_text,
        }

        return InterviewResponse(
            session_id=session_id,
            response=first_question
        )

    except Exception as error:
        raise HTTPException(
            status_code=503,
            detail=str(error)
        )


@router.post("/{session_id}/answer", response_model=InterviewResponse)
async def submit_answer(
    session_id: str,
    request: InterviewMessage
):

    if session_id not in interviews:
        raise HTTPException(
            status_code=404,
            detail="Interview session not found"
        )

    interview = interviews[session_id]
    messages = interview["messages"]
    cv_text = interview["cv_text"]

    messages.append({
        "role": "user",
        "content": request.message
    })

    try:
        ai_response = await ask_ai(messages, cv_text=cv_text)

        messages.append({
            "role": "assistant",
            "content": ai_response
        })

        return InterviewResponse(
            session_id=session_id,
            response=ai_response
        )

    except Exception as error:
        messages.pop()

        raise HTTPException(
            status_code=503,
            detail=str(error)
        )
