from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.security import get_current_user, get_current_user_and_jti
from app.database import get_db
from app.models.user import User
from app.schemas.auth import (
    ChangePasswordRequest,
    ProfileUpdateRequest,
    UserResponse,
    UserRoleUpdate,
)
from app.services.auth_service import AuthService

router = APIRouter(prefix="/users", tags=["Users"])


@router.patch("/profile", response_model=UserResponse)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    updated = AuthService.update_profile(db, current_user, payload)
    return UserResponse.model_validate(updated)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    user_and_jti: tuple[User, str] = Depends(get_current_user_and_jti),
    db: Session = Depends(get_db),
) -> dict:
    current_user, jti = user_and_jti
    AuthService.change_password(db, current_user, payload, current_jti=jti)
    return {"message": "Password updated successfully."}


@router.patch("/{user_id}/role", response_model=UserResponse)
def assign_user_role(
    user_id: str,
    payload: UserRoleUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    if (current_user.role or "").lower() != "admin":
        raise ForbiddenError("Only an administrator may approve or change account roles.")
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise NotFoundError("User")
    target.role = payload.role
    db.commit()
    db.refresh(target)
    return UserResponse.model_validate(target)
