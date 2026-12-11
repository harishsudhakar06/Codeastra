from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.security import get_current_user, get_current_user_and_jti
from app.database import get_db
from app.models.user import User
from app.schemas.auth import ChangePasswordRequest, ProfileUpdateRequest, UserResponse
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
