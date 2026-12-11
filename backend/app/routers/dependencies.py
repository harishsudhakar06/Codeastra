from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.project import (
    ImpactFlagResponse,
    ImpactFlagUpdate,
    ImpactPreviewResponse,
    RequirementLinkCreate,
    RequirementLinkResponse,
    RequirementLinkUpdate,
    RequirementVersionResponse,
)
from app.services.project_service import ProjectService

router = APIRouter(prefix="/projects/{project_id}/dependencies", tags=["Dependencies & Impact"])


@router.get("", response_model=list[RequirementLinkResponse])
def list_dependency_links(
    project_id: str,
    response: Response,
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[RequirementLinkResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    items = ProjectService.list_links(db, project)
    response.headers["X-Total-Count"] = str(len(items))
    return [RequirementLinkResponse.model_validate(l) for l in items[offset : offset + limit]]


@router.post("", response_model=RequirementLinkResponse, status_code=status.HTTP_201_CREATED)
def create_dependency_link(
    project_id: str,
    payload: RequirementLinkCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RequirementLinkResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    link = ProjectService.create_link(db, project, current_user, payload)
    return RequirementLinkResponse.model_validate(link)


@router.patch("/{link_id}", response_model=RequirementLinkResponse)
def update_dependency_link(
    project_id: str,
    link_id: str,
    payload: RequirementLinkUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RequirementLinkResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    link = ProjectService.update_link(db, project, link_id, current_user, payload)
    return RequirementLinkResponse.model_validate(link)


@router.delete("/{link_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dependency_link(
    project_id: str,
    link_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    ProjectService.delete_link(db, project, link_id, current_user)


@router.get("/impact", response_model=list[ImpactFlagResponse])
def list_impact_flags(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ImpactFlagResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    return [ImpactFlagResponse.model_validate(f) for f in ProjectService.list_impact_flags(db, project)]


@router.patch("/impact/{flag_id}", response_model=ImpactFlagResponse)
def resolve_impact_flag(
    project_id: str,
    flag_id: str,
    payload: ImpactFlagUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ImpactFlagResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    flag = ProjectService.resolve_impact_flag(db, project, flag_id, current_user, payload)
    return ImpactFlagResponse.model_validate(flag)


@router.get("/requirements/{requirement_id}/preview", response_model=ImpactPreviewResponse)
def preview_requirement_impact(
    project_id: str,
    requirement_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ImpactPreviewResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    return ProjectService.preview_requirement_impact(db, project, requirement_id)


@router.get("/versions", response_model=list[RequirementVersionResponse])
def list_requirement_versions(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[RequirementVersionResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    return [
        RequirementVersionResponse.model_validate(v)
        for v in ProjectService.list_requirement_versions(db, project)
    ]
