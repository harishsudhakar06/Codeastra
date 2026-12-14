from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenError
from app.core.security import get_current_user
from app.database import get_db
from app.models.project import Project, ProjectBrief, ProjectMember
from app.models.user import User
from app.schemas.project import DashboardResponse
from app.services.project_service import ProjectService

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/client", response_model=DashboardResponse)
def get_client_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardResponse:
    return ProjectService.build_dashboard(db, current_user, role_view="client")


@router.get("/team", response_model=DashboardResponse)
def get_team_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardResponse:
    # Restrict Developer Workspace dashboard strictly to authorized developer roles,
    # invited project developers, or the dedicated judge demo user after Stage 5 brief exists.
    has_dev_role = (current_user.role or "").lower() in {"developer", "team", "admin"}
    has_dev_membership = (
        db.query(ProjectMember)
        .filter(
            ProjectMember.user_id == current_user.id,
            ProjectMember.role == "developer",
        )
        .first()
        is not None
    )
    has_demo_handover = (
        ProjectService.is_demo_user(current_user)
        and db.query(ProjectBrief)
        .join(Project, Project.id == ProjectBrief.project_id)
        .filter(
            Project.owner_id == current_user.id,
            Project.deleted_at.is_(None),
            (ProjectBrief.approved_at.isnot(None)) | (Project.brief_reviewed.is_(True)),
        )
        .first()
        is not None
    )
    if not (has_dev_role or has_dev_membership or has_demo_handover):
        raise ForbiddenError("Developer role or project developer invitation is required to access the Developer Workspace.")
    return ProjectService.build_dashboard(db, current_user, role_view="shared")
