from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import SessionLocal
from app.routers import (
    auth,
    briefs,
    clarifications,
    dashboard,
    deliverables,
    health,
    notifications,
    projects,
    requirements,
    users,
)
from app.services.seed_service import seed_demo_data

settings = get_settings()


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
    expose_headers=["Content-Disposition"],
)

API_PREFIX = "/api/v1"
app.include_router(health.router, prefix=API_PREFIX)
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(users.router, prefix=API_PREFIX)
app.include_router(dashboard.router, prefix=API_PREFIX)
app.include_router(projects.router, prefix=API_PREFIX)
app.include_router(requirements.router, prefix=API_PREFIX)
app.include_router(clarifications.router, prefix=API_PREFIX)
app.include_router(deliverables.router, prefix=API_PREFIX)
app.include_router(briefs.router, prefix=API_PREFIX)
app.include_router(notifications.router, prefix=API_PREFIX)


@app.get("/")
def root() -> dict:
    return {
        "name": settings.APP_NAME,
        "status": "running",
        "docs_url": "/docs",
        "health_url": "/api/v1/health",
    }
