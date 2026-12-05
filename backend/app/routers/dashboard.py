from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.security import get_current_user, require_role
from app.database import get_db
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
    current_user: User = Depends(require_role("team")),
    db: Session = Depends(get_db),
) -> DashboardResponse:
    return ProjectService.build_dashboard(db, current_user, role_view="team")
