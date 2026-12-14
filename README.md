# ClarityFlow — Team Golden Dawn (CodeAstra India 2026)

**Domain-Adaptive Requirements Intelligence & Project Scoping Platform**

> *Tell us your idea in plain words. Get a clear, development-ready project plan.*

---

## 1. Problem & Users

Software projects fail early when unstructured emails, meeting notes, and vague requests are treated as confirmed engineering specifications. Teams run into hidden contradictions (e.g., offline-only kiosks with real-time cloud sync), domain blind spots (e.g., clinical HIPAA rules vs. retail inventory), and untracked scope changes.

ClarityFlow serves two primary user roles per project:
- **Project Owner (Customer):** Public sign-up creates customer accounts (`client`). Customers complete a 5-step workspace: create a project, paste or upload requirements (PDF/DOCX/TXT), review extracted facts vs. gaps/conflicts and budget feasibility, clarify open questions one topic at a time, approve scope, and export formatted PDF or Markdown briefs.
- **Developer / Stakeholder (Invited Member):** Accepts an expiring single-use invite link (`developer`), or transitions via **Hand Over to Development** after Stage 5 scope approval in the Demo Sandbox, to inspect technical requirement IDs, source quotes, dependency links (`requirement_links`), Given/When/Then acceptance criteria, change-impact paths, and snapshot history (`requirement_versions`).

---

## 2. How the 5-Step Flow & Three Improvements Work

### Real 5-Step Workflow
1. **Step 1 — Create Project (`/app/projects/new`):** Set project title, client name, and industry profile (or `Auto-detect`).
2. **Step 2 — Add Client Request (`/app/projects/:id/request`):** Paste client notes or upload `.pdf`/`.docx`/`.txt`/`.md`/`.csv` documents, add optional timeline and currency-aware budget, and analyze.
3. **Step 3 — Review Analysis (`/app/projects/:id/analysis`):** Inspect module-grouped requirements separated into **Looks right**, **Needs your answer**, and **Suggestions**, plus **Budget Feasibility**, **Project Readiness**, **Expert Review**, and **"How your system could look"** visual sketches.
4. **Step 4 — Clarify Questions (`/app/projects/:id/clarifications`):** Answer domain-tailored questions one at a time cleanly; answered decisions replace `"Missing Specification:"` labels with clear decision statements across requirements, deliverables, brief, PDF, and Markdown, while deferred items stay explicitly open.
5. **Step 5 — Project Brief & Handover (`/app/projects/:id/brief`):** Review the complete brief and deliverables, download PDF (`ReportLab` + `uharfbuzz`) or Markdown, explicitly **Approve Project Scope**, manage post-freeze change requests, and hand over to **Developer Mode**.

### Three Core Improvements
- **Improvement 1 — Bulk Review & Scope Validation:** Separate `findings` store (`confirmed`, `ambiguous`, `missing`, `conflicting`, `duplicate`, `inferred`, `incomplete_spec`) with safe **Confirm all** restricted strictly to client-explicit confirmed items and persistent rejections.
- **Improvement 2 — Dependency Graph & Change Impact:** PostgreSQL `requirement_links` DAG (DFS cycle rejection with exact loop path), immutable `requirement_versions` snapshots, and path-explained impact alerts on edits, deletions, or decisions.
- **Improvement 3 — Domain Intelligence & Adaptive Slots:** Six validated YAML profiles (`core`, `healthcare`, `logistics`, `education`, `manufacturing`, `retail`) with named decision slots, contradiction detection, domain-gated modules/specialists, and an offline local knowledge assistant.

---

## 3. Architecture

```text
React 18 + Vite SPA (TypeScript, Light & Dark Themes, EN / TA / HI / ES)
   ├── Public Pages (/, /features, /how-it-works, /login, /register, /invites/:token)
   └── 5-Step Customer Workspace + Developer Workspace + Handover + Local Assistant
          │
          ▼ (/api/v1/*)
FastAPI Backend (`backend/app/main.py`)
   ├── Auth & Per-Project ACL (`ProjectMember`, `Invite`, `UserSession`, clean Demo Sandbox + Reset Demo)
   ├── Hybrid NLP & Rule Engine (`rule_engine.py`, YAML profiles, `embeddings_service.py`)
   ├── Dependency Graph, Change Requests & Governance (`graph_service.py`, `governance_engine.py`)
   ├── Budget & Readiness Engines (`budget_engine.py`, `readiness_engine.py`)
   ├── Document Extractor (`document_extractor.py` using `pypdf` / XML DOCX / UTF-8 text)
   └── Shaped PDF Exporter (`pdf_service.py`: ReportLab + uharfbuzz + fonttools)
          │
          ▼
PostgreSQL 16 (Alembic migrations 0001 -> 0011)
```

---

## 4. Prerequisites

- **Git**
- **Python 3.12+** (tested locally on Python 3.13)
- **Node.js 18+ & npm** (for frontend TypeScript check & Vite build)
- **PostgreSQL 16** (local service OR via **Docker / Docker Compose**)

---

## 5. Setup & Running Locally

### A. Clone & Configure `.env`
```bash
git clone https://github.com/harishsudhakar06/Codeastra.git
cd Codeastra
cp .env.example .env        # On Windows PowerShell: Copy-Item .env.example .env
```
Edit `.env` as needed:
- Set a strong random `JWT_SECRET_KEY`.
- Set `DATABASE_URL` if using a custom local PostgreSQL user/password/port (default expects user `clarityflow`, database `clarityflow_db` on `localhost:5432`).
- Keep `LLM_PROVIDER=none` and `EMBEDDING_PROVIDER=local` for 100% offline/local execution without external API keys.

### B. PostgreSQL Setup (Local Without Docker)
Create the database and user in PostgreSQL (`psql`):
```sql
CREATE USER clarityflow WITH PASSWORD 'change-this-postgres-password';
CREATE DATABASE clarityflow_db OWNER clarityflow;
```
Make sure `.env` `DATABASE_URL` matches those credentials:
```env
DATABASE_URL=postgresql+psycopg://clarityflow:change-this-postgres-password@localhost:5432/clarityflow_db
```

### C. Run Backend Locally
```powershell
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# Linux / macOS:
# source .venv/bin/activate

pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```
API docs will be available at `http://localhost:8000/docs`.

### D. Run Frontend Locally
In a second terminal:
```powershell
cd frontend
npm install
npm run build
npm run dev
```
Open `http://localhost:5173` (Vite proxies `/api` to `http://localhost:8000` or reads `VITE_API_BASE_URL=/api/v1`).

### E. Run Everything with Docker Compose (PostgreSQL + Backend + Frontend)
```bash
docker compose up --build
```
- Frontend (Nginx): `http://localhost:8080`
- Backend API: `http://localhost:8000`
- PostgreSQL 16 (`postgres:16-alpine`): `localhost:5432` (runs `alembic upgrade head` automatically on backend startup)

---

## 6. Running Automated Tests

### Backend (`pytest`)
Tests run self-contained using SQLite by default (`TEST_DATABASE_URL` can point to PostgreSQL if desired):
```powershell
cd backend
.\.venv\Scripts\pytest.exe -q
```
Includes suites covering auth & RBAC invite access (`test_auth.py`, `test_role_separation_and_domains.py`), Phase 0/Stage 1 regressions (`test_stage1_fixes.py`), findings & slots (`test_stage2_findings_slots.py`), dependency graph & snapshots (`test_stage3_dependencies_snapshots.py`), budget & feasibility (`test_budget_and_demo.py`), governance & handover (`test_governance_and_handover.py`, `test_stage5_handover.py`), PDF document extraction & shaped export (`test_stage2_pdf_upload.py`, `test_comprehensive_audit.py`), demo parity (`test_demo_sync_parity.py`), Phase 1 domain/option/splitting/timeline/demo fixes (`test_phase1_fixes.py`), and Phase 2 edge-case reliability (`test_phase2_reliability.py`).

### Frontend (`tsc` + `vite build`)
```powershell
cd frontend
npx tsc --noEmit
npm run build
```

---

## 7. Known Limitations

- **Local Test DB Dialect:** Automated `pytest` and Alembic migration suites default to SQLite unless `TEST_DATABASE_URL` is pointed at a live PostgreSQL instance (`docker-compose.yml` & Render run PostgreSQL 16 via `psycopg` v3).
- **Deterministic Offline Rule Engine:** Without an optional external `LLM_PROVIDER`, extraction uses deterministic NLP pattern rules + local embeddings; highly ungrammatical shorthand or non-sentence bullet fragments without verbs may stay combined rather than split atomically.
- **Timeline Input Format:** Target timelines require explicit units (e.g., `"8 weeks"`, `"45 days"`, `"3 months"`). Unreadable strings such as `"3333"` are classified as `Insufficient Information` rather than guessing durations.
- **No Built-in Live Browser E2E Runner:** React responsiveness and UI workflows are type-checked (`tsc`) and bundled (`vite build`), while interactive UI flows are verified manually in browser rather than an automated Playwright CI suite.

---

## 8. Roadmap

- **Now (CodeAstra India 2026 Final Build):** Full 5-step customer & invited-developer separation, YAML domain profiles, cycle-checked dependency graph + impact paths, clarified-decision brief synthesis, currency-aware budget feasibility, clean Demo Sandbox with explicit Reset Demo confirmation, shaped multi-script PDF export, and reliability test suite.
- **Next 3 Months:** Automated Playwright E2E browser verification in CI, PostgreSQL full-text search across historical project templates, and Jira/Linear export from approved deliverables.
- **6 Months:** Organization-level custom YAML domain editors, multi-stakeholder conflict voting, and webhook integrations for continuous requirement change tracking.
