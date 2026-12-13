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


def test_stage5_approval_lifecycle_and_invalidation_on_change(
    client: TestClient, db_session
) -> None:
    owner_headers = _register_and_auth(client, "stage5_owner@example.com", "Hospital Owner")
    proj = client.post(
        "/api/v1/projects",
        headers=owner_headers,
        json={"title": "City General Hospital Portal", "domain": "Healthcare and Hospitals"},
    ).json()
    pid = proj["id"]

    # Rich healthcare request covering all clinical workflow pairs
    req_text = (
        "1. Patient registration captures demographics and creates an electronic medical record.\n"
        "2. Patients can schedule appointments based on real-time doctor availability.\n"
        "3. Doctors issue digital prescriptions during consultation stored in patient records.\n"
        "4. Physicians order laboratory tests and publish diagnostic lab reports.\n"
        "5. Hospital billing processes payments and refunds with insurance claims.\n"
        "6. Electronic medical records enforce HIPAA privacy, consent, and role-based access control.\n"
    )
    a1 = client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=owner_headers,
        json={"raw_text": req_text, "budget_range": "₹2,00,000", "target_timeline": "3 weeks"},
    )
    assert a1.status_code in (200, 201), a1.text

    detail = client.get(f"/api/v1/projects/{pid}", headers=owner_headers).json()
    # Verify unrealistic budget assessment carries through to Stage 5
    assert detail["budget_assessment"]["feasibility_status"] in {"Underestimated", "Unrealistic"}

    # Verify expanded Healthcare dependency links were detected
    rels = detail.get("links") or []
    assert len(reqs := detail["requirements"]) >= 4
    assert len(rels) >= 1

    # Scenario 2 & 3: With open questions/unresolved items, approving WITHOUT acknowledgement must fail (400)
    bad_approve = client.post(
        f"/api/v1/projects/{pid}/brief/approve",
        headers=owner_headers,
        json={"acknowledged_unresolved": False, "approval_notes": "Skipping ack"},
    )
    assert bad_approve.status_code == 400

    # Defer pending clarification questions to test Scenario 2 (deferred questions)
    for q in detail["clarifications"]:
        if q["status"] == "pending":
            client.post(
                f"/api/v1/projects/{pid}/clarifications/{q['id']}/defer",
                headers=owner_headers,
            )

    # Developer invited to project CANNOT approve scope (Scenario 9)
    dev_headers = _register_and_auth(client, "stage5_dev@example.com", "Clinic Dev")
    dev_user = db_session.query(User).filter(User.email == "stage5_dev@example.com").first()
    assert dev_user is not None
    dev_user.role = "team"
    db_session.commit()

    invite_res = client.post(
        f"/api/v1/projects/{pid}/invites",
        headers=owner_headers,
        json={"role": "developer"},
    )
    assert invite_res.status_code == 201, invite_res.text
    token = invite_res.json()["invite_token"]
    accept_res = client.post(
        f"/api/v1/invites/{token}/accept",
        headers=dev_headers,
    )
    assert accept_res.status_code == 200, accept_res.text

    dev_approve = client.post(
        f"/api/v1/projects/{pid}/brief/approve",
        headers=dev_headers,
        json={"acknowledged_unresolved": True, "approval_notes": "Dev trying to approve"},
    )
    assert dev_approve.status_code == 403

    # Scenario 6 & 10: Owner explicitly approves scope with ack -> persists across refresh
    ok_approve = client.post(
        f"/api/v1/projects/{pid}/brief/approve",
        headers=owner_headers,
        json={"acknowledged_unresolved": True, "approval_notes": "Approved for Phase 1 kickoff"},
    )
    assert ok_approve.status_code == 200, ok_approve.text
    approved_brief = ok_approve.json()
    assert approved_brief["approved_at"] is not None
    assert approved_brief["approved_by_name"] == "Hospital Owner"
    assert approved_brief["approved_scope_snapshot"]["approval_notes"] == "Approved for Phase 1 kickoff"

    reloaded = client.get(f"/api/v1/projects/{pid}", headers=owner_headers).json()
    assert reloaded["brief"]["approved_at"] is not None
    assert reloaded["brief"]["approved_by_name"] == "Hospital Owner"

    # Scenario 8: PDF export works and returns valid PDF header
    pdf_res = client.get(f"/api/v1/projects/{pid}/brief/pdf", headers=owner_headers)
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF-")

    # Scenario 7: Editing a requirement after approval resets approved_at while preserving revisions
    target_req = reqs[0]
    edit_res = client.patch(
        f"/api/v1/projects/{pid}/requirements/{target_req['id']}",
        headers=owner_headers,
        json={"title": f"{target_req['title']} (Updated Post-Approval)"},
    )
    assert edit_res.status_code == 200, edit_res.text

    after_edit = client.get(f"/api/v1/projects/{pid}", headers=owner_headers).json()
    assert after_edit["brief"]["approved_at"] is None
    assert len(after_edit["brief"]["revisions"]) >= 2


def test_stage5_all_answered_no_ack_required_and_conflict_check(client: TestClient) -> None:
    headers = _register_and_auth(client, "stage5_clean@example.com", "Clean Owner")
    proj = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "Simple Booking Page", "domain": "Retail and E-commerce"},
    ).json()
    pid = proj["id"]

    # Contradictory online payment vs cash only
    req_text = (
        "Customers can browse products and pay online via card checkout. "
        "Cash only payment at counter, no online payments allowed."
    )
    client.post(f"/api/v1/projects/{pid}/requests", headers=headers, json={"raw_text": req_text})
    detail = client.get(f"/api/v1/projects/{pid}", headers=headers).json()

    # Answer every question cleanly
    for q in detail["clarifications"]:
        client.post(
            f"/api/v1/projects/{pid}/clarifications/{q['id']}/answer",
            headers=headers,
            json={"answer_text": "Confirmed via stakeholder alignment"},
        )

    # Refresh: if conflict/missing requirements still exist, require acknowledgement; otherwise clean approve
    refreshed = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
    has_open_reqs = any(
        r["status"] in {"conflicting", "missing", "ambiguous", "unresolved"}
        for r in refreshed["requirements"]
    )
    res_no_ack = client.post(
        f"/api/v1/projects/{pid}/brief/approve",
        headers=headers,
        json={"acknowledged_unresolved": False},
    )
    if has_open_reqs:
        assert res_no_ack.status_code == 400
        res_ack = client.post(
            f"/api/v1/projects/{pid}/brief/approve",
            headers=headers,
            json={"acknowledged_unresolved": True},
        )
        assert res_ack.status_code == 200
    else:
        assert res_no_ack.status_code == 200


def test_alembic_0010_brief_approval_migration(tmp_path) -> None:
    db_file = tmp_path / "alembic_0010_test.db"
    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file}")

    command.upgrade(cfg, "head")
    engine = create_engine(f"sqlite:///{db_file}")
    try:
        cols = {c["name"] for c in inspect(engine).get_columns("project_briefs")}
        assert "approved_at" in cols
        assert "approved_by_name" in cols
        assert "approved_project_version" in cols
        assert "approved_scope_snapshot" in cols
    finally:
        engine.dispose()
