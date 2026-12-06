# ClarityFlow

**Domain-Adaptive Requirements Intelligence & Project Scoping Platform**

---

## 1. Project Overview

ClarityFlow is a full-stack SaaS platform that transforms vague, incomplete, contradictory, and evolving client requests into structured, auditable, client-approved Project Briefs. Unlike generic text summarizers, ClarityFlow separates **client-stated facts**, **missing specifications**, **ambiguities**, **contradictions**, **evidence-supported risks**, and **system-suggested additions** — never presenting an unapproved suggestion as a confirmed requirement.

---

## 2. Problem Statement

Software teams and agencies frequently receive unstructured project requests via emails, chat notes, and discovery calls. Critical contradictions (e.g., offline-only constraints paired with live cloud sync), missing guardrails (undefined budgets or launch dates), implicit domain assumptions, and unapproved scope creep often surface only after engineering begins. ClarityFlow solves this by enforcing structured requirement intelligence, explicit clarification tracking, and auditable deliverable sign-off before kickoff.

---

## 3. Main Features

- **Multi-Domain Classification Engine:** Weighs project titles, goals, stated roles, constraints, and terminology across primary and supporting domains (e.g., EdTech, Event Management, Healthcare, FinTech, E-Commerce, Robotics, B2B SaaS) with confidence scores, evidence keywords, and manual domain correction + re-evaluation.
- **Atomic Requirement Extraction & Provenance:** Decomposes compound statements into atomic capabilities tagged with `source_statement`, `source_location`, `stakeholder_role`, `requirement_type`, `provenance`, and `priority_rationale`.
- **Conflict, Feasibility & Risk Intelligence:** Detects cross-requirement contradictions, operating-mode conflicts, physical/SLA feasibility concerns, and missing prerequisites linked by requirement code (`REQ-XXX`), keeping Identified Risks separate from Detected Conflicts and Missing Specifications.
- **Transparent 7-Metric Scoping Dashboard:** Separates `Extraction Confidence`, `Requirement Completeness`, `Clarification Resolution`, `Scope Certainty`, `Conflict Count/Severity`, `Risk Count/Severity`, and `Deliverable Approval Progress` (displaying `"Not enough information"` when uncalculable).
- **10-State Governance & Approval Audit Trail:** Tracks explicit approvals (`proposed`, `approved`, `rejected`, `deferred`, `implemented`, `verified`, etc.) with actor, timestamp, and transition notes. Proposed deliverables are never auto-approved.
- **Revision-Controlled Editable Project Brief & PDF Export:** Preserves `manual_edited_sections` against background overwrites, exposes `pending_sync_updates` conflict resolution, separates autosaves from published `ProjectBriefRevision` snapshots, and stamps unfinalized PDF exports with a `DRAFT // NOT APPROVED` posture banner.
- **Real-Time Change Monitoring:** Compares subsequent client requests (`v2+`) against existing requirements and approved deliverables via semantic embeddings and contradiction rules without overwriting approved scope.
- **Role-Based Workspaces & Notifications:** Dedicated Client and Project Team views, activity timelines, and in-app notifications backed by PostgreSQL.

---

## 4. Seven-Stage Guided Scoping Workflow

1. **Stage 1 — Project Creation:** Define project title, client/organization, domain posture (`Auto-detect` or explicit domain), and summary goal.
2. **Stage 2 — Client Request Submission:** Paste unstructured client requests alongside optional stakeholder notes, target timeline, and budget guardrails (with optional sample request loading and change monitoring on `v2+` requests).
3. **Stage 3 — Requirement Analysis:** Review primary/supporting domains, edit domain classification if needed, inspect atomic requirements, cross-requirement conflicts, risks, and AI suggestions.
4. **Stage 4 — Clarification Resolution:** Record client answers asynchronously, revisit existing decisions, or mark items `Deferred (Unresolved)` / `Rejected` / `Not Applicable` without losing unsaved responses on other questions.
5. **Stage 5 — Deliverables Review:** Confirm, defer, reject, edit, add, complete, or separately verify measurable deliverables (`DEL-XXX`) with full audit history and optimistic updates.
6. **Stage 6 — Editable Project Brief:** Review and edit all 8 canonical brief sections with non-version-inflating autosaves, manual-edit protection, and revision history.
7. **Stage 7 — Final Review & Export:** Verify overall approval posture (`Scoped & Client-Approved` vs `DRAFT // NOT APPROVED`), copy structured Markdown, or export a formatted PDF Project Brief.

---

## 5. Technology Stack

- **Frontend:** React 18, TypeScript, Vite, React Router, Lucide Icons
- **Backend:** Python 3.12+, FastAPI, SQLAlchemy 2, Alembic, Pydantic v2
- **Database:** PostgreSQL 16
- **NLP Integration Layer:**
  - Deterministic rule & relationship engines (`backend/app/services/nlp/`)
  - Sentence embeddings abstraction with OpenAI-compatible API support + deterministic 256-dim local semantic n-gram fallback (`embeddings_service.py`)
  - Optional external LLM API enhancement tagged strictly as `suggested` (`llm_service.py`)
- **PDF Generation:** ReportLab (`backend/app/services/pdf_service.py`)
- **Authentication:** Bcrypt password hashing, JWT bearer tokens, PostgreSQL session tracking (`user_sessions`), and SHA-256 hashed single-use reset tokens (`password_reset_tokens`)
- **Containerization:** Docker & Docker Compose (PostgreSQL + FastAPI + Nginx)

---

## 6. Architecture Overview

```text
ClarityFlow/
├── .env.example                 # Template environment variables (placeholders only)
├── .gitignore                   # Excludes secrets, virtualenvs, node_modules, builds, DB dumps
├── docker-compose.yml           # Orchestrates db (PostgreSQL), backend (FastAPI), frontend (Nginx)
├── README.md
├── backend/
│   ├── Dockerfile
│   ├── alembic.ini
│   ├── alembic/versions/        # Schema migrations (0001..0003)
│   ├── requirements.txt
│   ├── app/
│   │   ├── config.py            # Pydantic Settings loader
│   │   ├── database.py          # SQLAlchemy engine & session factory
│   │   ├── core/                # Auth dependencies, hashing, custom exceptions
│   │   ├── models/              # ORM models (User, Project, Requirement, Deliverable, ProjectBriefRevision, ...)
│   │   ├── schemas/             # Pydantic v2 validation schemas
│   │   ├── routers/             # FastAPI /api/v1 endpoints
│   │   └── services/
│   │       ├── auth_service.py
│   │       ├── project_service.py
│   │       ├── pdf_service.py
│   │       ├── seed_service.py
│   │       └── nlp/             # domain_profiles, rule_engine, relationship_engine, change_monitor, pipeline
│   └── tests/                   # Pytest automated test suite
└── frontend/
    ├── Dockerfile
    ├── nginx.conf
    ├── package.json
    └── src/
        ├── api/                 # Typed fetch API client
        ├── components/          # AppShell, GuidedWorkflow, CertaintyMeter, StatusBadge
        ├── context/             # AuthContext, ProjectContext
        ├── pages/               # Public, Auth, and 7-stage Authenticated pages
        ├── types/               # Shared TypeScript interfaces
        └── utils/               # Workflow helpers
```

**Request Flow:** React SPA -> `/api/v1/*` FastAPI routers (proxied by Vite in dev or Nginx in Docker) -> `ProjectService` / `AuthService` -> `IntelligencePipeline` + `ChangeMonitorService` -> PostgreSQL via SQLAlchemy 2.

---

## 7. Local Installation Instructions (Without Docker)

### Prerequisites
- Python `3.12+`
- Node.js `20+` and `npm`
- PostgreSQL `15` or `16`

### 1. Prepare PostgreSQL
Create a local database and user matching the connection string you configure in `.env`:

```sql
CREATE USER clarityflow WITH PASSWORD '<your-local-db-password>';
CREATE DATABASE clarityflow_db OWNER clarityflow;
```

### 2. Backend Setup

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

### 3. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Frontend runs at `http://localhost:5173` and proxies `/api` calls to `http://localhost:8000`.

---

## 8. Environment Configuration

Copy `.env.example` to `.env` in the repository root and set strong values before running:

```bash
cp .env.example .env
```

Key settings (never commit `.env` or real keys):
- `JWT_SECRET_KEY`: Random secret string for signing JWT tokens (generate with `python -c "import secrets; print(secrets.token_urlsafe(48))"`).
- `DATABASE_URL`: PostgreSQL SQLAlchemy connection URL (`postgresql+psycopg://<user>:<password>@<host>:5432/<db>`).
- `CORS_ORIGINS` / `FRONTEND_URL`: Allowed frontend origin(s).
- `EXPOSE_DEV_RESET_TOKEN`: Set to `false` in production so password-reset tokens are only delivered via SMTP.
- `SEED_DEMO_DATA`: Set `true` in local development/demo environments to populate sample accounts and projects, or `false` in production.
- `LLM_PROVIDER` / `EMBEDDING_PROVIDER`: Leave as `none` / `local` for offline-ready deterministic analysis, or supply your own provider key locally via `.env`.

---

## 9. Docker Startup Instructions

1. Ensure `.env` exists from `.env.example` with your local/container secrets.
2. Start PostgreSQL, FastAPI (auto-running `alembic upgrade head`), and Nginx React frontend:

```bash
docker compose up -d --build
```

3. Access the running services:
   - **Frontend Application:** `http://localhost:8080`
   - **Backend OpenAPI / Swagger Docs:** `http://localhost:8000/docs`

---

## 10. Testing Commands

### Backend Tests (Pytest)
```bash
cd backend
pytest -v
```

### Frontend TypeScript Check & Production Build
```bash
cd frontend
npx tsc --noEmit
npm run build
```

---

## 11. Demo Usage Instructions

1. Start the stack via Docker Compose or local servers with `SEED_DEMO_DATA=true`.
2. Open `/login` (`http://localhost:8080/login` in Docker or `http://localhost:5173/login` in dev).
3. Use the built-in **"Fill Client Demo"** or **"Fill Team Demo"** helper buttons on the login form, or create a fresh workspace account at `/register`.
4. Create a new project or inspect the seeded sample projects, submit a client request (or click **Load Sample Request**), and step through Stages 1–7 to resolve clarifications, approve deliverables, edit the project brief, and export a PDF.
