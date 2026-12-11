from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.project import (
    FindingResponse,
    FindingsBulkAcceptRequest,
    FindingsBulkAcceptResponse,
    FindingUpdate,
)
from app.services.project_service import ProjectService

router = APIRouter(prefix="/projects/{project_id}/findings", tags=["Findings"])


@router.get("", response_model=list[FindingResponse])
def list_findings(
    project_id: str,
    response: Response,
    classification: str | None = Query(default=None),
    review_status: str | None = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[FindingResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    items = list(project.findings or [])
    if classification:
        items = [f for f in items if f.classification == classification]
    if review_status:
        items = [f for f in items if f.review_status == review_status]
    response.headers["X-Total-Count"] = str(len(items))
    return [FindingResponse.model_validate(f) for f in items[offset : offset + limit]]


@router.patch("/{finding_id}", response_model=FindingResponse)
def update_finding(
    project_id: str,
    finding_id: str,
    payload: FindingUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FindingResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    finding = ProjectService.update_finding(db, project, finding_id, current_user, payload)
    return FindingResponse.model_validate(finding)


@router.post("/bulk-accept", response_model=FindingsBulkAcceptResponse)
def bulk_accept_findings(
    project_id: str,
    payload: FindingsBulkAcceptRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FindingsBulkAcceptResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    return ProjectService.bulk_accept_findings(db, project, current_user, payload)
