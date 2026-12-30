
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.interview import router as interview_router
from app.profile import router as profile_router


app = FastAPI(
    title="InterviewIQ API",
    description="AI-powered adaptive interview application"
)

_default_origins = "http://localhost:5173,http://127.0.0.1:5173"
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", _default_origins).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(interview_router, prefix="/api")
app.include_router(profile_router, prefix="/api")


@app.get("/")
async def home():
    return {"message": "Welcome to InterviewIQ API"}


@app.get("/health")
async def health():
    return {"status": "healthy"}
