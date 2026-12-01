
from pydantic import BaseModel


class InterviewMessage(BaseModel):
    message: str


class InterviewResponse(BaseModel):
    session_id: str
    response: str
