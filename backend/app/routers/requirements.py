from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.project import (
    BulkActionResultResponse,
    RequirementBulkActionRequest,
    RequirementCreate,
    RequirementResponse,
    RequirementUpdate,
)
from app.services.project_service import ProjectService

router = APIRouter(prefix="/projects/{project_id}/requirements", tags=["Requirements"])


@router.get("", response_model=list[RequirementResponse])
def list_requirements(
    project_id: str,
    response: Response,
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[RequirementResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    items = list(project.requirements or [])
    response.headers["X-Total-Count"] = str(len(items))
    return [RequirementResponse.model_validate(r) for r in items[offset : offset + limit]]


@router.post("", response_model=RequirementResponse, status_code=status.HTTP_201_CREATED)
def create_requirement(
    project_id: str,
    payload: RequirementCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RequirementResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    req = ProjectService.add_requirement(db, project, current_user, payload)
    return RequirementResponse.model_validate(req)


@router.post("/bulk-action", response_model=BulkActionResultResponse)
def bulk_requirement_action(
    project_id: str,
    payload: RequirementBulkActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BulkActionResultResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    return ProjectService.bulk_requirement_action(db, project, current_user, payload)


@router.patch("/{requirement_id}", response_model=RequirementResponse)
def update_requirement(
    project_id: str,
    requirement_id: str,
    payload: RequirementUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RequirementResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    req = ProjectService.update_requirement(db, project, requirement_id, current_user, payload)
    return RequirementResponse.model_validate(req)


@router.delete("/{requirement_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_requirement(
    project_id: str,
    requirement_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    ProjectService.delete_requirement(db, project, requirement_id, current_user)
