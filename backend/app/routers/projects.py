from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.project import (
    ActivityLogResponse,
    AnalysisRunResponse,
    DomainCorrectionRequest,
    ProjectCreate,
    ProjectDetailResponse,
    ProjectRequestCreate,
    ProjectSummaryResponse,
    ProjectUpdate,
    WorkflowUpdateRequest,
)
from app.services.project_service import ProjectService

router = APIRouter(prefix="/projects", tags=["Projects"])


@router.get("", response_model=list[ProjectSummaryResponse])
def list_projects(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ProjectSummaryResponse]:
    projects = ProjectService.list_accessible_projects(db, current_user)
    return [ProjectService.to_summary(p) for p in projects]


@router.post("", response_model=ProjectSummaryResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.create_project(db, current_user, payload)
    return ProjectService.to_summary(project)


@router.get("/{project_id}", response_model=ProjectDetailResponse)
def get_project_detail(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectDetailResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    summary = ProjectService.to_summary(project)
    return ProjectDetailResponse(
        **summary.model_dump(),
        requests=project.requests,
        requirements=project.requirements,
        clarifications=project.clarifications,
        deliverables=project.deliverables,
        brief=project.brief,
        activities=project.activities,
    )


@router.patch("/{project_id}", response_model=ProjectSummaryResponse)
def update_project(
    project_id: str,
    payload: ProjectUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.update_project(db, project, current_user, payload)
    return ProjectService.to_summary(updated)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    db.delete(project)
    db.commit()


@router.post("/{project_id}/requests", response_model=AnalysisRunResponse)
def submit_project_request(
    project_id: str,
    payload: ProjectRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AnalysisRunResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    return ProjectService.submit_and_analyze_request(db, project, current_user, payload)


@router.post("/{project_id}/domain", response_model=ProjectSummaryResponse)
def correct_project_domain(
    project_id: str,
    payload: DomainCorrectionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.correct_domain_and_reanalyze(db, project, current_user, payload)
    return ProjectService.to_summary(updated)


@router.patch("/{project_id}/workflow", response_model=ProjectSummaryResponse)
def update_workflow_stage(
    project_id: str,
    payload: WorkflowUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.set_workflow_stage(db, project, current_user, payload.target_stage)
    return ProjectService.to_summary(updated)


@router.get("/{project_id}/history", response_model=list[ActivityLogResponse])
def get_project_history(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ActivityLogResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    return [ActivityLogResponse.model_validate(item) for item in project.activities]
