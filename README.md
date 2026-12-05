# ClarityFlow

**Domain-Adaptive Requirements Intelligence & Project Scoping Platform**

ClarityFlow transforms vague, incomplete, and changing client project requests into structured, traceable project briefs. It distinguishes **Confirmed**, **Client-selected**, **Missing**, **Ambiguous**, **Conflicting**, **Unresolved**, and **Suggested** requirements — never presenting a system-generated suggestion as a client-confirmed requirement.

---

## Tech Stack

- **Frontend:** React.js (Vite + TypeScript + React Router + Lucide Icons)
- **Backend:** Python 3.12+ with FastAPI, SQLAlchemy 2, Alembic, Pydantic v2
- **Database:** PostgreSQL 16
- **Authentication:** Bcrypt password hashing, JWT bearer tokens, PostgreSQL session revocation (`user_sessions`), and SHA-256 hashed single-use password-reset tokens (`password_reset_tokens`)
- **NLP Integration Layer:**
  - Deterministic rule-based validation & conflict/ambiguity/gap detection (`backend/app/services/nlp/rule_engine.py`)
  - Sentence embeddings interface with OpenAI-compatible API support + deterministic 256-dim local semantic n-gram fallback (`backend/app/services/nlp/embeddings_service.py`)
  - Optional LLM API integration for OpenAI-compatible endpoints or Gemini (`backend/app/services/nlp/llm_service.py`)
- **PDF Generation:** ReportLab (`backend/app/services/pdf_service.py`)
- **Containerisation:** Docker & Docker Compose (PostgreSQL + FastAPI + Nginx frontend)

---

## Project Structure

```text
ClarityFlow/
├── .env.example
├── docker-compose.yml
├── README.md
├── backend/
│   ├── Dockerfile
│   ├── alembic.ini
│   ├── alembic/
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── core/          # Security, JWT/session checks, exceptions
│   │   ├── models/        # SQLAlchemy PostgreSQL models
│   │   ├── schemas/       # Pydantic v2 request/response schemas
│   │   ├── routers/       # FastAPI v1 route modules
│   │   └── services/      # Auth, Project, Seed, PDF, and NLP pipeline
│   └── tests/             # Pytest suite
└── frontend/
    ├── Dockerfile
    ├── nginx.conf
    ├── package.json
    └── src/
        ├── api/           # Typed API client
        ├── components/    # Reusable UI components & AppShell
        ├── context/       # Auth & Project workspace state
        └── pages/         # All 18 public, auth, and app pages
```

---

## Quick Start with Docker Compose (Recommended)

1. Copy `.env.example` to `.env` and update secrets if needed:

```bash
cp .env.example .env
```

2. Build and start PostgreSQL, FastAPI backend (auto-running Alembic migrations & demo seed), and React Nginx frontend:

```bash
docker compose up --build
```

3. Open the application:
   - **Web App:** http://localhost:8080
   - **Backend API Docs (Swagger):** http://localhost:8000/docs

---

## Local Development Setup (Without Docker)

### 1. Start PostgreSQL
Ensure a PostgreSQL 15/16 database is running and create the database/user matching `.env`:

```sql
CREATE USER clarityflow WITH PASSWORD 'change-this-postgres-password';
CREATE DATABASE clarityflow_db OWNER clarityflow;
```

### 2. Backend Setup

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Run backend tests:

```bash
pytest -v
```

### 3. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Frontend dev server runs at `http://localhost:5173` and proxies `/api` requests to `http://localhost:8000`.

---

## Seeded Demo Accounts

When `SEED_DEMO_DATA=true`, ClarityFlow seeds two demo users and two sample projects ("Northstar Telehealth Patient Intake & Billing Portal" and "VeloPay Merchant Payout & Reconciliation Console"):

| Role | Email | Password |
| :--- | :--- | :--- |
| **Client** | `client@clarityflow.demo` | `ClarityDemo123!` |
| **Project Team** | `team@clarityflow.demo` | `ClarityDemo123!` |

> You can also use the **"Fill Client Demo"** / **"Fill Team Demo"** buttons on `/login`, or register a brand-new account on `/register`.

---

## Optional LLM & Embeddings Configuration

ClarityFlow runs out of the box with zero external API keys using its deterministic rule engine and local 256-dim semantic embeddings. To enable an external LLM or embedding API, set these variables in `.env`:

```env
LLM_PROVIDER=openai          # or "gemini" or "none"
LLM_API_KEY=your_api_key
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini

EMBEDDING_PROVIDER=openai    # or "local"
EMBEDDING_API_KEY=your_api_key
EMBEDDING_MODEL=text-embedding-3-small
```

All LLM-extracted additions are strictly marked **`suggested`** (`source="system_suggested"`) and require explicit client approval before becoming confirmed scope.

---

## Pages Implemented (18 Total)

- **Public:** Landing (`/`), Features (`/features`), How It Works (`/how-it-works`)
- **Auth:** Registration (`/register`), Login (`/login`), Forgot Password (`/forgot-password`), Reset Password (`/reset-password`)
- **App:** Client Dashboard (`/app/client-dashboard`), Team Dashboard (`/app/team-dashboard`), Create Project (`/app/projects/new`), Project Request Input (`/app/projects/:id/request`), Requirement Analysis (`/app/projects/:id/analysis`), Clarification Centre (`/app/projects/:id/clarifications`), Deliverables Checklist (`/app/projects/:id/deliverables`), Editable Project Brief (`/app/projects/:id/brief`), Notification Centre (`/app/notifications`), Project History (`/app/projects/:id/history`), Profile & Settings (`/app/settings`)
