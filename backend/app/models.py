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


class ReportDimension(BaseModel):
    name: str
    score: int
    comment: str


class QuestionFeedback(BaseModel):
    question_number: int
    question: str
    answer: str
    score: int
    feedback: str
    improvement: str


class InterviewReport(BaseModel):
    report_id: str
    session_id: str
    job_id: str
    job_title: str
    cv_file_name: str | None = None
    created_at: str
    questions_answered: int
    overall_score: int
    readiness_level: str
    summary: str
    dimension_scores: list[ReportDimension]
    strengths: list[str]
    weaknesses: list[str]
    improvements: list[str]
    question_breakdown: list[QuestionFeedback]
    generation_mode: str = "ai"


class InterviewReportSummary(BaseModel):
    report_id: str
    session_id: str
    job_id: str
    job_title: str
    cv_file_name: str | None = None
    created_at: str
    questions_answered: int
    overall_score: int
    readiness_level: str
    summary: str
    generation_mode: str = "ai"


class ReportsListResponse(BaseModel):
    reports: list[InterviewReportSummary]
