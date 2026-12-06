import importlib
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings, get_settings


def test_render_database_url_scheme_normalization() -> None:
    s1 = Settings(DATABASE_URL="postgres://user:pass@dpg-123.internal/clarityflow_db")
    assert s1.DATABASE_URL == "postgresql+psycopg://user:pass@dpg-123.internal/clarityflow_db"

    s2 = Settings(
        DATABASE_URL="postgresql://user:pass@dpg-123.internal:5432/clarityflow_db?sslmode=require"
    )
    assert (
        s2.DATABASE_URL
        == "postgresql+psycopg://user:pass@dpg-123.internal:5432/clarityflow_db?sslmode=require"
    )


def test_production_safety_disables_debug_and_dev_reset_token() -> None:
    prod = Settings(
        APP_ENV="production",
        DEBUG=True,
        EXPOSE_DEV_RESET_TOKEN=True,
        SEED_DEMO_DATA=True,
        RENDER_EXTERNAL_URL="https://clarityflow.onrender.com/",
    )
    assert prod.is_production is True
    assert prod.DEBUG is False
    assert prod.EXPOSE_DEV_RESET_TOKEN is False
    assert prod.ALLOW_PRODUCTION_SEED is False
    assert prod.FRONTEND_URL == "https://clarityflow.onrender.com"
    assert prod.cors_origin_list == ["https://clarityflow.onrender.com"]


def test_unified_spa_serving_and_api_precedence(tmp_path: Path, monkeypatch) -> None:
    dist = tmp_path / "frontend_dist"
    assets = dist / "assets"
    assets.mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><html><body>ClarityFlow SPA</body></html>", encoding="utf-8")
    (assets / "index-test.js").write_text("console.log('clarityflow');", encoding="utf-8")

    monkeypatch.setenv("FRONTEND_DIST_DIR", str(dist))
    get_settings.cache_clear()
    import app.main as main_mod

    importlib.reload(main_mod)
    try:
        test_client = TestClient(main_mod.app)
        root_res = test_client.get("/")
        assert root_res.status_code == 200
        assert "ClarityFlow SPA" in root_res.text

        spa_res = test_client.get("/app/projects/demo-1/clarifications")
        assert spa_res.status_code == 200
        assert "ClarityFlow SPA" in spa_res.text

        asset_res = test_client.get("/assets/index-test.js")
        assert asset_res.status_code == 200
        assert "console.log('clarityflow')" in asset_res.text

        unknown_api = test_client.get("/api/v1/nonexistent-endpoint")
        assert unknown_api.status_code == 404
        assert unknown_api.headers["content-type"].startswith("application/json")
    finally:
        monkeypatch.delenv("FRONTEND_DIST_DIR", raising=False)
        get_settings.cache_clear()
        importlib.reload(main_mod)
