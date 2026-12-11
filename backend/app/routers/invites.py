from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.project import AcceptInviteResponse, InvitePreviewResponse
from app.services.project_service import ProjectService

router = APIRouter(prefix="/invites", tags=["Invites"])


@router.get("/{token}", response_model=InvitePreviewResponse)
def preview_invite(
    token: str,
    db: Session = Depends(get_db),
) -> InvitePreviewResponse:
    return ProjectService.preview_invite(db, token)


@router.post("/{token}/accept", response_model=AcceptInviteResponse)
def accept_invite(
    token: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AcceptInviteResponse:
    return ProjectService.accept_invite(db, token, current_user)
