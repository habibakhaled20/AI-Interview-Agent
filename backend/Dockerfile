FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    INTERVIEWIQ_PROFILE_DB=/data/profiles.sqlite3 \
    RAG_CACHE_PATH=/data/rag_embeddings_cache.json \
    OLLAMA_BASE_URL=http://host.docker.internal:11434 \
    OLLAMA_URL=http://host.docker.internal:11434/api/chat \
    OLLAMA_EMBED_URL=http://host.docker.internal:11434/api/embed \
    OLLAMA_MODEL=gemma3:4b \
    OLLAMA_EMBED_MODEL=nomic-embed-text:latest

WORKDIR /app

COPY backend/requirements-docker.txt /app/backend/requirements-docker.txt
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r /app/backend/requirements-docker.txt

# Keep system_prompt.txt at /app/system_prompt.txt so ai.py resolves PROJECT_ROOT correctly
COPY system_prompt.txt /app/system_prompt.txt
COPY backend/app /app/backend/app
COPY backend/data/job_questions.json /app/backend/data/job_questions.json

RUN mkdir -p /data \
    && useradd --create-home --shell /bin/sh appuser \
    && chown -R appuser:appuser /app /data

USER appuser
WORKDIR /app/backend

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)" || exit 1

# Keep --workers 1 because active interview sessions are stored in memory
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
