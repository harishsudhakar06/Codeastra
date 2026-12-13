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


def _create_project(client: TestClient, headers: dict[str, str], title: str) -> dict:
    res = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": title,
            "client_name": "Stage 3 Client",
            "domain": "Retail and E-commerce",
            "summary": "Stage 3 dependency graph test",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_dependency_graph_cycle_rejection_impact_paths_and_no_shared_word_false_positives(
    client: TestClient,
) -> None:
    headers = _register_and_auth(client, "stage3_owner@example.com", "Stage3 Owner")
    outsider_headers = _register_and_auth(client, "stage3_outsider@example.com", "Outsider")
    proj = _create_project(client, headers, "Order & Inventory Graph Portal")
    proj_id = proj["id"]

    # Create three requirements:
    # r1: Online Payment Checkout
    # r2: Order Fulfillment & Shipment ("inventory export" shared word NOT linked)
    # r3: Inventory Export Reporting (shares "inventory" word with r4, unlinked!)
    # r4: Standalone Inventory Export Audit (unlinked to r1 or r3!)
    r1 = client.post(
        f"/api/v1/projects/{proj_id}/requirements",
        headers=headers,
        json={
            "title": "Online Payment Checkout",
            "description": "Customers pay via card or UPI before order fulfillment starts.",
            "category": "functional",
            "priority": "high",
            "status": "confirmed",
        },
    ).json()
    r2 = client.post(
        f"/api/v1/projects/{proj_id}/requirements",
        headers=headers,
        json={
            "title": "Order Fulfillment Status",
            "description": "Triggers inventory export and shipping updates after payment.",
            "category": "functional",
            "priority": "high",
            "status": "confirmed",
        },
    ).json()
    r3 = client.post(
        f"/api/v1/projects/{proj_id}/requirements",
        headers=headers,
        json={
            "title": "Customer Order Tracking",
            "description": "Displays live parcel milestones.",
            "category": "functional",
            "priority": "medium",
            "status": "confirmed",
        },
    ).json()
    r4_unlinked = client.post(
        f"/api/v1/projects/{proj_id}/requirements",
        headers=headers,
        json={
            "title": "Nightly Inventory Export Audit",
            "description": "Admin inventory export report with identical shared keywords.",
            "category": "functional",
            "priority": "low",
            "status": "confirmed",
        },
    ).json()
    deliv = client.post(
        f"/api/v1/projects/{proj_id}/deliverables",
        headers=headers,
        json={"title": "Payment & Fulfillment Module", "description": "Checkout + Dispatch", "phase": "Phase 1", "priority": "high"},
    ).json()

    # Link r2 depends_on r1 (owner creates -> status='confirmed', changing r1 impacts r2)
    l1 = client.post(
        f"/api/v1/projects/{proj_id}/dependencies",
        headers=headers,
        json={
            "source_type": "requirement",
            "source_id": r2["id"],
            "target_type": "requirement",
            "target_id": r1["id"],
            "link_type": "depends_on",
            "reason": "Fulfillment waits on payment confirmation.",
        },
    )
    assert l1.status_code == 201, l1.text

    # Link r2 implements r3 (status='confirmed' -> changing r2 impacts r3 -> transitive r1 -> r2 -> r3)
    l2 = client.post(
        f"/api/v1/projects/{proj_id}/dependencies",
        headers=headers,
        json={
            "source_type": "requirement",
            "source_id": r2["id"],
            "target_type": "requirement",
            "target_id": r3["id"],
            "link_type": "informs",
            "reason": "Tracking reflects fulfillment milestones.",
        },
    )
    assert l2.status_code == 201, l2.text

    # Link deliv depends_on r3 as proposed (invite developer creates proposed link)
    inv = client.post(
        f"/api/v1/projects/{proj_id}/invites",
        headers=headers,
        json={"role": "developer"},
    ).json()
    dev_headers = _register_and_auth(client, "stage3_dev@example.com", "Stage3 Dev")
    assert client.post(f"/api/v1/invites/{inv['invite_token']}/accept", headers=dev_headers).status_code == 200

    l3 = client.post(
        f"/api/v1/projects/{proj_id}/dependencies",
        headers=dev_headers,
        json={
            "source_type": "deliverable",
            "source_id": deliv["id"],
            "target_type": "requirement",
            "target_id": r3["id"],
            "link_type": "depends_on",
            "reason": "Deliverable implements tracking flow.",
        },
    )
    assert l3.status_code == 201, l3.text
    assert l3.json()["status"] == "proposed"

    # CYCLE DETECTION: r3 -> r1 (via informs) creates cycle r1 -> r2 -> r3 -> r1 -> MUST be rejected!
    cyc = client.post(
        f"/api/v1/projects/{proj_id}/dependencies",
        headers=headers,
        json={
            "source_type": "requirement",
            "source_id": r3["id"],
            "target_type": "requirement",
            "target_id": r1["id"],
            "link_type": "informs",
            "reason": "Attempted cycle back to r1",
        },
    )
    assert cyc.status_code in (400, 422), cyc.text
    assert "circular dependency" in cyc.text.lower()

    # Non-mutating Impact Preview before saving r1
    prev_res = client.get(
        f"/api/v1/projects/{proj_id}/dependencies/requirements/{r1['id']}/preview",
        headers=headers,
    )
    assert prev_res.status_code == 200, prev_res.text
    prev = prev_res.json()
    impacted_ids = {i["target_id"] for i in prev["impacts"]}
    assert r2["id"] in impacted_ids
    assert r3["id"] in impacted_ids
    assert deliv["id"] in impacted_ids
    assert r4_unlinked["id"] not in impacted_ids, "Shared words alone must NEVER trigger impact!"

    # Check severity distinction: confirmed paths -> review_needed, proposed hop -> possibly_affected
    by_id = {i["target_id"]: i for i in prev["impacts"]}
    assert by_id[r2["id"]]["severity_flag"] == "review_needed"
    assert by_id[deliv["id"]]["severity_flag"] == "possibly_affected"

    # Update r1 -> persists snapshot + creates ImpactFlags with path explanations
    upd = client.patch(
        f"/api/v1/projects/{proj_id}/requirements/{r1['id']}",
        headers=headers,
        json={"description": "Customers pay via Stripe, card, or UPI with instant receipt.", "expected_version": r1["version"]},
    )
    assert upd.status_code == 200, upd.text

    flags = client.get(f"/api/v1/projects/{proj_id}/dependencies/impact", headers=headers).json()
    open_target_ids = {f["target_id"] for f in flags if f["status"] == "open"}
    assert r2["id"] in open_target_ids
    assert r4_unlinked["id"] not in open_target_ids

    # Resolve flag works
    r2_flag = next(f for f in flags if f["target_id"] == r2["id"])
    assert r2_flag["path_explanation"]
    res_flag = client.patch(
        f"/api/v1/projects/{proj_id}/dependencies/impact/{r2_flag['id']}",
        headers=headers,
        json={"status": "resolved"},
    )
    assert res_flag.status_code == 200
    assert res_flag.json()["status"] == "resolved"

    # Delete r1 -> snapshot history preserves both update and delete records
    del_res = client.delete(f"/api/v1/projects/{proj_id}/requirements/{r1['id']}", headers=headers)
    assert del_res.status_code == 204
    versions = client.get(f"/api/v1/projects/{proj_id}/dependencies/versions", headers=headers).json()
    r1_actions = [v["action"] for v in versions if v["requirement_id"] == r1["id"]]
    assert "created" in r1_actions and "updated" in r1_actions and "deleted" in r1_actions

    # History isolation & role filtering (internal link/mode events hidden in customer view)
    assert client.get(f"/api/v1/projects/{proj_id}/history", headers=outsider_headers).status_code == 403
    client.patch(
        f"/api/v1/projects/{proj_id}/clarification-mode",
        headers=headers,
        json={"clarification_mode": "quick"},
    )
    assert client.get(f"/api/v1/projects/{proj_id}/history?view=developer", headers=headers).status_code == 403
    cust_hist = client.get(f"/api/v1/projects/{proj_id}/history?view=customer", headers=headers).json()
    dev_hist = client.get(f"/api/v1/projects/{proj_id}/history?view=developer", headers=dev_headers).json()
    cust_types = {h["action_type"] for h in cust_hist}
    dev_types = {h["action_type"] for h in dev_hist}
    assert "clarification_mode_changed" not in cust_types
    assert "dependency_link_added" not in cust_types
    assert "dependency_link_added" in dev_types


def test_alembic_0007_migration_upgrades_from_0006_cleanly(tmp_path: Path) -> None:
    db_file = tmp_path / "mig_0007.db"
    db_url = f"sqlite:///{db_file}"

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    command.upgrade(alembic_cfg, "0006_stage2_findings_slots")
    command.upgrade(alembic_cfg, "head")

    engine = create_engine(db_url)
    with engine.connect() as conn:
        tables = {
            row[0]
            for row in conn.execute(text("SELECT name FROM sqlite_master WHERE type='table'")).fetchall()
        }
    engine.dispose()
    assert {"requirement_links", "requirement_versions", "impact_flags"}.issubset(tables)


def test_decision_update_propagates_impact_to_linked_requirement_and_deliverable(
    client: TestClient,
) -> None:
    headers = _register_and_auth(client, "decision_impact@example.com", "Decision Owner")
    proj = _create_project(client, headers, "Decision Propagation Store")
    proj_id = proj["id"]

    res = client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={
            "raw_text": (
                "Customers browse catalogue, add products to cart, and complete payment processing at checkout."
            )
        },
    )
    assert res.status_code in (200, 201), res.text
    detail = client.get(f"/api/v1/projects/{proj_id}", headers=headers).json()
    pay_q = next(q for q in detail["clarifications"] if q.get("slot_name") == "payment_provider")

    # Initial answer links & generates a deliverable for the clarified payment requirement
    a1 = client.post(
        f"/api/v1/projects/{proj_id}/clarifications/{pay_q['id']}/answer",
        headers=headers,
        json={"selected_option": "Stripe", "answer_text": "Use Stripe checkout."},
    )
    assert a1.status_code == 200, a1.text

    # Re-answering / changing the decision flags downstream requirement & deliverable for review
    a2 = client.post(
        f"/api/v1/projects/{proj_id}/clarifications/{pay_q['id']}/answer",
        headers=headers,
        json={"selected_option": "Cash on Delivery", "answer_text": "Switch to Cash on Delivery only."},
    )
    assert a2.status_code == 200, a2.text

    flags = client.get(f"/api/v1/projects/{proj_id}/dependencies/impact", headers=headers).json()
    target_types = {f["target_type"] for f in flags if f["status"] == "open"}
    assert "deliverable" in target_types, f"Expected deliverable impact flag, got {flags}"
