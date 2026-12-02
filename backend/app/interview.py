
from io import BytesIO
from uuid import uuid4
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile

from fastapi import APIRouter, File, Header, HTTPException, UploadFile
from pypdf import PdfReader

from app.models import InterviewMessage, InterviewResponse
from app.ai import ask_ai
from app.profile import get_saved_cv, get_user_id


router = APIRouter(
    prefix="/interview",
    tags=["Interview"]
)

# Temporary interview storage
interviews = {}


def extract_cv_text(content: bytes, file_type: str) -> str:

    if file_type == "PDF":
        try:
            reader = PdfReader(BytesIO(content))
            return "\n".join(
                page.extract_text() or ""
                for page in reader.pages
            )
        except Exception as error:
            raise HTTPException(
                status_code=415,
                detail="The selected PDF could not be read."
            ) from error

    if file_type == "DOCX":
        try:
            with ZipFile(BytesIO(content)) as archive:
                document = ElementTree.fromstring(
                    archive.read("word/document.xml")
                )

            return "\n".join(
                text.text or ""
                for text in document.iter(
                    "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t"
                )
            )

        except (BadZipFile, KeyError, ElementTree.ParseError) as error:
            raise HTTPException(
                status_code=415,
                detail="The saved DOCX CV could not be read."
            ) from error

    return content.decode("utf-8", errors="replace")


@router.post("/start", response_model=InterviewResponse)
async def start_interview(
    cv: UploadFile | None = File(default=None),
    x_profile_id: str | None = Header(default=None),
):

    session_id = str(uuid4())

    # Start with an empty conversation history
    messages = []

    cv_text = ""

    # Read uploaded CV or retrieve saved CV
    if cv is not None:

        file_name = (cv.filename or "").lower()

        content = await cv.read(5 * 1024 * 1024 + 1)

        if len(content) > 5 * 1024 * 1024:
            raise HTTPException(
                status_code=413,
                detail="CV file must be smaller than 5 MB."
            )

        if file_name.endswith(".pdf"):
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

        cv_text = extract_cv_text(content, file_type)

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

        cv_text = extract_cv_text(
            saved_cv["content"],
            saved_cv["file_type"]
        )

    # Generate the first interview question
    try:

        first_question = await ask_ai(
            messages,
            cv_text=cv_text
        )

        # Save the AI's first question
        messages.append({
            "role": "assistant",
            "content": first_question
        })

        # Save conversation and CV for this session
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

    # Save the candidate's answer
    messages.append({
        "role": "user",
        "content": request.message
    })

    try:

        # Send the complete conversation history to the AI
        ai_response = await ask_ai(
            messages,
            cv_text=cv_text
        )

        # Save the AI's response
        messages.append({
            "role": "assistant",
            "content": ai_response
        })

        return InterviewResponse(
            session_id=session_id,
            response=ai_response
        )

    except Exception as error:

        # Remove the candidate's answer if AI generation fails
        messages.pop()

        raise HTTPException(
            status_code=503,
            detail=str(error)
        )
