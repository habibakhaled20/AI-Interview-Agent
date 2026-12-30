# AI-Interview-Agent (InterviewIQ)

An adaptive AI technical interview coach featuring CV parsing, role-specific RAG question retrieval, live multi-turn interviews, structured feedback reports, persistent progress history, and full-stack deployment on **Vercel + Supabase** (with local **Docker + Ollama** support).

---

## Key Features

- **Profile & CV Persistence:** Users enter their name (mapped to a UUID `X-Profile-ID` in `localStorage`), upload a PDF, DOCX, TXT, or Markdown CV per session (up to 5 MB), or save a default PDF/DOCX CV to their Profile.
- **Role-Specific RAG Pipeline:** 80 curated interview questions across 8 engineering/AI roles (`backend/data/job_questions.json`). Uses Ollama vector embeddings (`nomic-embed-text:latest`) with cosine similarity and disk/memory caching when configured, and automatically switches to keyword scoring on cloud LLM deployments or when embeddings are unavailable.
- **Adaptive Multi-Turn Interviewer:** Builds prompts from `system_prompt.txt`, the target job role, extracted CV text, retrieved RAG questions, and conversation history without repeating already-used question IDs.
- **Multi-Provider LLM Routing:** Automatically resolves between **Groq**, **Gemini**, any **OpenAI-compatible endpoint**, or local **Ollama**.
- **Serverless-Safe Session Persistence:** Active interview sessions persist in Supabase (`public.interview_sessions`) when configured, preventing `404` session drops across serverless cold starts or multiple instances. Falls back to in-memory storage for single-worker local dev.
- **Structured Feedback Reports:** Generates a full post-interview evaluation containing:
  - Overall score (`0–100`) and readiness level (`Strong Hire Ready`, `Interview Ready`, `Developing`, `Needs Practice`)
  - Executive summary
  - Competency scores (`Technical Accuracy`, `Depth & Reasoning`, `Communication Clarity`, `Role & CV Alignment`)
  - Strengths, weaknesses/gaps, and actionable improvement plan
  - Question-by-question feedback and improvement suggestions
  - Export options: **Download (`.md`)** and **Print / Save PDF**
  - Automatic deterministic transcript-analysis fallback if the LLM is unavailable or returns invalid JSON
- **Progress & Report History:** Saved reports appear on the **Progress** page with KPI cards (completed interviews, average score, best score, total questions answered), full report viewing, and delete support.

---

## System Architecture

```mermaid
flowchart LR
    User["User Browser (React + Vite SPA)"]

    subgraph Vercel["Vercel Full-Stack Project (ai-interview-agent)"]
        Static["Static Frontend (frontend/dist)"]
        API["FastAPI Serverless Function (api/index.py)"]
    end

    subgraph Supabase["Supabase Postgres (RLS Enabled)"]
        CVs["public.profile_cvs"]
        Sessions["public.interview_sessions"]
        Reports["public.interview_reports"]
    end

    subgraph LLM["LLM Provider Router (backend/app/ai.py)"]
        Groq["Groq API (openai/gpt-oss-120b)"]
        Gemini["Gemini API (gemini-2.5-flash)"]
        Custom["Custom OpenAI-Compatible API"]
        Ollama["Local Ollama (gemma3:4b + nomic-embed-text)"]
    end

    User -- "GET /, /dashboard, /interviews, /profile, /progress" --> Static
    User -- "POST/GET/PUT/DELETE /api/* & /health" --> API
    API -- "PostgREST (apikey header)" --> CVs
    API -- "PostgREST (apikey header)" --> Sessions
    API -- "PostgREST (apikey header)" --> Reports
    API --> Groq
    API --> Gemini
    API --> Custom
    API -. "Local / Docker mode" .-> Ollama
```

### Why Single-Project Vercel Hosting Works Cleanly
- Root `vercel.json` builds the Vite frontend into `frontend/dist` and exposes `backend/app/main.py` via `api/index.py` on Vercel Python Functions.
- Requests to `/api/*` and `/health` route directly to FastAPI on the **same origin** as the frontend (`VITE_API_URL=/api`), eliminating CORS issues across production and preview URLs.
- Root `requirements.txt` contains only the 5 lightweight runtime packages needed for Vercel (`fastapi`, `httpx`, `pydantic`, `pypdf`, `python-multipart`). `backend/requirements.txt` is trimmed to the 6 runtime packages plus `pytest` for local development and tests.

---

## End-to-End Application Flows & Pipelines

### 1. Full Interview Lifecycle

```mermaid
sequenceDiagram
    actor U as Candidate
    participant FE as React SPA (/interviews)
    participant API as FastAPI (interview.py)
    participant RAG as RAG Engine (rag.py)
    participant LLM as LLM (ai.py)
    participant DB as Supabase / SQLite

    U->>FE: Choose role + upload CV (or use saved CV)
    FE->>API: POST /api/interview/start (X-Profile-ID)
    API->>DB: Fetch saved CV if none uploaded (profile_cvs)
    API->>API: Extract & clean text (PDF / DOCX / TXT / MD)
    API->>RAG: retrieve_questions(job_id, cv_text, top_k=3)
    RAG-->>API: Top 3 questions + mode (embedding | keyword)
    API->>LLM: ask_ai(messages=[], cv_text, job, rag_questions)
    LLM-->>API: Personalized greeting + opening question
    API->>DB: Upsert session (interview_sessions)
    API-->>FE: session_id, first question, rag_mode

    loop Each Follow-Up Turn
        U->>FE: Submit answer
        FE->>API: POST /api/interview/{session_id}/answer
        API->>DB: Load session (interview_sessions)
        API->>RAG: retrieve_questions(job + answer, exclude used_question_ids)
        API->>LLM: ask_ai(history, cv_text, job, rag_questions)
        LLM-->>API: Contextual follow-up question
        API->>DB: Save updated messages & used_question_ids
        API-->>FE: AI response
    end

    U->>FE: Click Finish & View Report
    FE->>API: POST /api/interview/{session_id}/report
    API->>DB: Load session & check cached report_id
    API->>LLM: generate_interview_report(qa_pairs, cv_text, job, json_mode=True)
    LLM-->>API: Structured JSON (or heuristic fallback)
    API->>DB: Save report (interview_reports) + cache report_id in session
    API-->>FE: Full InterviewReport JSON
```

### 2. Frontend Route & State Flow

| Route | Component | Auth Guard | Purpose |
| --- | --- | --- | --- |
| `/` | `Landing.jsx` | Public | User enters name → saved to `localStorage` with UUID `X-Profile-ID` |
| `/dashboard` | `Dashboard.jsx` | `RequireName` | Main navigation hub |
| `/profile` | `Profile.jsx` | `RequireName` | Upload, inspect, replace, or delete default PDF/DOCX CV (`profile_cvs`) |
| `/interviews` | `Interviews.jsx` | `RequireName` | Select job role, attach/reuse CV, live interview chat, finish & view report |
| `/progress` | `Progress.jsx` | `RequireName` | KPI summary cards, saved reports list, full report modal/view, `.md` export, print/PDF, delete |
| `/skills` | `Skills.jsx` | `RequireName` | Skills view |

### 3. CV Parsing Pipeline (`backend/app/interview.py` & `profile.py`)
1. Validates file size (`<= 5 MB`) and extension (`.pdf`, `.docx` for saved profile CVs; also `.txt`, `.md` for per-session uploads).
2. Verifies magic bytes (`%PDF-`) for PDFs and required XML entries (`[Content_Types].xml`, `word/document.xml`) for DOCX archives.
3. Extracts plain text (`pypdf.PdfReader` for PDF, `zipfile` + `xml.etree.ElementTree` for DOCX, UTF-8 decode for TXT/MD).
4. Rejects encrypted PDFs or empty/unreadable documents with clear HTTP `415`/`422` errors.
5. Truncates CV context to `5,500` characters for interview turns and `2,500` characters for report evaluation.

### 4. RAG Retrieval Pipeline (`backend/app/rag.py`)
1. Loads `backend/data/job_questions.json` and caches a SHA-256 hash keyed by `EMBED_MODEL`.
2. Excludes `used_question_ids` already asked in the current session (falls back to full pool if exhausted).
3. Checks `_should_skip_ollama_embeddings()`:
   - **Cloud mode** (when `GROQ_API_KEY`, `GEMINI_API_KEY`, or `LLM_API_KEY` is set and no explicit `OLLAMA_BASE_URL`/`OLLAMA_EMBED_URL` is configured): immediately uses fast **keyword overlap scoring** (`mode="keyword"`) to avoid hanging on unreachable local Ollama.
   - **Local / Ollama mode:** computes cosine similarity with `nomic-embed-text:latest` embeddings cached to memory and `RAG_CACHE_PATH` (`mode="embedding"`), automatically falling back to keyword scoring on errors.
4. Returns top `3` questions for interview start and top `2` questions per follow-up turn.

#### Question Bank Coverage (`80` total questions)

| Job ID | Role Title | Questions |
| --- | --- | --- |
| `ml-engineer` | Junior Machine Learning Engineer | 10 |
| `ai-engineer` | AI / LLM Engineer | 10 |
| `data-scientist` | Data Scientist | 10 |
| `data-engineer` | Data Engineer | 10 |
| `mlops-engineer` | MLOps Engineer | 10 |
| `backend-engineer` | Backend Software Engineer | 10 |
| `frontend-engineer` | Frontend Software Engineer | 10 |
| `fullstack-engineer` | Full-Stack Software Engineer | 10 |

### 5. LLM Provider Resolution Pipeline (`backend/app/ai.py`)

```mermaid
flowchart TD
    Start["get_llm_config()"] --> Groq{"LLM_PROVIDER=groq OR\n(unset & GROQ_API_KEY set)?"}
    Groq -- Yes --> UseGroq["Groq OpenAI-compatible API\nmodel: GROQ_MODEL (e.g. openai/gpt-oss-120b)"]
    Groq -- No --> Gemini{"LLM_PROVIDER=gemini OR\n(unset & GEMINI_API_KEY set)?"}
    Gemini -- Yes --> UseGemini["Gemini OpenAI-compatible API\nmodel: GEMINI_MODEL (gemini-2.5-flash)"]
    Gemini -- No --> Custom{"LLM_API_KEY &\nLLM_API_BASE_URL set?"}
    Custom -- Yes --> UseCustom["Custom OpenAI-compatible API"]
    Custom -- No --> UseOllama["Local Ollama API\nmodel: OLLAMA_MODEL (gemma3:4b)"]
```

- **Interview turns (`ask_ai`):** `temperature=0.75`, `max_tokens=200`, `timeout=60s` (cloud) / `300s` (Ollama). On API error during `/answer`, the candidate's message is popped so history stays consistent.
- **Report generation (`generate_interview_report`):** `temperature=0.25`, `max_tokens=1200`, `json_mode=True`, `timeout=90s`. Parses JSON (even if wrapped in markdown fences), clamps scores to `0–100`, normalizes dimensions/breakdowns, and falls back to `build_fallback_report()` if generation fails.
- **Report caching:** Re-requesting `/report` when no new answers were submitted returns the saved report without calling the LLM again.

### 6. Database Persistence (`backend/supabase_schema.sql` & `supabase_client.py`)

When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set, all three tables are stored in **Supabase Postgres** via PostgREST (otherwise the backend falls back to local SQLite + in-memory sessions):

| Table | Primary Key | Key Columns & Purpose |
| --- | --- | --- |
| `public.profile_cvs` | `user_id` | `file_name`, `file_type`, `file_size`, `content_base64`, `updated_at` |
| `public.interview_reports` | `report_id` | `user_id`, `session_id`, `job_id`, `job_title`, `overall_score`, `readiness_level`, `summary`, `generation_mode`, `report_json` (`jsonb`), indexed on `(user_id, created_at desc)` |
| `public.interview_sessions` | `session_id` | `user_id`, `job_id`, `job_title`, `job_description`, `cv_file_name`, `cv_text`, `messages` (`jsonb`), `used_question_ids` (`jsonb`), `report_id`, `report_message_count`, `updated_at` |

- **Security:** Row Level Security (RLS) is enabled on all three tables with no anonymous/public policies. Only the backend accesses them using `SUPABASE_SERVICE_ROLE_KEY`.
- **Supabase Key Header Handling:** `supabase_client.py` automatically sends `apikey` without `Authorization: Bearer` for modern `sb_secret_...` keys (which are not JWTs), while still supporting legacy JWT `service_role` keys.

---

## What Was Done in This Setup

Summary of changes implemented and verified for the **Vercel + Supabase** deployment (with zero secrets committed):

1. **Provisioned new Supabase project (`ai-interview-agent`):**
   - Created under `FaridaHaitham04's Org` (`eu-central-1`, ref `ufgrilmlrmlenxzvjkar`).
   - Applied schema migrations for `public.profile_cvs`, `public.interview_reports`, and `public.interview_sessions` with RLS enabled.
   - Verified tables via Supabase MCP (`list_tables`, `get_advisors`), REST API (`200 []`), and a live session upsert/read/delete smoke test.
2. **Made backend sessions serverless-safe:**
   - Updated `backend/app/interview.py` with `_load_session()` / `_save_session()` backed by `public.interview_sessions` when Supabase is enabled (keeping in-memory fallback for local non-Supabase runs).
   - Updated `backend/supabase_schema.sql` to match the live database schema.
3. **Added single-project Vercel full-stack configuration:**
   - Added `api/index.py` (thin ASGI entrypoint importing `app` from `backend/app/main.py` while keeping `system_prompt.txt` resolution intact).
   - Added root `requirements.txt` (5 slim runtime packages) and trimmed `backend/requirements.txt` from 181 unused freeze entries down to the 7 packages actually used (`fastapi`, `uvicorn[standard]`, `httpx`, `pydantic`, `pypdf`, `python-multipart`, `pytest`).
   - Added root `vercel.json` (builds `frontend/dist`, bundles `api/index.py` with `system_prompt.txt`, `backend/app/**`, and `backend/data/job_questions.json`, `maxDuration: 60`, rewrites `/api/*` and `/health` to FastAPI and `/*` to `/index.html`).
   - Added `.vercelignore` and ignored `.vercel` in `.gitignore`.
4. **Configured Vercel project (`ai-interview-agent`):**
   - Created under `farida-haithams-projects` with root directory set to repo root.
   - Configured environment variables across `production`, `preview`, and `development`: `VITE_API_URL=/api`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (encrypted), `GROQ_API_KEY` (encrypted), and `GROQ_MODEL`.
5. **Verified Groq API key & fixed model mismatch:**
   - Checked `/openai/v1/models` with the provided Groq key and discovered the repo default `llama-3.3-70b-versatile` was **not available** on the account.
   - Smoke-tested available models (`openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`) for both interview turns (`max_tokens=200`, `finish: stop`) and JSON mode; configured `GROQ_MODEL=openai/gpt-oss-120b` on Vercel.
6. **Built & verified local Docker backend + frontend build:**
   - Updated gitignored local `.env` with the new Supabase project URL and secret key.
   - Built and started `interviewiq-backend` via `docker compose up --build -d backend` and verified `/health` (`200 OK`) plus Supabase connectivity from inside the container (`supabase_enabled: True`).
   - Verified `api/index.py` imports cleanly (`8` routes) and `npm --prefix frontend run build` succeeds.
7. **Diagnosed corporate/campus TLS error during `npx vercel`:**
   - Inspected `registry.npmjs.org` certificate chain and identified transparent HTTPS inspection by a FortiGate firewall (`FG6H1ETB23900386`) not trusted in Windows Root store; resolved cleanly by switching to a mobile hotspot without disabling SSL verification.

8. **Codebase audit & cleanup:**
   - Removed unused legacy/duplicate frontend files (`frontend/app.js`, `frontend/styles.css`, `frontend/favicon.svg`, `frontend/hero-desk.jpg`, `frontend/hero-landing.jpg`, `frontend/public/hero-clipboard.jpg`, empty `frontend/staticwebapp.config.json`).
   - Removed unused helper `is_cloud_llm_configured()` from `backend/app/ai.py`.
   - Confirmed all 5 packages in `frontend/package.json` (`react`, `react-dom`, `react-router-dom`, `@vitejs/plugin-react`, `vite`) are actively used.

*(Alternative hosting configs `backend/Dockerfile`, `docker-compose.yml`, `render.yaml`, and `frontend/vercel.json` remain intact for Docker/Render/standalone frontend workflows.)*

---

## Project Structure

```text
AI-Interview-Agent/
├── api/
│   └── index.py                 # Vercel Python Function entrypoint (exports FastAPI app)
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, /health, CORS, router mounting
│   │   ├── interview.py         # CV extraction, RAG, interview turns, Supabase session persistence
│   │   ├── profile.py           # Profile CV storage (Supabase / SQLite)
│   │   ├── reports.py           # Report storage (Supabase / SQLite), JSON normalization & fallback
│   │   ├── rag.py               # Question bank loader, embedding cache & keyword fallback
│   │   ├── ai.py                # Groq / Gemini / OpenAI-compatible / Ollama LLM client
│   │   ├── supabase_client.py   # Lightweight PostgREST HTTP client (sb_secret_ & JWT support)
│   │   └── models.py            # Pydantic request/response schemas
│   ├── data/
│   │   ├── job_questions.json   # 80 curated RAG questions across 8 roles
│   │   ├── profiles.sqlite3     # Local SQLite DB (gitignored)
│   │   └── rag_embeddings_cache.json
│   ├── tests/
│   │   └── test_api.py          # Pytest suite (health, jobs, RAG, reports, Supabase paths)
│   ├── supabase_schema.sql      # Schema for profile_cvs, interview_reports, interview_sessions
│   ├── Dockerfile               # Python 3.12 API image for Docker / Render
│   ├── requirements-docker.txt  # Minimal Linux API dependencies for Docker
│   └── requirements.txt         # Local runtime + pytest dependencies (7 packages)
├── frontend/
│   ├── public/                  # Static favicon and hero images
│   ├── src/
│   │   ├── api.js               # API base URL + localStorage profile UUID helpers
│   │   ├── App.jsx              # Client-side routes & RequireName guard
│   │   ├── components/
│   │   │   └── InterviewReportView.jsx
│   │   └── pages/
│   │       ├── Landing.jsx
│   │       ├── Dashboard.jsx
│   │       ├── Profile.jsx
│   │       ├── Interviews.jsx   # Role/CV selection, chat, Finish & View Report
│   │       ├── Progress.jsx     # Saved reports history & KPI cards
│   │       └── Skills.jsx
│   ├── Dockerfile               # Serves pre-built frontend/dist via Nginx
│   ├── Dockerfile.multistage    # Node + Nginx multi-stage build
│   ├── nginx.conf               # SPA fallback + /api and /health reverse proxy
│   ├── package.json
│   └── vercel.json              # Standalone frontend SPA rewrite config
├── docker-compose.yml           # Local Docker backend + frontend + persistent volume
├── render.yaml                  # Alternative Render Docker Blueprint config
├── requirements.txt             # Slim Python runtime dependencies for Vercel
├── vercel.json                  # Full-stack Vercel config (Vite frontend + FastAPI backend)
├── .vercelignore                # Excludes venv, node_modules, .env, local DBs from upload
├── .env.example                 # Environment variable template
└── system_prompt.txt            # Core interviewer system prompt
```

---

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Health check (`{"status": "healthy"}`) |
| `GET` | `/api/profile/cv` | Fetch saved profile CV metadata (`X-Profile-ID`) |
| `PUT` | `/api/profile/cv` | Upload/replace profile CV (PDF/DOCX, `<= 5 MB`) |
| `DELETE` | `/api/profile/cv` | Delete saved profile CV |
| `GET` | `/api/interview/jobs` | List 8 target job roles and question counts |
| `POST` | `/api/interview/start` | Start interview (`job_role` + uploaded or saved CV), run RAG, persist session |
| `POST` | `/api/interview/{session_id}/answer` | Submit answer, retrieve follow-up RAG context, update session |
| `POST` | `/api/interview/{session_id}/report` | Generate (or return cached) feedback report & persist |
| `GET` | `/api/interview/reports` | List saved reports for `X-Profile-ID` |
| `GET` | `/api/interview/reports/{report_id}` | Fetch full saved report by ID |
| `DELETE` | `/api/interview/reports/{report_id}` | Delete a saved report |

---

## Setup & Deployment Options

### Option 1: Full-Stack Vercel + Supabase (Recommended for Cloud)

1. **Create Supabase tables:** Run [backend/supabase_schema.sql](backend/supabase_schema.sql) in your Supabase SQL Editor.
2. **Set Vercel environment variables** (Production, Preview, Development):
   - `VITE_API_URL=/api`
   - `SUPABASE_URL=https://<your-project-ref>.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY=<your-sb_secret_...-key>`
   - `GROQ_API_KEY=<your-gsk_...-key>` *(or `GEMINI_API_KEY`)*
   - `GROQ_MODEL=openai/gpt-oss-120b` *(verify available models via Groq `/openai/v1/models`)*
3. **Ensure Vercel Project Root Directory** is set to repository root (empty/`null`) so `vercel.json` builds both `frontend/dist` and `api/index.py`.
4. **Deploy:**
   - Via Git push (with GitHub connected to Vercel), **or**
   - Via CLI:
     ```powershell
     npx vercel login
     npx vercel --prod
     ```
5. **Post-deploy check:**
   - `GET https://<your-app>.vercel.app/health` → `{"status": "healthy"}`
   - `GET https://<your-app>.vercel.app/api/interview/jobs` → 8 roles

### Option 2: Run Locally with Docker Compose

Requires **Docker Desktop** (and optionally **Ollama** with `gemma3:4b` and `nomic-embed-text:latest`).

```powershell
# Copy .env.example to .env and fill in Supabase keys if desired
docker compose up --build -d backend
docker compose up -d
docker compose ps
docker compose logs -f backend
```

- **Frontend:** http://localhost:5173
- **Backend API:** http://localhost:8000
- **Swagger Docs:** http://localhost:8000/docs

To stop containers while keeping local volume data:
```powershell
docker compose down
```

### Option 3: Run Locally Without Docker

**Backend (port `8000`):**
```powershell
.\venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload
```

**Frontend (port `5173`):**
```powershell
cd frontend
npm run dev
```

**Automated Tests:**
```powershell
.\venv\Scripts\python.exe -m pytest backend\tests -v
```

### Option 4: Split Cloud (Render Backend + Vercel Frontend)

A Render Blueprint is kept in `render.yaml` (`backend/Dockerfile`, context `.`, health check `/health`). If you deploy the backend on Render instead of Vercel:
- Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `GROQ_MODEL`, and `CORS_ORIGINS=https://<your-vercel-url>` on Render.
- Set `VITE_API_URL=https://<your-render-url>/api` on Vercel (using `frontend` as the root directory).

---

## Environment Variables Reference

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | `http://127.0.0.1:8000/api` | API base URL baked into Vite build (use `/api` for single-project Vercel or Docker Nginx) |
| `SUPABASE_URL` | *(blank)* | Supabase project URL (enables Postgres persistence when paired with key) |
| `SUPABASE_SERVICE_ROLE_KEY` | *(blank)* | Server-side Supabase secret key (`sb_secret_...` or legacy JWT `service_role`) |
| `GROQ_API_KEY` | *(blank)* | Groq API key (auto-selects Groq provider) |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Override Groq model ID (e.g. `openai/gpt-oss-120b`) |
| `GEMINI_API_KEY` | *(blank)* | Google Gemini API key |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Override Gemini model ID |
| `LLM_PROVIDER` | *(auto)* | Force `groq`, `gemini`, or leave empty for auto-detection |
| `LLM_API_KEY` / `LLM_API_BASE_URL` / `LLM_MODEL` | *(blank)* | Custom OpenAI-compatible provider config |
| `OLLAMA_BASE_URL` / `OLLAMA_URL` / `OLLAMA_EMBED_URL` | `http://localhost:11434` | Local Ollama endpoints |
| `OLLAMA_MODEL` | `gemma3:4b` | Local Ollama chat model |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text:latest` | Local Ollama embedding model |
| `OLLAMA_EMBED_TIMEOUT` | `15` | Embedding request timeout (seconds) |
| `INTERVIEWIQ_PROFILE_DB` | `backend/data/profiles.sqlite3` | Local SQLite fallback path |
| `RAG_CACHE_PATH` | `backend/data/rag_embeddings_cache.json` | Embedding cache file path |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed origins for cross-origin deploys |

> **Security Note:** Never commit `.env` or API keys (`SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`) to Git. If a key is ever pasted in logs or chat, rotate it in the provider dashboard and update `.env` and Vercel environment variables.

---

## Troubleshooting

- **`404 PGRST205: Could not find the table 'public.profile_cvs'` (or `interview_reports` / `interview_sessions`):** Run `backend/supabase_schema.sql` in that Supabase project's SQL Editor.
- **Groq returns model-not-found error:** Verify which models are enabled on your key via `GET https://api.groq.com/openai/v1/models` and set `GROQ_MODEL` accordingly (e.g., `openai/gpt-oss-120b`).
- **`UNABLE_TO_VERIFY_LEAF_SIGNATURE` on `npx vercel` / `npm`:** A network firewall (such as a campus FortiGate proxy) is inspecting HTTPS without a locally trusted root CA. Switch to a mobile hotspot/home Wi-Fi, or install the official IT CA certificate into Windows Trusted Root / `NODE_EXTRA_CA_CERTS` rather than disabling SSL verification.
- **`503` / "Could not connect to Ollama":** On cloud deployments, ensure `GROQ_API_KEY` or `GEMINI_API_KEY` is set. Locally, confirm Ollama is running (`ollama list`).
- **Port `5173` already in use:** Stop `npm run dev` before running `docker compose up -d`, or change `FRONTEND_PORT` in `.env`.
