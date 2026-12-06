# Deploying ClarityFlow on Render (Single Unified Web Service)

ClarityFlow deploys **entirely on Render** using a **single Docker Web Service (`clarityflow`)** and **one private Render Managed PostgreSQL 16 database (`clarityflow-db`)** defined in [`render.yaml`](./render.yaml).

Both the React/Vite SPA frontend and the FastAPI `/api/v1` backend are served from the **same public HTTPS origin** (`https://clarityflow.onrender.com`), eliminating cross-origin CORS issues and separate static-site orchestration.

---

## Container & Routing Architecture

1. **Multi-Stage Root [`Dockerfile`](./Dockerfile):**
   - **Stage 1 (`node:22-alpine`):** Installs frontend dependencies via `npm ci` and builds `frontend/dist` with `VITE_API_BASE_URL=/api/v1`.
   - **Stage 2 (`python:3.12-slim`):** Installs backend requirements (`psycopg[binary]`, FastAPI, Alembic, ReportLab), copies `backend/`, copies the built frontend assets into `/app/frontend_dist`, runs `alembic upgrade head`, and starts `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`.
2. **Routing Precedence in [`backend/app/main.py`](./backend/app/main.py):**
   - `/api/v1/*` API routes, `/docs`, `/redoc`, and `/openapi.json` take precedence over frontend routes; unknown `/api/*` paths return JSON `404` instead of HTML.
   - `/assets/*` serves hashed Vite JS/CSS bundles via `StaticFiles`.
   - `/` and all client-side React Router paths (`/login`, `/app/projects/:id/clarifications`, `/app/projects/:id/deliverables`, etc.) return `index.html` cleanly on reload.

---

## Deploying via Render Blueprint (`render.yaml`)

1. Ensure the latest commit (including `Dockerfile`, `.dockerignore`, and `render.yaml`) is pushed to `main` on GitHub.
2. In the **Render Dashboard**, click **New +** -> **Blueprint** and connect your GitHub repository (`Codeastra` on `main`).
3. Review the two resources created from `render.yaml`:
   - `clarityflow-db` (PostgreSQL 16, `ipAllowList: []` blocking external public DB access)
   - `clarityflow` (Docker Web Service, `healthCheckPath: /api/v1/health`)
4. Optional `sync: false` environment prompts:
   - Leave `FRONTEND_URL` and `CORS_ORIGINS` blank initially — Render injects `RENDER_EXTERNAL_URL` automatically and [`Settings`](./backend/app/config.py) uses it for same-origin HTTPS CORS and password-reset URLs. Only set them if adding a custom domain.
   - Leave `LLM_API_KEY`, `EMBEDDING_API_KEY`, and `SMTP_*` blank unless enabling external AI/email providers.
5. Click **Apply** and wait for `clarityflow-db` to become active and `clarityflow` to run `alembic upgrade head`, pass `/api/v1/health`, and become Live.

---

## Manual Render Web Service Setup (If Not Using Blueprint)

1. **Create PostgreSQL (`clarityflow-db`):** PostgreSQL 16, DB `clarityflow_db`, user `clarityflow`, **Inbound IP Rules empty** (`ipAllowList: []`). Copy the **Internal Database URL**.
2. **Create Docker Web Service (`clarityflow`):**
   - **Environment:** Docker
   - **Dockerfile Path:** `./Dockerfile`
   - **Docker Context:** `.`
   - **Health Check Path:** `/api/v1/health`
   - **Environment Variables:**
     - `APP_ENV=production`
     - `DEBUG=false`
     - `EXPOSE_DEV_RESET_TOKEN=false`
     - `SEED_DEMO_DATA=false`
     - `ALLOW_PRODUCTION_SEED=false`
     - `JWT_SECRET_KEY=<48+ random chars>`
     - `DATABASE_URL=<clarityflow-db Internal Database URL>` (`postgres://` / `postgresql://` auto-normalizes to `postgresql+psycopg://`)

---

## Production Security & Verification Checklist

- **Same-Origin Defaults:** All API calls go to `/api/v1/*` on the same origin (`https://clarityflow.onrender.com`).
- **Database Privacy:** `clarityflow-db` uses private internal networking (`ipAllowList: []`) and `pool_pre_ping=True` + connection recycling.
- **No Dev Secrets Exposed:** `APP_ENV=production` enforces `EXPOSE_DEV_RESET_TOKEN=false`, `DEBUG=false`, and disables demo seeding.
- **Post-Deploy Smoke Checks:**
  - `GET https://<your-app>.onrender.com/api/v1/health` -> `{"status":"ok","database":"connected"}`
  - Refreshing `/login` or `/app/projects/<id>/clarifications` in the browser loads the SPA cleanly without HTTP 404.
  - Register a user, run an analysis, test Stages 4–5, and export a PDF brief.
