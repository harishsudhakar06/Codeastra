from dataclasses import asdict

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limit
from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.project import (
    AlternativeActionRequest,
    ClarificationModeUpdate,
    ProjectSummaryResponse,
    PrototypeActionRequest,
    PublicDemoAnalyzeRequest,
)
from app.services.nlp.domain_profiles import ALL_SUPPORTED_DOMAIN_NAMES, resolve_domain_profile
from app.services.nlp.intelligence_pipeline import IntelligencePipeline
from app.services.project_service import ProjectService

router = APIRouter(tags=["Health & Public Demo"])

DEMO_SAMPLES = [
    {
        "id": "retail-bookstore",
        "title": "Campus Retail Bookstore Website",
        "domain_hint": "Retail / Online Sales",
        "raw_text": (
            "I need a modern website for my bookstore. "
            "Students should be able to buy books online. "
            "It should be ready quickly."
        ),
        "description": "Deliberately vague retail prompt demonstrating ambiguity, missing decisions, ordering alternatives & wireframe previews.",
    },
    {
        "id": "edu-learning",
        "title": "Student Learning & Assessment Application",
        "domain_hint": "Education / EdTech",
        "raw_text": (
            "Build an application for students to learn, attend tests and check their performance."
        ),
        "description": "Educational platform demonstrating role, assessment format, grading workflow & analytics discovery.",
    },
    {
        "id": "mfg-monitoring",
        "title": "Manufacturing Production Monitoring System",
        "domain_hint": "Manufacturing / Operations",
        "raw_text": (
            "We need a system to monitor production and alert us when something goes wrong."
        ),
        "description": "Industrial monitoring prompt surfacing equipment parameters, thresholds, shift conditions & alert channels.",
    },
    {
        "id": "design-poster",
        "title": "Festival Poster Design Brief",
        "domain_hint": "Creative & Design Service",
        "raw_text": "Create a professional festival poster urgently.",
        "description": "Non-software deliverable proving domain adaptability (dimensions, text copy, brand assets & print/social destinations).",
    },
]


@router.get("/health")
def health_check(db: Session = Depends(get_db)) -> dict:
    db.execute(text("SELECT 1"))
    return {"status": "ok", "service": "ClarityFlow API", "database": "connected"}


@router.get("/public/samples")
def list_demo_samples() -> list[dict]:
    return DEMO_SAMPLES


@router.get("/public/domains")
def list_supported_domains() -> list[dict]:
    domains: list[dict] = []
    for name in ALL_SUPPORTED_DOMAIN_NAMES:
        if name in {"Auto-detect", "Custom Domain"}:
            domains.append(
                {
                    "name": name,
                    "subdomains": [],
                    "modules": [],
                    "default_roles": [],
                }
            )
            continue
        prof = resolve_domain_profile(name)
        domains.append(
            {
                "name": name,
                "subdomains": list(prof.subdomains),
                "modules": [m[0] for m in prof.module_keywords],
                "default_roles": list(prof.default_roles),
            }
        )
    return domains


@router.post("/public/demo-analyze", dependencies=[Depends(rate_limit("public_sample", 15, 60))])
def public_demo_analyze(payload: PublicDemoAnalyzeRequest) -> dict:
    """
    Runs the live IntelligencePipeline statelessly for landing-page / judge exploration.
    Never writes unconfirmed suggestions into a database or invents client approvals.
    """
    pipeline = IntelligencePipeline()
    out = pipeline.run(
        project_title=payload.project_title,
        raw_text=payload.raw_text,
    )
    metrics = out.metadata.get("intelligence_metrics", {})
    return {
        "project_title": payload.project_title,
        "clarification_mode": payload.clarification_mode,
        "raw_text": payload.raw_text,
        "domain": out.domain,
        "detected_context": out.detected_context,
        "certainty_score": out.certainty_score,
        "metrics": metrics,
        "requirements": [asdict(r) for r in out.requirements],
        "questions": [asdict(q) for q in out.questions],
        "alternatives": out.alternatives,
        "prototype_concepts": out.prototype_concepts,
        "deliverables": out.deliverables,
        "brief_sections": out.brief_sections,
        "nlp_mode": out.metadata.get("nlp_provider", "rule-based"),
    }


@router.patch("/projects/{project_id}/clarification-mode", response_model=ProjectSummaryResponse, tags=["Clarifications"])
def update_clarification_mode(
    project_id: str,
    payload: ClarificationModeUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.set_clarification_mode(db, project, current_user, payload)
    return ProjectService.to_summary(updated)


@router.post("/projects/{project_id}/alternatives/{alternative_id}/action", response_model=ProjectSummaryResponse, tags=["Projects"])
def act_on_alternative(
    project_id: str,
    alternative_id: str,
    payload: AlternativeActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.handle_alternative_action(db, project, current_user, alternative_id, payload)
    return ProjectService.to_summary(updated)


@router.post("/projects/{project_id}/prototypes/{concept_id}/action", response_model=ProjectSummaryResponse, tags=["Projects"])
def act_on_prototype_concept(
    project_id: str,
    concept_id: str,
    payload: PrototypeActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.handle_prototype_action(db, project, current_user, concept_id, payload)
    return ProjectService.to_summary(updated)
