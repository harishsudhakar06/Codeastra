import logging
from functools import lru_cache
from typing import List

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger("clarityflow.config")

_DEV_DEFAULT_CORS = "http://localhost:5173,http://localhost:3000,http://localhost:8080"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "ClarityFlow"
    APP_ENV: str = "development"
    DEBUG: bool = True
    FRONTEND_URL: str = "http://localhost:5173"
    CORS_ORIGINS: str = _DEV_DEFAULT_CORS
    RENDER_EXTERNAL_URL: str = ""
    FRONTEND_DIST_DIR: str = ""

    JWT_SECRET_KEY: str = Field(default="dev-only-insecure-secret-change-in-production")
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720
    RESET_TOKEN_EXPIRE_MINUTES: int = 30
    EXPOSE_DEV_RESET_TOKEN: bool = True

    DATABASE_URL: str = (
        "postgresql+psycopg://clarityflow:clarityflow_local_dev@localhost:5432/clarityflow_db"
    )

    LLM_PROVIDER: str = "none"
    LLM_API_KEY: str = ""
    LLM_BASE_URL: str = "https://api.openai.com/v1"
    LLM_MODEL: str = "gpt-4o-mini"

    EMBEDDING_PROVIDER: str = "local"
    EMBEDDING_API_KEY: str = ""
    EMBEDDING_MODEL: str = "text-embedding-3-small"

    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "noreply@clarityflow.example.com"

    SEED_DEMO_DATA: bool = True
    ALLOW_PRODUCTION_SEED: bool = False
    RATE_LIMIT_ENABLED: bool = True
    INVITE_EXPIRE_HOURS: int = 72

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        url = (value or "").strip()
        # Render PostgreSQL supplies postgres:// or postgresql://; SQLAlchemy uses psycopg v3 here
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url[len("postgres://") :]
        if url.startswith("postgresql://"):
            return "postgresql+psycopg://" + url[len("postgresql://") :]
        return url

    @field_validator("FRONTEND_URL", "RENDER_EXTERNAL_URL", mode="before")
    @classmethod
    def normalize_url_field(cls, value: str) -> str:
        raw = (value or "").strip().rstrip("/")
        if raw and not raw.startswith(("http://", "https://")):
            scheme = "http://" if raw.startswith(("localhost", "127.0.0.1")) else "https://"
            return f"{scheme}{raw}"
        return raw

    @property
    def is_production(self) -> bool:
        return self.APP_ENV.strip().lower() == "production"

    @model_validator(mode="after")
    def enforce_production_safety(self) -> "Settings":
        if self.is_production:
            self.DEBUG = False
            self.EXPOSE_DEV_RESET_TOKEN = False
            if self.RENDER_EXTERNAL_URL and (
                not self.FRONTEND_URL or "localhost" in self.FRONTEND_URL
            ):
                self.FRONTEND_URL = self.RENDER_EXTERNAL_URL
            if self.JWT_SECRET_KEY in {
                "dev-only-insecure-secret-change-in-production",
                "replace-me-with-strong-secret-key",
                "change-this-to-a-secure-random-string-in-production",
            }:
                logger.warning(
                    "JWT_SECRET_KEY is using a placeholder value in production; configure a strong secret."
                )
        return self

    @property
    def cors_origin_list(self) -> List[str]:
        origins: list[str] = []
        include_cors_raw = not (
            self.is_production
            and self.CORS_ORIGINS.strip() == _DEV_DEFAULT_CORS
            and (self.RENDER_EXTERNAL_URL or (self.FRONTEND_URL and "localhost" not in self.FRONTEND_URL))
        )
        if include_cors_raw:
            for item in self.CORS_ORIGINS.split(","):
                origin = item.strip().rstrip("/")
                if not origin:
                    continue
                if not origin.startswith(("http://", "https://")):
                    scheme = "http://" if origin.startswith(("localhost", "127.0.0.1")) else "https://"
                    origin = f"{scheme}{origin}"
                if origin not in origins:
                    origins.append(origin)
        for candidate in (self.FRONTEND_URL, self.RENDER_EXTERNAL_URL):
            if candidate and candidate not in origins:
                origins.append(candidate)
        return origins


@lru_cache
def get_settings() -> Settings:
    return Settings()
