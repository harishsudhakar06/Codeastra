import re

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.project import (
    BriefApproveRequest,
    BriefSyncResolveRequest,
    ProjectBriefResponse,
    ProjectBriefRevisionResponse,
    ProjectBriefUpdate,
)
from app.services.pdf_service import generate_project_brief_pdf
from app.services.project_service import ProjectService

router = APIRouter(prefix="/projects/{project_id}/brief", tags=["Project Brief"])


@router.get("", response_model=ProjectBriefResponse)
def get_brief(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectBriefResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    if not project.brief:
        raise NotFoundError("Project brief")
    return ProjectBriefResponse.model_validate(project.brief)


@router.patch("", response_model=ProjectBriefResponse)
def update_brief(
    project_id: str,
    payload: ProjectBriefUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectBriefResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    brief = ProjectService.update_brief(db, project, current_user, payload)
    return ProjectBriefResponse.model_validate(brief)


@router.post("/sync", response_model=ProjectBriefResponse)
def sync_brief(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectBriefResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    brief = ProjectService.regenerate_brief(db, project, current_user)
    return ProjectBriefResponse.model_validate(brief)


@router.post("/resolve-sync", response_model=ProjectBriefResponse)
def resolve_brief_sync(
    project_id: str,
    payload: BriefSyncResolveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectBriefResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    brief = ProjectService.resolve_brief_sync(db, project, current_user, payload)
    return ProjectBriefResponse.model_validate(brief)


@router.post("/approve", response_model=ProjectBriefResponse)
def approve_brief_scope(
    project_id: str,
    payload: BriefApproveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectBriefResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    brief = ProjectService.approve_brief_scope(db, project, current_user, payload)
    return ProjectBriefResponse.model_validate(brief)


@router.get("/revisions", response_model=list[ProjectBriefRevisionResponse])
def list_brief_revisions(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ProjectBriefRevisionResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    revs = ProjectService.list_brief_revisions(db, project)
    return [ProjectBriefRevisionResponse.model_validate(r) for r in revs]


@router.get("/pdf")
def export_brief_pdf(
    project_id: str,
    lang: str = Query(default="en", max_length=10),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    pdf_bytes = generate_project_brief_pdf(project, lang=lang)

    ProjectService._log_activity(
        db,
        project_id=project.id,
        actor=current_user,
        action_type="brief_exported_pdf",
        summary=f"Exported Project Brief PDF ({len(pdf_bytes)} bytes).",
    )
    db.commit()

    safe_slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", project.title).strip("_") or "ClarityFlow_Brief"
    filename = f"{safe_slug}_Brief.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
