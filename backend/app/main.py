from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import get_settings
from app.database import SessionLocal
from app.routers import (
    assistant,
    auth,
    briefs,
    budget,
    clarifications,
    dashboard,
    deliverables,
    dependencies,
    findings,
    health,
    invites,
    notifications,
    projects,
    requirements,
    users,
)
from app.services.seed_service import seed_demo_data

settings = get_settings()


def _resolve_frontend_dist() -> Path | None:
    candidates: list[Path] = []
    if settings.FRONTEND_DIST_DIR:
        candidates.append(Path(settings.FRONTEND_DIST_DIR))
    candidates.append(Path(__file__).resolve().parents[2] / "frontend_dist")
    for path in candidates:
        if path.is_dir() and (path / "index.html").is_file():
            return path.resolve()
    return None


@asynccontextmanager
async def lifespan(_: FastAPI):
    should_seed = settings.SEED_DEMO_DATA and (
        not settings.is_production or settings.ALLOW_PRODUCTION_SEED
    )
    if should_seed:
        db = SessionLocal()
        try:
            seed_demo_data(db)
        except Exception:
            # Allows app boot even if migrations haven't run yet during CLI inspection
            db.rollback()
        finally:
            db.close()
    yield


app = FastAPI(
    title="ClarityFlow API",
    description="Domain-Adaptive Requirements Intelligence and Project Scoping Platform",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Total-Count", "X-Current-Version", "Retry-After"],
)

API_PREFIX = "/api/v1"
app.include_router(health.router, prefix=API_PREFIX)
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(users.router, prefix=API_PREFIX)
app.include_router(dashboard.router, prefix=API_PREFIX)
app.include_router(projects.router, prefix=API_PREFIX)
app.include_router(requirements.router, prefix=API_PREFIX)
app.include_router(findings.router, prefix=API_PREFIX)
app.include_router(dependencies.router, prefix=API_PREFIX)
app.include_router(clarifications.router, prefix=API_PREFIX)
app.include_router(deliverables.router, prefix=API_PREFIX)
app.include_router(briefs.router, prefix=API_PREFIX)
app.include_router(notifications.router, prefix=API_PREFIX)
app.include_router(invites.router, prefix=API_PREFIX)
app.include_router(assistant.router, prefix=API_PREFIX)
app.include_router(budget.router, prefix=API_PREFIX)

FRONTEND_DIST = _resolve_frontend_dist()

if FRONTEND_DIST:
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    index_file = FRONTEND_DIST / "index.html"

    @app.get("/", include_in_schema=False)
    def serve_spa_root() -> FileResponse:
        return FileResponse(str(index_file), headers={"Cache-Control": "no-cache"})

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa_fallback(full_path: str) -> FileResponse:
        # API & OpenAPI documentation routes must never fall back to the SPA index.html
        if (
            full_path == "api"
            or full_path.startswith("api/")
            or full_path in {"docs", "redoc", "openapi.json"}
        ):
            raise HTTPException(status_code=404, detail="Not found")

        candidate = (FRONTEND_DIST / full_path).resolve()
        if candidate.is_relative_to(FRONTEND_DIST) and candidate.is_file():
            return FileResponse(str(candidate))

        return FileResponse(str(index_file), headers={"Cache-Control": "no-cache"})
else:
    @app.get("/")
    def root() -> dict:
        return {
            "name": settings.APP_NAME,
            "status": "running",
            "docs_url": "/docs",
            "health_url": "/api/v1/health",
        }
