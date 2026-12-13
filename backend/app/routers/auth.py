from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenError
from app.core.rate_limit import rate_limit
from app.core.security import get_current_user, get_current_user_and_jti
from app.database import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthTokenResponse,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserResponse,
)
from app.services.auth_service import AuthService
from app.services.seed_service import reset_demo_workspace, seed_demo_data

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    return AuthService.register(db, payload)


@router.post("/login", response_model=AuthTokenResponse, dependencies=[Depends(rate_limit("login", 20, 60))])
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    return AuthService.login(db, payload)


@router.post("/demo-login", response_model=AuthTokenResponse, dependencies=[Depends(rate_limit("login", 20, 60))])
def demo_login(db: Session = Depends(get_db)) -> AuthTokenResponse:
    seed_demo_data(db)
    demo_user = db.query(User).filter(User.email == "client@clarityflow.demo").first()
    if not demo_user:
        return AuthService.login(db, LoginRequest(email="client@clarityflow.demo", password="ClarityDemo123!"))
    return AuthService._issue_session_token(db, demo_user)


@router.post("/demo-login-developer", response_model=AuthTokenResponse, dependencies=[Depends(rate_limit("login", 20, 60))])
def demo_login_developer(db: Session = Depends(get_db)) -> AuthTokenResponse:
    seed_demo_data(db)
    dev_user = db.query(User).filter(User.email == "developer@clarityflow.demo").first()
    if not dev_user:
        return AuthService.login(db, LoginRequest(email="developer@clarityflow.demo", password="ClarityDevDemo123!"))
    return AuthService._issue_session_token(db, dev_user)


@router.post("/demo-reset")
def demo_reset(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    if (current_user.email or "").lower() not in {"client@clarityflow.demo", "developer@clarityflow.demo"}:
        raise ForbiddenError("Demo reset is restricted to the official demo accounts.")
    counts = reset_demo_workspace(db, current_user)
    return {
        "message": "Demo workspace reset to a clean empty state (0 projects).",
        **counts,
    }


@router.post("/logout")
def logout(
    user_and_jti: tuple[User, str] = Depends(get_current_user_and_jti),
    db: Session = Depends(get_db),
) -> dict:
    _, jti = user_and_jti
    AuthService.logout(db, jti)
    return {"message": "Logged out successfully."}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(current_user)


@router.post("/forgot-password", response_model=ForgotPasswordResponse, dependencies=[Depends(rate_limit("password_reset", 10, 60))])
def forgot_password(
    payload: ForgotPasswordRequest, db: Session = Depends(get_db)
) -> ForgotPasswordResponse:
    return AuthService.forgot_password(db, payload.email)


@router.post("/reset-password", dependencies=[Depends(rate_limit("password_reset", 10, 60))])
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)) -> dict:
    AuthService.reset_password(db, payload)
    return {"message": "Password reset successfully. You may now log in with your new password."}
