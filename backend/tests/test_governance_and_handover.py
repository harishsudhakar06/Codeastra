from __future__ import annotations

from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect

from app.models.user import User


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


def test_scope_freeze_change_requests_traceability_register_and_handover(
    client: TestClient, db_session
) -> None:
    owner_headers = _register_and_auth(client, "gov_owner@example.com", "Hospital Owner")
    proj = client.post(
        "/api/v1/projects",
        headers=owner_headers,
        json={"title": "City Care Hospital", "domain": "Healthcare and Hospitals"},
    ).json()
    pid = proj["id"]

    req_text = (
        "1. Patient registration captures patient demographics.\n"
        "2. Appointment booking prevents double-booking doctor schedules.\n"
        "3. The system should be secure.\n"
    )
    r_sub = client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=owner_headers,
        json={"raw_text": req_text, "budget_range": "$25,000 USD", "target_timeline": "8 weeks"},
    )
    assert r_sub.status_code in (200, 201), r_sub.text

    detail = client.get(f"/api/v1/projects/{pid}", headers=owner_headers).json()
    # Verify vague security requirement received proposed measurable criteria (never auto-confirmed)
    matrix = detail["traceability_matrix"]
    sec_row = next((m for m in matrix if "secure" in m["requirement_title"].lower() or "security" in m["requirement_title"].lower()), None)
    assert sec_row is not None
    assert sec_row["is_vague_spec"] is True
    assert sec_row["criteria_status"] != "confirmed"
    assert len(sec_row["proposed_criteria"]) >= 2

    # Project Health must NOT report Healthy when open questions / unconfirmed deliverables exist
    assert detail["project_health_status"] != "Healthy"

    # Owner approves Project Brief -> Scope Freeze activates
    app_res = client.post(
        f"/api/v1/projects/{pid}/brief/approve",
        headers=owner_headers,
        json={"acknowledged_unresolved": True, "approval_notes": "Baseline approved for build"},
    )
    assert app_res.status_code == 200, app_res.text

    frozen = client.get(f"/api/v1/projects/{pid}", headers=owner_headers).json()
    assert frozen["is_scope_frozen"] is True
    baseline_ver = frozen["approved_scope_version"]
    assert baseline_ver is not None

    # Invite developer to verify developer cannot approve change requests (403)
    dev_headers = _register_and_auth(client, "gov_dev@example.com", "Gov Developer")
    dev_u = db_session.query(User).filter(User.email == "gov_dev@example.com").first()
    assert dev_u is not None
    dev_u.role = "team"
    db_session.commit()
    inv_tok = client.post(
        f"/api/v1/projects/{pid}/invites",
        headers=owner_headers,
        json={"role": "developer"},
    ).json()["invite_token"]
    client.post(f"/api/v1/invites/{inv_tok}/accept", headers=dev_headers)

    # Submit Change Request 1 (Reject case)
    cr1 = client.post(
        f"/api/v1/projects/{pid}/change-requests",
        headers=owner_headers,
        json={
            "change_type": "add",
            "title": "AI Radiology Imaging Analytics",
            "description": "Add automated diagnostic scan scoring with GPU telemetry.",
            "justification": "Optional later enhancement",
        },
    )
    assert cr1.status_code == 201, cr1.text
    cr1_data = cr1.json()
    assert cr1_data["status"] == "pending"
    assert cr1_data["effort_impact_summary"]
    assert cr1_data["budget_impact_summary"]

    # Pending change request puts project health At Risk
    with_pending = client.get(f"/api/v1/projects/{pid}", headers=owner_headers).json()
    assert with_pending["project_health_status"] == "At Risk"

    # Developer cannot decide CR (403)
    assert (
        client.post(
            f"/api/v1/projects/{pid}/change-requests/{cr1_data['id']}/decide",
            headers=dev_headers,
            json={"decision": "approve"},
        ).status_code
        == 403
    )

    # Owner rejects CR1 -> Baseline stays intact
    rej_res = client.post(
        f"/api/v1/projects/{pid}/change-requests/{cr1_data['id']}/decide",
        headers=owner_headers,
        json={"decision": "reject", "decision_notes": "Deferred to Phase 2"},
    )
    assert rej_res.status_code == 200
    assert rej_res.json()["status"] == "rejected"

    after_reject = client.get(f"/api/v1/projects/{pid}", headers=owner_headers).json()
    assert after_reject["approved_scope_version"] == baseline_ver

    # Submit & Approve Change Request 2 -> creates new approved scope version + traced deliverable + decision register entry
    cr2 = client.post(
        f"/api/v1/projects/{pid}/change-requests",
        headers=owner_headers,
        json={
            "change_type": "add",
            "title": "Digital Prescription SMS Alert",
            "description": "Notify patients when doctor signs digital prescription.",
            "justification": "Requested by clinical lead",
        },
    ).json()
    ok_cr2 = client.post(
        f"/api/v1/projects/{pid}/change-requests/{cr2['id']}/decide",
        headers=owner_headers,
        json={"decision": "approve", "decision_notes": "Approved for v2 baseline"},
    )
    assert ok_cr2.status_code == 200, ok_cr2.text
    assert ok_cr2.json()["status"] == "approved"

    after_approve = client.get(f"/api/v1/projects/{pid}", headers=owner_headers).json()
    assert after_approve["approved_scope_version"] > baseline_ver
    assert any("Digital Prescription SMS Alert" in r["title"] for r in after_approve["requirements"])
    assert any("Digital Prescription SMS Alert" in d["title"] for d in after_approve["deliverables"])

    # Verify Decision & Assumption Register captures rejected CR1, approved CR2, and open items
    reg = after_approve["decision_register"]
    assert reg["rejected_count"] >= 1
    assert reg["confirmed_count"] >= 1

    # Verify Handover Package endpoint & role visibility (Customer vs Developer)
    cust_pkg = client.get(f"/api/v1/projects/{pid}/handover-package", headers=owner_headers).json()
    dev_pkg = client.get(f"/api/v1/projects/{pid}/handover-package", headers=dev_headers).json()
    assert cust_pkg["is_scope_frozen"] is True
    assert "architecture_options" not in cust_pkg["technical_recommendations"]
    assert len(dev_pkg["technical_recommendations"]["architecture_options"]) >= 1
    assert len(cust_pkg["change_requests"]) == 2
    assert len(cust_pkg["traceability_matrix"]) >= 3


def test_handover_and_project_delivery_closure_lifecycle(client: TestClient, db_session) -> None:
    owner_headers = _register_and_auth(client, "closure_owner@example.com", "Clinic Owner")
    dev_headers = _register_and_auth(client, "closure_dev@example.com", "Lead Developer")
    dev_u = db_session.query(User).filter(User.email == "closure_dev@example.com").first()
    assert dev_u is not None
    dev_u.role = "developer"
    db_session.commit()

    proj = client.post(
        "/api/v1/projects",
        headers=owner_headers,
        json={"title": "Smart Dental Scheduler", "domain": "Healthcare and Hospitals"},
    ).json()
    pid = proj["id"]

    # Handover fails cleanly before brief approval
    pre_handover = client.post(f"/api/v1/projects/{pid}/handover", headers=owner_headers)
    assert pre_handover.status_code == 400

    req_res = client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=owner_headers,
        json={
            "raw_text": "1. Patients book dental appointments online.\n2. Dentists view daily schedule.",
            "budget_range": "$15,000 USD",
            "target_timeline": "6 weeks",
        },
    )
    assert req_res.status_code in (200, 201), req_res.text

    # Invite developer
    inv_tok = client.post(
        f"/api/v1/projects/{pid}/invites",
        headers=owner_headers,
        json={"role": "developer"},
    ).json()["invite_token"]
    client.post(f"/api/v1/invites/{inv_tok}/accept", headers=dev_headers)

    # Ordinary customer cannot call /delivery-status or /technical-workspace (403)
    cust_status_try = client.post(
        f"/api/v1/projects/{pid}/delivery-status",
        headers=owner_headers,
        json={"status": "in_progress", "notes": "Unauthorized attempt"},
    )
    assert cust_status_try.status_code == 403
    assert client.get(f"/api/v1/projects/{pid}/technical-workspace", headers=owner_headers).status_code == 403

    # Approve Stage 5 brief and formally hand over to development
    assert (
        client.post(
            f"/api/v1/projects/{pid}/brief/approve",
            headers=owner_headers,
            json={"acknowledged_unresolved": True, "approval_notes": "Approved for dev handover"},
        ).status_code
        == 200
    )
    handover_res = client.post(f"/api/v1/projects/{pid}/handover", headers=owner_headers)
    assert handover_res.status_code == 200, handover_res.text
    assert handover_res.json()["delivery_status"] == "in_progress"
    assert handover_res.json()["handed_over_at"] is not None

    # Developer cannot mark Completed while active deliverables remain incomplete
    premature_complete = client.post(
        f"/api/v1/projects/{pid}/delivery-status",
        headers=dev_headers,
        json={"status": "completed", "notes": "Trying early close"},
    )
    assert premature_complete.status_code == 400
    assert "deliverable" in premature_complete.json()["detail"].lower()

    # Complete active deliverables as developer
    detail = client.get(f"/api/v1/projects/{pid}", headers=dev_headers).json()
    for d in detail["deliverables"]:
        upd = client.patch(
            f"/api/v1/projects/{pid}/deliverables/{d['id']}",
            headers=dev_headers,
            json={"is_completed": True},
        )
        assert upd.status_code == 200, upd.text

    # Submit for Final Review -> Ready for Review
    review_res = client.post(
        f"/api/v1/projects/{pid}/delivery-status",
        headers=dev_headers,
        json={"status": "ready_for_review", "notes": "All deliverables verified in staging."},
    )
    assert review_res.status_code == 200, review_res.text
    assert review_res.json()["delivery_status"] == "ready_for_review"
    assert review_res.json()["closure_submitted_at"] is not None

    # Complete & Close Project
    close_res = client.post(
        f"/api/v1/projects/{pid}/delivery-status",
        headers=dev_headers,
        json={"status": "completed", "notes": "Released to production and closed."},
    )
    assert close_res.status_code == 200, close_res.text
    closed = close_res.json()
    assert closed["delivery_status"] == "completed"
    assert closed["closure_completed_at"] is not None
    assert closed["closure_completed_by_name"] == "Lead Developer"
    assert "Released to production" in closed["closure_notes"]

    # History preserves handover, review, and completion events
    hist = client.get(f"/api/v1/projects/{pid}/history?view=developer", headers=dev_headers).json()
    action_types = {h["action_type"] for h in hist}
    assert "project_handed_over" in action_types
    assert "project_submitted_for_review" in action_types
    assert "project_completed" in action_types


def test_alembic_0011_change_requests_migration(tmp_path) -> None:
    db_file = tmp_path / "alembic_0011_test.db"
    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file}")

    command.upgrade(cfg, "head")
    engine = create_engine(f"sqlite:///{db_file}")
    try:
        tables = set(inspect(engine).get_table_names())
        assert "change_requests" in tables
        cols = {c["name"] for c in inspect(engine).get_columns("change_requests")}
        assert "baseline_version" in cols
        assert "affected_requirement_codes" in cols
        assert "status" in cols
        proj_cols = {c["name"] for c in inspect(engine).get_columns("projects")}
        assert "delivery_status" in proj_cols
        assert "handed_over_at" in proj_cols
        assert "closure_completed_at" in proj_cols
    finally:
        engine.dispose()
