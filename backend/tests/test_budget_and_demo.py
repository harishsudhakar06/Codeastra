from __future__ import annotations

from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text


def _register_and_auth(client: TestClient, email: str, full_name: str) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": full_name,
            "password": "Password123!",
            "organization": "Golden Dawn QA",
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_budget_feasibility_classifications_and_chatbot_explanation(
    client: TestClient, db_session
) -> None:
    headers = _register_and_auth(client, "budget_qa@example.com", "Budget QA")

    # 1. Healthcare multi-branch complex scope with INR 2,00,000 -> Underestimated / Unrealistic
    hosp = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "City Hospital Portal", "domain": "Healthcare and Hospitals"},
    ).json()
    req_text = (
        "1. Patients can register, book doctor appointments, and download lab reports.\n"
        "2. Clinic staff manage HIPAA encrypted electronic medical records and billing.\n"
        "3. Integrate online Stripe / Razorpay payment gateway and SMS appointment alerts.\n"
        "4. Support multi-branch hospital inventory and pharmacy reconciliation.\n"
        "5. Administrators manage doctor roles, branch audits, and analytics dashboards.\n"
    )
    a1 = client.post(
        f"/api/v1/projects/{hosp['id']}/requests",
        headers=headers,
        json={"raw_text": req_text, "budget_range": "₹2,00,000", "target_timeline": "3 weeks"},
    )
    assert a1.status_code in (200, 201), a1.text
    d_hosp = client.get(f"/api/v1/projects/{hosp['id']}", headers=headers).json()
    ba = d_hosp["budget_assessment"]
    assert ba is not None
    assert ba["currency"] == "INR"
    assert ba["feasibility_status"] in {"Underestimated", "Unrealistic"}
    assert ba["estimated_min"] is not None and ba["estimated_min"] > 200000
    assert ba["timeline_budget_joint_assessment"] == "not_jointly_achievable"
    assert len(ba["cost_drivers"]) >= 2
    assert len(ba["cost_reduction_suggestions"]) >= 1
    assert "not a guaranteed" in ba["disclaimer"].lower()

    # Chatbot answers live budget feasibility questions
    chat_res = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "Is my budget realistic for this project?", "project_id": hosp["id"]},
    )
    assert chat_res.status_code == 200, chat_res.text
    assert chat_res.json()["intent"] == "budget_feasibility"
    assert ba["feasibility_status"] in chat_res.json()["reply"]

    # 2. Missing budget -> Insufficient Information
    shop = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "Retail No Budget", "domain": "Retail and E-commerce"},
    ).json()
    client.post(
        f"/api/v1/projects/{shop['id']}/requests",
        headers=headers,
        json={"raw_text": "Customers can browse product catalogue and submit orders."},
    )
    d_no_budget = client.get(f"/api/v1/projects/{shop['id']}/budget-assessment", headers=headers).json()
    assert d_no_budget["feasibility_status"] == "Insufficient Information"

    # 3. Generous realistic budget -> Realistic
    rich = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "Realistic Shop", "domain": "Retail and E-commerce"},
    ).json()
    client.post(
        f"/api/v1/projects/{rich['id']}/requests",
        headers=headers,
        json={
            "raw_text": "Customers browse product catalogue and place online orders.",
            "budget_range": "$25,000",
            "target_timeline": "8 weeks",
        },
    )
    d_rich = client.get(f"/api/v1/projects/{rich['id']}/budget-assessment", headers=headers).json()
    assert d_rich["feasibility_status"] == "Realistic"
    assert d_rich["timeline_budget_joint_assessment"] == "achievable"

    # 4. Non-admin client cannot mutate /budget-config; admin/team user can
    cfg_list = client.get("/api/v1/budget-config", headers=headers)
    assert cfg_list.status_code == 200 and len(cfg_list.json()) >= 6
    forb = client.put(
        "/api/v1/budget-config/Core Default",
        headers=headers,
        json={"base_setup_cost_usd": 1500},
    )
    assert forb.status_code == 403

    from app.models.user import User

    u = db_session.query(User).filter(User.email == "budget_qa@example.com").first()
    u.role = "admin"
    db_session.commit()
    ok_put = client.put(
        "/api/v1/budget-config/Core Default",
        headers=headers,
        json={"base_setup_cost_usd": 1500},
    )
    assert ok_put.status_code == 200
    assert ok_put.json()["base_setup_cost_usd"] == 1500


def test_alembic_0009_migration_upgrades_cleanly(tmp_path: Path) -> None:
    db_file = tmp_path / "mig_0009.db"
    db_url = f"sqlite:///{db_file}"

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    command.upgrade(alembic_cfg, "0008_assistant_experts")
    command.upgrade(alembic_cfg, "head")

    engine = create_engine(db_url)
    with engine.connect() as conn:
        tbl = conn.execute(
            text("SELECT name FROM sqlite_master WHERE type='table' AND name='budget_estimation_profiles'")
        ).fetchone()
    engine.dispose()
    assert tbl is not None
