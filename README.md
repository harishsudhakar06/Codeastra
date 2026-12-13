# ClarityFlow — Team Golden Dawn (CodeAstra India 2026)

**Domain-Adaptive Requirements Intelligence & Project Scoping Platform**

> *Tell us your idea in plain words. Get a clear, development-ready project plan.*

---

## 1. Problem & Users

Software projects fail early when unstructured emails, meeting notes, and vague requests are treated as confirmed engineering specifications. Teams run into hidden contradictions (e.g., offline-only kiosks with real-time cloud sync), domain blind spots (e.g., clinical HIPAA rules vs. retail inventory), and untracked scope changes.

ClarityFlow serves two primary user roles per project:
- **Project Owner (Customer):** Describes the idea in plain words, reviews extracted facts vs. suggestions, answers plain-language topic sets of 3 questions, views visual screen sketches, approves scope, and exports localized PDF/Markdown briefs.
- **Developer / Stakeholder (Invited Member):** Accepts an expiring single-use invite link, toggles **Technical view**, inspects requirement IDs, source quotes, confidence bands, dependency links (`requirement_links`), Given/When/Then acceptance criteria, and full requirement snapshot history (`requirement_versions`).

---

## 2. How the Three Improvements Work

### Improvement 1: Bulk Review & Scope Validation
- **Separate `findings` Store (`backend/app/models/project.py`, `alembic/versions/0006`):** Validation findings are persisted separately from approved requirements with `classification` (`confirmed`, `ambiguous`, `missing`, `conflicting`, `duplicate`, `inferred`, `incomplete_spec`), `source_quote`, `reason`, `severity`, `confidence_band` (`High` / `Medium` / `Low`), and `review_status` (`pending` / `accepted` / `rejected` / `edited`).
- **Three Review Groups:**
  - **Looks right:** Client-explicit items backed by source wording with one-click **Confirm all** (`POST /api/v1/projects/{id}/findings/bulk-accept`).
  - **Needs your answer:** Conflicts, duplicates, incomplete specifications, ambiguities, and missing specs—protected from bulk confirmation.
  - **Suggestions:** Inferred items and AI proposals—never converted to confirmed scope without explicit owner acceptance.
- **Persistent Rejections:** Rejected findings remain `rejected` across subsequent request re-analyses.

### Improvement 2: Dependency Graph & Change Impact Intelligence
- **PostgreSQL Graph Schema (`alembic/versions/0007`):** Stores directed edges in `requirement_links` across `requirement`, `decision`, `deliverable`, and `brief_section` nodes (`depends_on`, `requires`, `implements`, `informs`, `blocks`), immutable requirement snapshots in `requirement_versions`, and alert flags in `impact_flags`.
- **Cycle Rejection:** Every link creation or restoration runs Depth-First Search (`DependencyGraphService.detect_cycle`) and rejects circular loops with HTTP `400` showing the exact loop path.
- **Explainable Impact Traversal:** Edits and deletions traverse explicit downstream edges up to depth 4—never flagging items by shared words alone—distinguishing confirmed links (`review_needed`) from proposed links (`possibly_affected`), displaying the exact traversal path before saving and in the **Dependencies & Impact** panel, and flagging affected brief sections (`Review needed`).

### Improvement 3: YAML Domain Intelligence & Adaptive Decision Slots
- **Validated YAML Profiles (`backend/app/services/nlp/profiles/*.yaml`, `yaml_profile_loader.py`):** Pydantic-validated profiles for `core`, `healthcare`, `logistics`, `education`, `manufacturing`, and `retail`.
- **Named Decision Slots & Contradiction Detection:** Clarification questions fill named slots stored in `projects.slot_answers`. Filled slots are never asked again on re-analysis; new client text contradicting a confirmed slot (e.g., `"no online payment"` after selecting Stripe) automatically raises a `conflicting` finding and question.
- **Topic Sets of 3 & Visual Feedback:** Questions are grouped into sets of 3 across `People`, `Daily work`, `Money`, `Safety and privacy`, and `Timeline`, with `"Why we ask"`, icon-paired option tiles + examples, `"Not sure yet"` (kept honestly open), autosave/refresh position retention, and a live `"Your brief is growing"` panel.

---

## 3. Architecture & Request Flow

```text
React 18 + Vite SPA (White & Green Theme + Dark Mode + EN / TA / HI / ES UI)
   │  ├── Public Landing (/), Auth (/login, /register, /invites/:token)
   │  └── 5-Stage Guided Workspace + Deliverables + History + Notifications + Settings + Local Chatbot
   ▼  (/api/v1/* over Same-Origin FastAPI)
FastAPI Backend (`backend/app/main.py`)
   ├── Auth & Per-Project ACL (`ProjectMember` / `Invite` / `UserSession` / Clean Demo Sandbox + Reset)
   ├── Hybrid NLP Engine (`rule_engine.py`, YAML profiles, `embeddings_service.py`, optional LLM fallback)
   ├── Graph & Snapshot Engine (`graph_service.py`: DFS cycle check, impact traversal, version history)
   ├── Budget Feasibility Engine (`budget_engine.py`: domain estimation configs, 5 feasibility classifications)
   ├── Local Domain Knowledge Assistant (`assistant/`: multi-turn intent/context engine, 13 YAML packs, verified expert directory)
   └── ReportLab + uharfbuzz Shaped PDF Exporter (English, Tamil + ₹, Hindi, Spanish)
   ▼
PostgreSQL 16 (Unified Docker Service on Render) — Migrations 0001 → 0009
```

---

## 4. Core Data Model & Migrations (`0001` → `0009`)

- **Users & Auth:** `users`, `user_sessions`, `password_reset_tokens`
- **Project & Role Access (`0005`):** `projects` (including `version`, `deleted_at`, `next_req_seq`, `next_deliv_seq`, `slot_answers`), `project_members`, `invites`
- **Scoping & Intelligence (`0001`–`0006`):** `project_requests`, `requirements`, `findings` (`0006`), `clarification_questions` (`slot_name`), `deliverables`, `project_briefs`, `project_brief_revisions`, `notifications`, `activity_logs`
- **Graph & Snapshots (`0007`):** `requirement_links`, `requirement_versions`, `impact_flags`
- **Assistant & Budget (`0008`–`0009`):** `expert_profiles`, `domain_knowledge_entries`, `budget_estimation_profiles`

---

## 5. API Endpoints (`/api/v1`)

| Area | Endpoints |
| :--- | :--- |
| **Health & Public** | `GET /health`, `GET /public/samples`, `GET /public/domains`, `POST /public/demo-analyze` |
| **Auth & Users** | `POST /auth/register` (customer-only), `POST /auth/login`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET /users/me`, `PATCH /users/me`, `POST /users/me/change-password` |
| **Projects & Roles** | `GET/POST /projects`, `GET/PATCH/DELETE /projects/{id}`, `POST /projects/{id}/restore`, `GET /projects/{id}/members`, `DELETE /projects/{id}/members/{uid}`, `GET/POST /projects/{id}/invites`, `POST /invites/{token}/accept`, `GET /projects/{id}/history?view=customer\|developer` |
| **Requests & Analysis** | `POST /projects/{id}/requests/preview`, `POST /projects/{id}/requests`, `POST /projects/{id}/domain`, `PATCH /projects/{id}/workflow` |
| **Findings & Reqs** | `GET /projects/{id}/findings`, `PATCH /projects/{id}/findings/{fid}`, `POST /projects/{id}/findings/bulk-accept`, `GET/POST/PATCH/DELETE /projects/{id}/requirements`, `POST /projects/{id}/requirements/bulk-action` |
| **Graph & Impact** | `GET/POST /projects/{id}/dependencies`, `PATCH/DELETE /projects/{id}/dependencies/{lid}`, `GET /projects/{id}/dependencies/impact`, `PATCH /projects/{id}/dependencies/impact/{fid}`, `GET /projects/{id}/dependencies/requirements/{rid}/preview`, `GET /projects/{id}/dependencies/versions` |
| **Clarifications & Brief** | `POST /projects/{id}/clarifications/{qid}/answer`, `POST /projects/{id}/clarifications/batch-answer`, `GET/PATCH/POST /projects/{id}/deliverables*`, `GET/PATCH /projects/{id}/brief`, `POST /projects/{id}/brief/sync`, `GET /projects/{id}/brief/pdf?lang=en\|ta\|hi\|es` |
| **Budget & Assistant** | `GET /projects/{id}/budget-assessment`, `GET/PUT /budget-config*`, `POST /assistant/chat`, `GET /assistant/suggestions`, `GET /assistant/domains`, `GET/POST /assistant/knowledge`, `GET/POST/PATCH/DELETE /assistant/experts*` |
| **Demo Sandbox** | `POST /auth/demo-login` (clean 0-project start), `POST /auth/demo-reset` (restore 0-project sandbox state) |

---

## 6. Setup & Judge Demo Walkthrough

### Local Setup (Without Docker)
1. **Backend:**
   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   alembic upgrade head
   uvicorn app.main:app --reload --port 8000
   ```
2. **Frontend:**
   ```powershell
   cd frontend
   npm install
   npm run build
   npm run dev
   ```

### 5-Minute Judge Verification Steps
1. Open the app (`/`) or go to `/login` and click **Try Demo Account** (`client@clarityflow.demo`). An interactive 9-chapter walkthrough video opens over the blurred workspace with **Skip Introduction**, Play/Pause, timeline scrubbing, and voice narration toggle.
2. Notice both Demo and Normal accounts share the exact same **5-stage sidebar** (`1. Create Project` through `5. Project Brief`) plus **Deliverables & Criteria**, **Version History**, the **Reset Demo** button, and the floating **ClarityFlow Assistant** (no pre-seeded projects in Demo).
3. In Step 1 & Step 2, create a fresh project, enter a request (plus optional currency-aware budget e.g. `₹2,00,000` and timeline), or resubmit `"No online payment; cash on delivery"` to verify negation & contradiction detection.
4. In Step 3, inspect **Budget Feasibility & Scope Cost Assessment** (`Realistic` / `Tight` / `Underestimated` / `Unrealistic` / `Insufficient Information`), **"How your system could look"** (offline SVG screen sketches), **Looks right** (`Confirm all`), **Needs your answer** (with Undo), and **Dependencies & Impact** (DFS cycle rejection & impact paths).
5. In Step 4, answer topic sets of 3 questions using **"Not sure yet"** and option tiles while watching **"Your brief is growing"** update live.
6. In Step 5, check Deliverables & Criteria impact banners, Version History, Budget Assessment inside Timeline & Budget, and export a shaped PDF (`?lang=en|ta|hi|es`).

---

## 7. Automated Test Results & Known Limitations

- **Backend Automated Tests (`pytest` on SQLite):** Run `cd backend && .\.venv\Scripts\pytest.exe -v` — covers auth & RBAC invite lifecycle, concurrent analysis & code sequence allocation, Alembic migrations `0001`→`0007`, YAML profile validation, persistent rejected findings, DFS cycle rejection, path-explained impact traversal, Tamil + `₹` & Hindi shaped PDF bitmap verification, 65-requirement RFP bulk safety, cross-user 403 isolation, negation handling, and simulated LLM failure fallback.
- **Frontend Production Build:** Verified with `cd frontend && npm run build` (`tsc && vite build`).
- **Known Limitations:**
  - Automated backend and Alembic tests run against SQLite in this local environment because a local PostgreSQL instance is not running on the build host (PostgreSQL dialect & Docker deployment run on Render via `psycopg` v3).
  - Visual verification on mobile viewport widths (360px) was implemented via responsive CSS flex/grid rules and media queries rather than automated headless Playwright browser screenshots on this host.

---

## 8. Roadmap & Team

### Roadmap
- **Now (CodeAstra Final Build):** Per-project ACL + invites, 6 validated YAML domain profiles, separate Findings store + safe bulk review, PostgreSQL dependency graph + DFS cycle rejection + path-explained impacts, topic sets of 3 decisions, offline SVG sketches, and shaped English/Tamil/Hindi/Spanish PDFs.
- **Next 3 Months:** PostgreSQL full-text search across past project templates, Slack/email webhook digests for clarification reminders, and Jira/Linear issue export from approved deliverables.
- **6 Months:** Voice-to-request transcription intake, multi-stakeholder voting on conflicting requirements, and organization-level custom YAML domain registry.

### Team — Golden Dawn (CodeAstra India 2026)
Built end-to-end by **Team Golden Dawn**.
