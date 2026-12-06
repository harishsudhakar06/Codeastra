from app.config import Settings


def test_render_database_url_scheme_normalization() -> None:
    s1 = Settings(DATABASE_URL="postgres://user:pass@dpg-123.internal/clarityflow_db")
    assert s1.DATABASE_URL == "postgresql+psycopg://user:pass@dpg-123.internal/clarityflow_db"

    s2 = Settings(DATABASE_URL="postgresql://user:pass@dpg-123.internal:5432/clarityflow_db?sslmode=require")
    assert s2.DATABASE_URL == "postgresql+psycopg://user:pass@dpg-123.internal:5432/clarityflow_db?sslmode=require"


def test_production_safety_disables_debug_and_dev_reset_token() -> None:
    prod = Settings(
        APP_ENV="production",
        DEBUG=True,
        EXPOSE_DEV_RESET_TOKEN=True,
        SEED_DEMO_DATA=True,
        FRONTEND_URL="clarityflow-web.onrender.com/",
        CORS_ORIGINS="clarityflow-web.onrender.com/,https://custom.clarityflow.app/",
    )
    assert prod.is_production is True
    assert prod.DEBUG is False
    assert prod.EXPOSE_DEV_RESET_TOKEN is False
    assert prod.ALLOW_PRODUCTION_SEED is False
    assert prod.FRONTEND_URL == "https://clarityflow-web.onrender.com"
    assert prod.cors_origin_list == [
        "https://clarityflow-web.onrender.com",
        "https://custom.clarityflow.app",
    ]
