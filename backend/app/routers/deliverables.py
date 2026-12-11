from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.project import (
    BulkActionResultResponse,
    DeliverableApprovalRequest,
    DeliverableBulkActionRequest,
    DeliverableCreate,
    DeliverableResponse,
    DeliverableUpdate,
    ProjectSummaryResponse,
)
from app.services.project_service import ProjectService

router = APIRouter(prefix="/projects/{project_id}/deliverables", tags=["Deliverables"])


@router.get("", response_model=list[DeliverableResponse])
def list_deliverables(
    project_id: str,
    response: Response,
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[DeliverableResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    items = list(project.deliverables or [])
    response.headers["X-Total-Count"] = str(len(items))
    return [DeliverableResponse.model_validate(d) for d in items[offset : offset + limit]]


@router.post("", response_model=DeliverableResponse, status_code=status.HTTP_201_CREATED)
def create_deliverable(
    project_id: str,
    payload: DeliverableCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DeliverableResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    deliv = ProjectService.add_deliverable(db, project, current_user, payload)
    return DeliverableResponse.model_validate(deliv)


@router.patch("/{deliverable_id}", response_model=DeliverableResponse)
def update_deliverable(
    project_id: str,
    deliverable_id: str,
    payload: DeliverableUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DeliverableResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    deliv = ProjectService.update_deliverable(db, project, deliverable_id, current_user, payload)
    return DeliverableResponse.model_validate(deliv)


@router.delete("/{deliverable_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_deliverable(
    project_id: str,
    deliverable_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    ProjectService.delete_deliverable(db, project, deliverable_id, current_user)


@router.post("/{deliverable_id}/approve", response_model=DeliverableResponse)
def approve_or_update_deliverable_status(
    project_id: str,
    deliverable_id: str,
    payload: DeliverableApprovalRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DeliverableResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    deliv = ProjectService.approve_or_update_deliverable_status(
        db, project, deliverable_id, current_user, payload
    )
    return DeliverableResponse.model_validate(deliv)


@router.post("/bulk-action", response_model=BulkActionResultResponse)
def bulk_deliverable_action(
    project_id: str,
    payload: DeliverableBulkActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BulkActionResultResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    return ProjectService.bulk_deliverable_action(db, project, current_user, payload)


@router.post("/confirm-review", response_model=ProjectSummaryResponse)
def confirm_deliverables_review(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.confirm_deliverables_review(db, project, current_user)
    return ProjectService.to_summary(updated)
