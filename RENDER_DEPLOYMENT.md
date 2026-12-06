# Deploying ClarityFlow on Render

ClarityFlow is configured to run **entirely on Render** using three Render-managed resources defined in [`render.yaml`](./render.yaml):

1. **`clarityflow-db`** — Render Managed PostgreSQL 16 (private internal network only via `ipAllowList: []`).
2. **`clarityflow-api`** — Render Python Web Service (`backend/`) running `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT` with `/api/v1/health`.
3. **`clarityflow-web`** — Render Static Site (`frontend/`) built with `npm ci && npm run build`, publishing `dist/` with SPA history fallback (`/* -> /index.html`).

---

## Option A: Deploy via Render Blueprint (`render.yaml`) — Recommended

1. Push the latest repository changes (including `render.yaml`) to GitHub.
2. Open the Render Dashboard -> **New +** -> **Blueprint**.
3. Connect your GitHub repository (`Codeastra` / `ClarityFlow`).
4. Render detects `render.yaml` and prompts for any `sync: false` environment variables:
   - **`FRONTEND_URL`**: `https://clarityflow-web.onrender.com` (or your assigned/custom frontend URL).
   - **`CORS_ORIGINS`**: `https://clarityflow-web.onrender.com` (comma-separated if adding a custom domain).
   - Optional external keys (`LLM_API_KEY`, `EMBEDDING_API_KEY`, `SMTP_*`) — leave blank unless enabling external LLM/SMTP email delivery.
5. Apply the Blueprint and wait for:
   - `clarityflow-db` to become available.
   - `clarityflow-api` to run `alembic upgrade head`, pass `/api/v1/health`, and go live.
   - `clarityflow-web` to receive `clarityflow-api`'s host automatically via `VITE_API_BASE_URL`, build `dist/`, and publish cleanly.

> Note: If Render assigns a randomized suffix to your static site URL (for example `https://clarityflow-web-xxxx.onrender.com`), update `FRONTEND_URL` and `CORS_ORIGINS` on `clarityflow-api` to match that exact URL and redeploy `clarityflow-api`.

---

## Option B: Manual Render Dashboard Setup (Without Blueprint)

### 1. Create PostgreSQL Database (`clarityflow-db`)
- **PostgreSQL Version:** `16`
- **Database Name:** `clarityflow_db`
- **User:** `clarityflow`
- **Access Control:** Leave **Inbound IP Rules empty** (`ipAllowList: []`) so PostgreSQL is only reachable inside Render's private network via the **Internal Database URL**.

### 2. Create Backend Web Service (`clarityflow-api`)
- **Runtime:** Python 3 (`3.12.8`)
- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/api/v1/health`
- **Required Environment Variables:**
  - `APP_ENV=production`
  - `DEBUG=false`
  - `EXPOSE_DEV_RESET_TOKEN=false`
  - `SEED_DEMO_DATA=false`
  - `ALLOW_PRODUCTION_SEED=false`
  - `JWT_SECRET_KEY=<generate-strong-random-48+-char-secret>`
  - `DATABASE_URL=<paste clarityflow-db Internal Database URL>` (the backend automatically converts `postgres://` or `postgresql://` to `postgresql+psycopg://`)
  - `FRONTEND_URL=https://<your-frontend>.onrender.com`
  - `CORS_ORIGINS=https://<your-frontend>.onrender.com`

### 3. Create Frontend Static Site (`clarityflow-web`)
- **Root Directory:** `frontend`
- **Build Command:** `npm ci && npm run build`
- **Publish Directory:** `dist`
- **Environment Variable:**
  - `VITE_API_BASE_URL=https://<your-backend>.onrender.com/api/v1`
- **Rewrite Rule (Required for React Router):**
  - Source: `/*` -> Destination: `/index.html` -> Action: `Rewrite`

---

## Production Security Checklist

- **Dev Reset Token Disabled:** `APP_ENV=production` automatically enforces `EXPOSE_DEV_RESET_TOKEN=false` so `/api/v1/auth/forgot-password` never returns `dev_reset_token` or `reset_url` in HTTP responses. Configure `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM_EMAIL` to deliver reset links via email.
- **Demo Seeding Disabled:** `SEED_DEMO_DATA=false` and `ALLOW_PRODUCTION_SEED=false` prevent demo credentials from being created in production databases.
- **Database Privacy:** `clarityflow-db` uses `ipAllowList: []` and internal Render networking only.
- **Ephemeral Filesystem Safety:** PDF Project Briefs are generated in memory via ReportLab (`BytesIO`) and streamed directly with `Content-Disposition`, requiring no persistent local disk storage.
- **Render Free Tier Cold Starts:** On Render Free plans, `clarityflow-api` spins down after inactivity (~15 minutes) and takes ~30–50 seconds on the first cold request; `pool_pre_ping=True` and connection recycling are configured in SQLAlchemy to handle wakeups cleanly.
