
from pydantic import BaseModel


class InterviewMessage(BaseModel):
    message: str


class InterviewResponse(BaseModel):
    session_id: str
    response: str
    cv_file_name: str | None = None
    job_id: str | None = None
    job_title: str | None = None
    rag_mode: str | None = None
    rag_questions_count: int = 0
