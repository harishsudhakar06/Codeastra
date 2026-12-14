import smtplib
import uuid
from datetime import timedelta
from email.message import EmailMessage

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.security import (
    create_access_token,
    ensure_utc,
    generate_reset_token,
    hash_password,
    hash_token,
    utcnow,
    verify_password,
)
from app.models.project import Notification
from app.models.user import PasswordResetToken, User, UserSession
from app.schemas.auth import (
    AuthTokenResponse,
    ChangePasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserResponse,
)


class AuthService:
    @staticmethod
    def register(db: Session, payload: RegisterRequest) -> AuthTokenResponse:
        normalized_email = payload.email.strip().lower()
        existing = db.query(User).filter(User.email == normalized_email).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email address already exists.",
            )

        user = User(
            email=normalized_email,
            full_name=payload.full_name.strip(),
            password_hash=hash_password(payload.password),
            role="client",
            organization=payload.organization.strip(),
            job_title=payload.job_title.strip(),
        )
        db.add(user)
        db.flush()
        db.commit()
        db.refresh(user)

        return AuthService._issue_session_token(db, user)

    @staticmethod
    def login(db: Session, payload: LoginRequest) -> AuthTokenResponse:
        normalized_email = payload.email.strip().lower()
        if normalized_email == "client@clarityflow.demo":
            from app.services.seed_service import seed_demo_data

            seed_demo_data(db)
        user = db.query(User).filter(User.email == normalized_email).first()
        if not user or not verify_password(payload.password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password.",
            )
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This user account is deactivated.",
            )

        return AuthService._issue_session_token(db, user)

    @staticmethod
    def _issue_session_token(db: Session, user: User) -> AuthTokenResponse:
        jti = uuid.uuid4().hex
        token, expires_at = create_access_token(user_id=user.id, role=user.role, jti=jti)
        session = UserSession(
            user_id=user.id,
            jti=jti,
            expires_at=expires_at,
        )
        db.add(session)
        db.commit()
        return AuthTokenResponse(
            access_token=token,
            expires_at=expires_at,
            user=UserResponse.model_validate(user),
        )

    @staticmethod
    def logout(db: Session, jti: str) -> None:
        session = db.query(UserSession).filter(UserSession.jti == jti).first()
        if session and session.revoked_at is None:
            session.revoked_at = utcnow()
            db.commit()

    @staticmethod
    def forgot_password(db: Session, email: str) -> ForgotPasswordResponse:
        settings = get_settings()
        normalized_email = email.strip().lower()
        user = db.query(User).filter(User.email == normalized_email).first()

        generic_message = (
            "If an account exists for that email address, a password reset link has been generated."
        )
        if not user:
            return ForgotPasswordResponse(message=generic_message)

        # Invalidate prior unused tokens for this user
        now = utcnow()
        (
            db.query(PasswordResetToken)
            .filter(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
            .update({"used_at": now})
        )

        raw_token = generate_reset_token()
        reset_record = PasswordResetToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            expires_at=now + timedelta(minutes=settings.RESET_TOKEN_EXPIRE_MINUTES),
        )
        db.add(reset_record)
        db.commit()

        reset_url = f"{settings.FRONTEND_URL.rstrip('/')}/reset-password?token={raw_token}"

        email_configured = bool(settings.SMTP_HOST.strip())
        email_sent = False
        if email_configured:
            email_sent = AuthService._send_reset_email(user.email, reset_url)

        if settings.EXPOSE_DEV_RESET_TOKEN:
            return ForgotPasswordResponse(
                message=generic_message,
                email_delivery_configured=email_configured,
                dev_reset_token=raw_token,
                reset_url=reset_url,
            )
        if not email_configured or not email_sent:
            return ForgotPasswordResponse(
                message=(
                    "Password reset email delivery is not configured or temporarily unavailable on this server. "
                    "Please contact support or your workspace administrator to complete recovery."
                ),
                email_delivery_configured=False,
            )
        return ForgotPasswordResponse(
            message=generic_message,
            email_delivery_configured=True,
        )

    @staticmethod
    def reset_password(db: Session, payload: ResetPasswordRequest) -> None:
        token_digest = hash_token(payload.token.strip())
        now = utcnow()

        record = (
            db.query(PasswordResetToken)
            .filter(PasswordResetToken.token_hash == token_digest)
            .first()
        )
        if not record or record.used_at is not None or ensure_utc(record.expires_at) < now:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Reset token is invalid or has expired.",
            )

        user = db.query(User).filter(User.id == record.user_id).first()
        if not user:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

        user.password_hash = hash_password(payload.new_password)
        record.used_at = now

        # Revoke all active sessions on password reset
        (
            db.query(UserSession)
            .filter(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
            .update({"revoked_at": now})
        )
        db.commit()

    @staticmethod
    def update_profile(db: Session, user: User, payload: ProfileUpdateRequest) -> User:
        if payload.full_name is not None:
            user.full_name = payload.full_name.strip()
        if payload.organization is not None:
            user.organization = payload.organization.strip()
        if payload.job_title is not None:
            user.job_title = payload.job_title.strip()
        if payload.notification_preferences is not None:
            user.notification_preferences = payload.notification_preferences
        db.commit()
        db.refresh(user)
        return user

    @staticmethod
    def change_password(
        db: Session, user: User, payload: ChangePasswordRequest, current_jti: str | None = None
    ) -> None:
        if not verify_password(payload.current_password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )
        user.password_hash = hash_password(payload.new_password)
        now = utcnow()
        q = db.query(UserSession).filter(
            UserSession.user_id == user.id,
            UserSession.revoked_at.is_(None),
        )
        if current_jti:
            q = q.filter(UserSession.jti != current_jti)
        q.update({"revoked_at": now}, synchronize_session=False)
        db.commit()

    @staticmethod
    def _send_reset_email(recipient: str, reset_url: str) -> bool:
        settings = get_settings()
        msg = EmailMessage()
        msg["Subject"] = "ClarityFlow Password Reset"
        msg["From"] = settings.SMTP_FROM_EMAIL
        msg["To"] = recipient
        msg.set_content(
            f"Reset your ClarityFlow password using this link (expires in "
            f"{settings.RESET_TOKEN_EXPIRE_MINUTES} minutes):\n\n{reset_url}"
        )
        try:
            if int(settings.SMTP_PORT) == 465:
                with smtplib.SMTP_SSL(settings.SMTP_HOST, 465, timeout=10) as server:
                    if settings.SMTP_USER and settings.SMTP_PASSWORD:
                        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
                    server.starttls()
                    if settings.SMTP_USER and settings.SMTP_PASSWORD:
                        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                    server.send_message(msg)
            return True
        except Exception:
            return False
