# AI-Interview-Agent (InterviewIQ)

An adaptive AI technical interview coach with CV parsing, role-specific RAG question retrieval, live interview chat, full structured feedback reports, and persistent progress history.

---

## Key Features

- **CV Upload & Profile Persistence:** Upload a PDF, DOCX, TXT, or Markdown CV (up to 5 MB) per session or save a default PDF/DOCX CV to your Profile (stored in SQLite).
- **Role-Specific RAG Pipeline:** 80 structured interview questions across 8 roles (`backend/data/job_questions.json`). Uses Ollama embeddings (`nomic-embed-text:latest`) with cosine similarity and disk/memory caching, automatically falling back to keyword matching if embeddings are unavailable.
- **Adaptive AI Interviewer:** Powered by Ollama (`gemma3:4b` by default) using `system_prompt.txt`, CV context, target role, and retrieved RAG questions without repeating previously used questions.
- **Full Interview Feedback Report:** Generates a structured post-interview report with:
  - Overall score (`0–100`) and readiness level
  - Executive summary
  - Competency breakdown (`Technical Accuracy`, `Depth & Reasoning`, `Communication Clarity`, `Role & CV Alignment`)
  - Strengths, weaknesses/gaps, and actionable improvement plan
  - Question-by-question feedback and improvement suggestions
  - Export options: **Download (.md)** and **Print / Save PDF**
  - Automatic transcript-analysis fallback if Ollama evaluation is unavailable or returns invalid JSON
- **Progress & Report History:** Saved reports persist in SQLite and appear on the **Progress** page with KPI stats (completed interviews, average score, best score, total questions answered), full report view, and delete support.
- **Containerized Setup:** Ready-to-run Docker Compose stack (FastAPI + React/Nginx) with persistent volume storage and port `8000` standardized across local dev and Docker.

---

## Project Structure

```text
AI-Interview-Agent/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, health check, configurable CORS
│   │   ├── interview.py         # Interview sessions, CV parsing, RAG & report routes
│   │   ├── profile.py           # Profile CV SQLite storage
│   │   ├── reports.py           # Report SQLite storage, JSON normalization & fallback
│   │   ├── rag.py               # Question bank loader, embeddings cache & keyword fallback
│   │   ├── ai.py                # Ollama chat & structured report generation
│   │   └── models.py            # Pydantic request/response schemas
│   ├── data/
│   │   ├── job_questions.json   # 80 RAG questions across 8 roles (tracked in Git)
│   │   ├── profiles.sqlite3     # Local SQLite DB (ignored in Git)
│   │   └── rag_embeddings_cache.json
│   ├── tests/
│   │   └── test_api.py          # Pytest suite (health, jobs, RAG/report lifecycle)
│   ├── Dockerfile               # Lightweight Python 3.12 API image (--workers 1)
│   ├── requirements.txt         # Local Windows venv freeze
│   └── requirements-docker.txt  # Minimal Linux API dependencies for Docker
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   └── InterviewReportView.jsx
│   │   └── pages/
│   │       ├── Interviews.jsx   # Role/CV selection, chat, Finish & View Report
│   │       └── Progress.jsx     # Saved reports history & KPI cards
│   ├── Dockerfile               # Serves pre-built frontend/dist via Nginx
│   ├── Dockerfile.multistage    # Node 22 + Nginx build for CI / open networks
│   ├── nginx.conf               # SPA fallback + /api and /health reverse proxy
│   └── .dockerignore
├── docker-compose.yml           # Backend + Frontend + persistent volume
├── .dockerignore
├── .env.example                 # Docker/environment configuration template
└── system_prompt.txt            # Interviewer prompt (mounted/copied at /app/system_prompt.txt)
```

---

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Health check (`{"status": "healthy"}`) |
| `GET` | `/api/profile/cv` | Fetch saved profile CV metadata |
| `PUT` | `/api/profile/cv` | Save/replace profile CV (PDF/DOCX) |
| `DELETE` | `/api/profile/cv` | Remove saved profile CV |
| `GET` | `/api/interview/jobs` | List available target job roles and question counts |
| `POST` | `/api/interview/start` | Start interview with CV + `job_role` + RAG retrieval |
| `POST` | `/api/interview/{session_id}/answer` | Submit answer and receive follow-up question |
| `POST` | `/api/interview/{session_id}/report` | Generate (or return cached) full feedback report |
| `GET` | `/api/interview/reports` | List saved feedback reports for `X-Profile-ID` |
| `GET` | `/api/interview/reports/{report_id}` | Get full saved report by ID |
| `DELETE` | `/api/interview/reports/{report_id}` | Delete a saved report |

---

## Option 1: Run Locally with Docker (Recommended)

This runs the **FastAPI backend** and **React + Nginx frontend** in Docker while connecting to **Ollama running locally on Windows** via `host.docker.internal:11434`.

### Prerequisites
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) running
- [Ollama](https://ollama.com/) running on Windows with the required models pulled:
  ```powershell
  ollama pull gemma3:4b
  ollama pull nomic-embed-text:latest
  ```

### Daily Start & Stop
From the `AI-Interview-Agent` folder:

```powershell
# Start both containers
docker compose up -d

# Check status & health
docker compose ps

# Follow logs
docker compose logs -f

# Stop containers when finished (keeps SQLite DB & RAG cache volume)
docker compose down
```

- **Frontend:** http://localhost:5173
- **Backend API:** http://localhost:8000
- **Swagger Docs:** http://localhost:8000/docs

*(Do not run `npm run dev` at the same time as Docker frontend, as both use port `5173`.)*

### Rebuilding After Code Changes
- **Backend (`backend/` or `system_prompt.txt`):**
  ```powershell
  docker compose up --build -d backend
  ```
- **Frontend (`frontend/src/`):**
  ```powershell
  $env:VITE_API_URL='/api'; npm --prefix frontend run build
  docker compose up --build -d frontend
  ```
  *(Note: `frontend/Dockerfile` serves the pre-built `frontend/dist/` folder to avoid `registry.npmjs.org` blocks on restricted networks. For CI or open networks, use `frontend/Dockerfile.multistage`.)*

### Smoke-Test Commands
```powershell
Invoke-RestMethod http://localhost:8000/health
Invoke-RestMethod http://localhost:8000/api/interview/jobs
Invoke-RestMethod http://localhost:5173/health
```

### Persistence & Reset
- Named Docker volume `interviewiq_data` mounts to `/data` inside `interviewiq-backend`, storing:
  - `/data/profiles.sqlite3` (saved CVs & completed interview reports)
  - `/data/rag_embeddings_cache.json` (cached RAG question embeddings)
- Static assets remain baked into the image at `/app/system_prompt.txt` and `/app/backend/data/job_questions.json`.
- To wipe all saved Docker data and start fresh:
  ```powershell
  docker compose down -v
  ```

---

## Option 2: Run Locally (Without Docker)

### Backend (port `8000`)
```powershell
.\venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload
```
*(VS Code task `.vscode/tasks.json` is also standardized to port `8000`.)*

### Frontend (port `5173`)
```powershell
cd frontend
npm run dev
```
Reads `VITE_API_URL=http://127.0.0.1:8000/api` from `frontend/.env`.

### Run Automated Tests
```powershell
.\venv\Scripts\python.exe -m pytest backend\tests -v
```

---

## Environment Variables

Copy `.env.example` to `.env` to override defaults:

| Variable | Default | Purpose |
| --- | --- | --- |
| `BACKEND_PORT` | `8000` | Host port mapped to backend container |
| `FRONTEND_PORT` | `5173` | Host port mapped to Nginx frontend container |
| `OLLAMA_BASE_URL` | `http://host.docker.internal:11434` | Ollama server base URL |
| `OLLAMA_URL` | `${OLLAMA_BASE_URL}/api/chat` | Ollama chat generation endpoint |
| `OLLAMA_EMBED_URL` | `${OLLAMA_BASE_URL}/api/embed` | Ollama embedding endpoint |
| `OLLAMA_MODEL` | `gemma3:4b` | LLM model for interviews & reports |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text:latest` | Embedding model for RAG |
| `OLLAMA_EMBED_TIMEOUT` | `15` | Embedding request timeout (seconds) |
| `INTERVIEWIQ_PROFILE_DB` | `/data/profiles.sqlite3` | SQLite path for CVs & saved reports |
| `RAG_CACHE_PATH` | `/data/rag_embeddings_cache.json` | Persisted RAG embedding cache path |
| `CORS_ORIGINS` | `http://localhost:5173,...` | Comma-separated allowed frontend origins |
| `VITE_API_URL` | `/api` (Docker) / `http://127.0.0.1:8000/api` (local) | API base URL baked into Vite build |
| `NPM_STRICT_SSL` | `true` | Only used by `frontend/Dockerfile.multistage` |

---

## Deployment Guide

### 1. Commit & Push Updates to GitHub
```powershell
git status
git add .
git commit -m "Add interview feedback reports, progress page, tests, and Docker setup"
git push origin main
```

### 2. Choose a Deployment Option

#### A. Single VM / Server with Docker Compose (Recommended for Ollama)
Use a Linux VM with at least **8 GB RAM** (GPU recommended for fast LLM responses):
1. Install Docker Engine + Docker Compose plugin and Ollama on the server.
2. Pull models on the server:
   ```bash
   ollama pull gemma3:4b
   ollama pull nomic-embed-text:latest
   ```
3. Clone the repo and build the frontend:
   ```bash
   git clone https://github.com/habibakhaled20/AI-Interview-Agent.git
   cd AI-Interview-Agent
   cp .env.example .env
   ```
   - Set `CORS_ORIGINS` in `.env` to your public domain/IP (e.g., `https://your-domain.com`).
   - If using `Dockerfile.multistage`, update `dockerfile: Dockerfile.multistage` in `docker-compose.yml`; otherwise run `VITE_API_URL=/api npm --prefix frontend run build` first.
4. Start the stack:
   ```bash
   docker compose up --build -d
   ```
5. Put a reverse proxy (Caddy/Nginx + Let's Encrypt) in front of port `5173` (or set `FRONTEND_PORT=80`) for HTTPS.

#### B. Split Cloud Hosting (Vercel + Render/Railway + Remote LLM)
1. **Backend (Render / Railway / Fly.io):**
   - Deploy using `backend/Dockerfile` with repo root `.` as the build context.
   - Run with `--workers 1` (active sessions are stored in memory).
   - Attach a persistent disk mounted at `/data` for `profiles.sqlite3` and `rag_embeddings_cache.json`.
   - Set `OLLAMA_BASE_URL` / `OLLAMA_URL` / `OLLAMA_EMBED_URL` to your hosted Ollama/GPU endpoint (free-tier CPU hosts cannot run `gemma3:4b` inside the API container).
   - Set `CORS_ORIGINS` to your deployed frontend URL (e.g., `https://your-app.vercel.app`).
2. **Frontend (Vercel / Netlify):**
   - Set root directory to `frontend`.
   - Build command: `npm run build`, output directory: `dist`.
   - Set `VITE_API_URL=https://your-backend-url/api`.
   - Add SPA rewrite rule so all routes fall back to `/index.html`.

### 3. Post-Deployment Checklist
- `GET /health` returns `{"status": "healthy"}`.
- `GET /api/interview/jobs` returns 8 roles.
- Upload a test CV, start an interview, confirm RAG badge (`Vector search` or `Keyword match`).
- Answer 1–2 questions, click **Finish & View Report**, download `.md`, and confirm the report appears on the **Progress** page.
- Restart the backend container and confirm the saved CV and report persist.

---

## Troubleshooting
- **503 / "Could not connect to Ollama":** Verify Ollama is running on Windows (`ollama list`) and reachable at `http://host.docker.internal:11434`. If needed, start Ollama with `OLLAMA_HOST=0.0.0.0`.
- **Port `5173` already in use:** Stop your local Vite server (`npm run dev`) before running `docker compose up -d`, or set `FRONTEND_PORT=5174` in `.env`.
- **RAG shows "Keyword match" instead of "Vector search":** Run `ollama pull nomic-embed-text:latest`. Keyword fallback keeps interviews working if embeddings are unavailable.
- **`npm ci` fails with SSL/403 error inside Docker:** Your network is intercepting or blocking `registry.npmjs.org`. Use the default `frontend/Dockerfile` (which serves pre-built `frontend/dist/`) rather than `Dockerfile.multistage`.
