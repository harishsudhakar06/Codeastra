from __future__ import annotations

from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.services.nlp.yaml_profile_loader import load_all_yaml_profiles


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


def _create_project(client: TestClient, headers: dict[str, str], title: str, domain: str = "Auto-detect") -> dict:
    res = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": title,
            "client_name": "Stage 2 Client",
            "domain": domain,
            "summary": "Stage 2 project summary",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_yaml_domain_profiles_validate_cleanly() -> None:
    profiles = load_all_yaml_profiles()
    expected_keys = {"core", "healthcare", "logistics", "education", "manufacturing", "retail"}
    assert expected_keys.issubset(set(profiles.keys()))
    for key in expected_keys:
        profile = profiles[key]
        assert profile.name
        assert len(profile.decision_slots) >= 2
        for slot in profile.decision_slots:
            assert slot.slot_name
            assert slot.question_text


def test_findings_store_review_lifecycle_rejection_persistence_and_bulk_safety(
    client: TestClient,
) -> None:
    owner_headers = _register_and_auth(client, "stage2_owner@example.com", "Stage2 Owner")
    dev_headers = _register_and_auth(client, "stage2_dev@example.com", "Stage2 Dev")
    proj = _create_project(client, owner_headers, "UrbanMart Retail Storefront", domain="Retail and E-commerce")
    proj_id = proj["id"]

    # Invite developer to verify owner-only review RBAC on findings
    inv = client.post(
        f"/api/v1/projects/{proj_id}/invites",
        headers=owner_headers,
        json={"role": "developer"},
    ).json()
    assert client.post(f"/api/v1/invites/{inv['invite_token']}/accept", headers=dev_headers).status_code == 200

    # Request includes explicit feature, ambiguous/fast wording, duplicate hint, and missing details
    raw_text = (
        "1. Customers can browse product catalogue and place wholesale orders online.\n"
        "2. The portal should load fast and scale properly for users.\n"
        "3. Customers can browse product catalogue and place wholesale orders online.\n"
        "4. Store administrators must manage tiered bulk pricing and GST invoices.\n"
        "5. Payment processing is needed."
    )
    run_res = client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=owner_headers,
        json={"raw_text": raw_text},
    )
    assert run_res.status_code in (200, 201), run_res.text

    # Findings stored separately and exposed via dedicated endpoint & project detail
    findings_res = client.get(f"/api/v1/projects/{proj_id}/findings", headers=owner_headers)
    assert findings_res.status_code == 200, findings_res.text
    findings = findings_res.json()
    assert len(findings) >= 4

    classifications = {f["classification"] for f in findings}
    assert "confirmed" in classifications
    assert classifications & {"ambiguous", "missing", "inferred", "incomplete_spec", "duplicate"}

    for f in findings:
        assert f["confidence_band"] in {"High", "Medium", "Low"}
        assert f["reason"]
        assert f["severity"]

    # Developer cannot accept/reject findings
    first_confirmed = next(f for f in findings if f["classification"] == "confirmed")
    forbidden_res = client.patch(
        f"/api/v1/projects/{proj_id}/findings/{first_confirmed['id']}",
        headers=dev_headers,
        json={"review_status": "accepted", "expected_version": first_confirmed["version"]},
    )
    assert forbidden_res.status_code == 403

    # Optimistic locking 409 check on findings
    stale_res = client.patch(
        f"/api/v1/projects/{proj_id}/findings/{first_confirmed['id']}",
        headers=owner_headers,
        json={"review_status": "accepted", "expected_version": first_confirmed["version"] + 99},
    )
    assert stale_res.status_code == 409

    # Reject a non-confirmed or confirmed finding and verify it stays rejected on re-analysis!
    target_to_reject = next(
        (f for f in findings if f["classification"] in {"inferred", "ambiguous", "missing"}),
        first_confirmed,
    )
    rej_res = client.patch(
        f"/api/v1/projects/{proj_id}/findings/{target_to_reject['id']}",
        headers=owner_headers,
        json={"review_status": "rejected", "expected_version": target_to_reject["version"]},
    )
    assert rej_res.status_code == 200, rej_res.text
    assert rej_res.json()["review_status"] == "rejected"
    rejected_key = rej_res.json()["finding_key"]

    # Bulk accept ("Confirm all") MUST only accept confirmed non-rejected findings
    bulk_res = client.post(
        f"/api/v1/projects/{proj_id}/findings/bulk-accept",
        headers=owner_headers,
        json={},
    )
    assert bulk_res.status_code == 200, bulk_res.text
    bulk_body = bulk_res.json()
    assert bulk_body["accepted_count"] >= 1
    assert bulk_body["skipped_count"] >= 1

    refreshed = client.get(f"/api/v1/projects/{proj_id}/findings", headers=owner_headers).json()
    for f in refreshed:
        if f["finding_key"] == rejected_key:
            assert f["review_status"] == "rejected"
        if f["classification"] in {"conflicting", "duplicate", "inferred", "missing", "ambiguous", "incomplete_spec"}:
            assert f["review_status"] != "accepted", f"Unsafe bulk accept on {f['classification']}"

    # Re-analyze with an additional explicit sentence (replace_existing=False): rejected finding must STAY rejected
    re_res = client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=owner_headers,
        json={
            "raw_text": raw_text + "\n6. Warehouse staff can scan order barcodes during dispatch.",
            "replace_existing": False,
        },
    )
    assert re_res.status_code in (200, 201), re_res.text
    after_re = client.get(f"/api/v1/projects/{proj_id}/findings", headers=owner_headers).json()
    matched_rejected = [f for f in after_re if f["finding_key"] == rejected_key]
    assert matched_rejected and matched_rejected[0]["review_status"] == "rejected"


def test_decision_slots_never_reask_and_detect_slot_contradiction(
    client: TestClient,
) -> None:
    headers = _register_and_auth(client, "slot_owner@example.com", "Slot Owner")
    proj = _create_project(client, headers, "ShopFlow Payment & Orders", domain="Retail and E-commerce")
    proj_id = proj["id"]

    # Initial request mentions payment without specifying provider -> triggers payment_provider slot question
    res1 = client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={
            "raw_text": (
                "Customers browse our retail catalogue, add products to shopping cart, "
                "and complete online payment at checkout."
            )
        },
    )
    assert res1.status_code in (200, 201), res1.text

    detail1 = client.get(f"/api/v1/projects/{proj_id}", headers=headers).json()
    slot_questions = [q for q in detail1["clarifications"] if q.get("slot_name") == "payment_provider"]
    assert slot_questions, f"Expected payment_provider slot question, got {[q.get('slot_name') for q in detail1['clarifications']]}"
    pay_q = slot_questions[0]

    # Answer the slot question choosing Stripe online gateway
    ans_res = client.post(
        f"/api/v1/projects/{proj_id}/clarifications/{pay_q['id']}/answer",
        headers=headers,
        json={
            "selected_option": "Stripe",
            "answer_text": "Use Stripe online payment gateway for cards and UPI.",
        },
    )
    assert ans_res.status_code == 200, ans_res.text

    detail_after_ans = client.get(f"/api/v1/projects/{proj_id}", headers=headers).json()
    assert "payment_provider" in (detail_after_ans.get("slot_answers") or {})

    # Re-analyze with additional non-contradicting text -> payment_provider MUST NOT be asked again
    res2 = client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={
            "raw_text": (
                "Customers browse our retail catalogue, add products to shopping cart, "
                "and complete online payment at checkout. "
                "Customers receive email order confirmation with order ID."
            ),
            "replace_existing": False,
        },
    )
    assert res2.status_code in (200, 201), res2.text
    detail2 = client.get(f"/api/v1/projects/{proj_id}", headers=headers).json()
    pending_pay_q = [
        q
        for q in detail2["clarifications"]
        if q.get("slot_name") == "payment_provider" and q.get("status") == "pending"
    ]
    assert pending_pay_q == []

    # Now submit a contradicting statement ("no online payment / cash on delivery only")
    res3 = client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={
            "raw_text": (
                "Customers browse our retail catalogue and place orders. "
                "No online payment is supported; use cash on delivery only."
            ),
            "replace_existing": False,
        },
    )
    assert res3.status_code in (200, 201), res3.text
    detail3 = client.get(f"/api/v1/projects/{proj_id}", headers=headers).json()
    conflict_reqs = [r for r in detail3["requirements"] if r["status"] == "conflicting"]
    conflict_findings = [f for f in (detail3.get("findings") or []) if f["classification"] == "conflicting"]
    assert conflict_reqs or conflict_findings


def test_alembic_0006_migration_upgrades_from_0005_cleanly(tmp_path: Path) -> None:
    db_file = tmp_path / "mig_0006.db"
    db_url = f"sqlite:///{db_file}"

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    command.upgrade(alembic_cfg, "0005_stage1_roles_safety")

    engine = create_engine(db_url)
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO users (id, email, full_name, password_hash, role, organization, job_title, is_active, notification_preferences, created_at, updated_at) "
                "VALUES ('u1', 'mig2@example.com', 'Mig Two', 'hash', 'client', '', '', 1, '{}', '2026-01-01', '2026-01-01')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO projects (id, title, client_name, domain, summary, status, certainty_score, detected_context, owner_id, created_at, updated_at) "
                "VALUES ('p1', 'Stage2 Mig Test', 'Client', 'Retail', '', 'draft', 0, '{}', 'u1', '2026-01-01', '2026-01-01')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO clarification_questions (id, project_id, requirement_id, question_text, category, priority, reason, options, status, created_at) "
                "VALUES ('q1', 'p1', NULL, 'Existing Question', 'scope', 'high', 'test', '[]', 'pending', '2026-01-01')"
            )
        )

    command.upgrade(alembic_cfg, "head")

    with engine.connect() as conn:
        findings_exists = conn.execute(
            text("SELECT name FROM sqlite_master WHERE type='table' AND name='findings'")
        ).fetchone()
        proj_row = conn.execute(text("SELECT slot_answers FROM projects WHERE id='p1'")).fetchone()
        q_row = conn.execute(text("SELECT slot_name FROM clarification_questions WHERE id='q1'")).fetchone()

    engine.dispose()
    assert findings_exists is not None
    assert proj_row is not None
    assert q_row is not None


def test_aao_duplicate_guard_and_implicit_cash_only_slot_persistence(
    client: TestClient,
) -> None:
    headers = _register_and_auth(client, "imp13_owner@example.com", "Imp13 Owner")

    # 1. Actor-Action-Object guard: distinct actors & objects must NOT trigger duplicate flags
    hosp = _create_project(client, headers, "Clinic Workflow Portal", domain="Healthcare and Hospitals")
    r_hosp = client.post(
        f"/api/v1/projects/{hosp['id']}/requests",
        headers=headers,
        json={
            "raw_text": (
                "Doctors can manage patient prescriptions and update dosage schedules.\n"
                "Patients can view pharmacy bills and download lab reports in PDF."
            )
        },
    )
    assert r_hosp.status_code in (200, 201), r_hosp.text
    hosp_detail = client.get(f"/api/v1/projects/{hosp['id']}", headers=headers).json()
    explicit_reqs = [r for r in hosp_detail["requirements"] if r["source"] == "client_explicit"]
    assert len(explicit_reqs) >= 2
    for r in explicit_reqs:
        assert "[Possible duplicate" not in (r.get("rationale") or "")

    # 2. Implicit slot persistence: "cash only" in Request v1 fills payment_provider slot,
    #    then Request v2 mentioning Stripe raises slot_conflict automatically.
    shop = _create_project(client, headers, "CashOnly Grocery Store", domain="Retail and E-commerce")
    r1 = client.post(
        f"/api/v1/projects/{shop['id']}/requests",
        headers=headers,
        json={
            "raw_text": (
                "Customers browse our retail catalogue and place grocery orders for cash only on delivery."
            )
        },
    )
    assert r1.status_code in (200, 201), r1.text
    shop_d1 = client.get(f"/api/v1/projects/{shop['id']}", headers=headers).json()
    assert "payment_provider" in (shop_d1.get("slot_answers") or {})

    r2 = client.post(
        f"/api/v1/projects/{shop['id']}/requests",
        headers=headers,
        json={
            "raw_text": "Customers can also pay online with Stripe card checkout.",
            "replace_existing": False,
        },
    )
    assert r2.status_code in (200, 201), r2.text
    shop_d2 = client.get(f"/api/v1/projects/{shop['id']}", headers=headers).json()
    conflicts = [r for r in shop_d2["requirements"] if r["status"] == "conflicting"]
    assert conflicts, "Expected slot contradiction when Stripe follows an implicit 'cash only' request"
