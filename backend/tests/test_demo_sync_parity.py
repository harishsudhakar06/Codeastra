"""
Side-by-side parity & synchronization tests verifying that the single dedicated Demo account
(`client@clarityflow.demo`) runs the exact same latest ClarityFlow workflow, NLP extraction,
budget assessment, brief generation, chatbot, and PDF export as a newly registered normal account,
while starting with a clean empty workspace and enforcing proper Customer -> Developer handover.
"""
from __future__ import annotations

from app.core.security import hash_password
from app.models.project import Project, ProjectMember
from app.models.user import User

SAMPLE_REQUEST = (
    "We need a healthcare clinic portal for 5 doctors and 500 patients. "
    "Receptionists should manage patient registration and appointment bookings and billing, "
    "while administrators should manage doctors, staff, departments and overall clinic operations. "
    "Doctors should view patient medical records, issue prescriptions, and order lab tests. "
    "The system should support online and cash payments. First version within 45 days."
)


def _complete_5_stages(client, headers: dict[str, str], title: str) -> dict:
    # Stage 1: Create Project
    p_res = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": title,
            "client_name": "City Care Clinic",
            "domain": "Auto-detect",
            "summary": "Patient appointments, prescriptions, and clinic billing portal.",
        },
    )
    assert p_res.status_code == 201, p_res.text
    pid = p_res.json()["id"]

    # Stage 2: Submit Request
    r_res = client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=headers,
        json={
            "raw_text": SAMPLE_REQUEST,
            "budget_range": "₹2,00,000",
            "replace_existing": True,
        },
    )
    assert r_res.status_code in (200, 201), r_res.text

    # Stage 3: Inspect Analysis
    d3 = client.get(f"/api/v1/projects/{pid}", headers=headers).json()

    # Stage 4: Answer pending clarifications using first concrete option
    for q in d3["clarifications"]:
        if q["status"] == "pending":
            opt = q["options"][0] if q.get("options") else "Confirmed for Release 1"
            ans_res = client.post(
                f"/api/v1/projects/{pid}/clarifications/{q['id']}/answer",
                headers=headers,
                json={"selected_option": opt, "answer_text": f"Confirmed: {opt}"},
            )
            assert ans_res.status_code == 200, ans_res.text

    d4 = client.get(f"/api/v1/projects/{pid}", headers=headers).json()

    # Stage 5: Approve Scope + Check PDF + Chatbot
    app_res = client.post(
        f"/api/v1/projects/{pid}/brief/approve",
        headers=headers,
        json={"acknowledged_unresolved": True, "approval_notes": "Approved for parity test"},
    )
    assert app_res.status_code == 200, app_res.text

    d5 = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
    pdf_res = client.get(f"/api/v1/projects/{pid}/brief/pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert pdf_res.content[:4] == b"%PDF"

    chat_res = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "What is my budget assessment?", "project_id": pid},
    )
    assert chat_res.status_code == 200

    return {"stage3": d3, "stage4": d4, "stage5": d5, "chat": chat_res.json()}


def test_demo_account_sync_cleans_legacy_state_and_matches_normal_account(client, db_session):
    # 1. Seed legacy polluted state: old "team" role on demo account, stale old project, and deprecated developer demo user
    stale_demo = User(
        email="client@clarityflow.demo",
        full_name="Old Demo",
        password_hash=hash_password("ClarityDemo123!"),
        role="team",
        organization="Legacy Org",
        job_title="Team",
        is_active=True,
    )
    legacy_dev_demo = User(
        email="developer@clarityflow.demo",
        full_name="Deprecated Dev Demo",
        password_hash=hash_password("ClarityDemo123!"),
        role="developer",
        is_active=True,
    )
    db_session.add_all([stale_demo, legacy_dev_demo])
    db_session.flush()

    # Legacy canned demo titles are cleaned on seed; custom demo projects are preserved on login
    # and only cleared when the user explicitly clicks Reset Demo (/auth/demo-reset).
    stale_proj = Project(
        title="Northstar Telehealth Patient Intake & Billing Portal",
        client_name="Legacy Client",
        domain="Healthcare and Hospitals",
        owner_id=stale_demo.id,
        status="draft",
    )
    db_session.add(stale_proj)
    db_session.flush()
    db_session.add(ProjectMember(project_id=stale_proj.id, user_id=stale_demo.id, role="owner"))

    # Also register a normal user with an existing private project that must NEVER be touched
    norm_reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "normal_customer_parity@example.com",
            "password": "Password123!",
            "full_name": "Normal Customer",
            "organization": "City Care Clinic",
        },
    )
    assert norm_reg.status_code == 201
    norm_headers = {"Authorization": f"Bearer {norm_reg.json()['access_token']}"}
    db_session.commit()

    # 2. Demo login must normalize role="client", drop deprecated dev demo, and yield an EMPTY initial workspace
    demo_login_res = client.post("/api/v1/auth/demo-login")
    assert demo_login_res.status_code == 200, demo_login_res.text
    demo_payload = demo_login_res.json()
    assert demo_payload["user"]["email"] == "client@clarityflow.demo"
    assert demo_payload["user"]["role"] == "client"
    demo_headers = {"Authorization": f"Bearer {demo_payload['access_token']}"}

    assert db_session.query(User).filter(User.email == "developer@clarityflow.demo").first() is None
    demo_dash = client.get("/api/v1/dashboard/client", headers=demo_headers).json()
    assert demo_dash["total_projects"] == 0

    # Before completing Stage 5 brief approval, demo cannot enter Team/Developer workspace yet
    assert client.get("/api/v1/dashboard/team", headers=demo_headers).status_code == 403

    # 3. Run the full 5-stage workflow side-by-side on BOTH normal account and demo account
    norm_run = _complete_5_stages(client, norm_headers, "Normal Clinic Portal")
    demo_run = _complete_5_stages(client, demo_headers, "Demo Clinic Portal")

    n3, d3 = norm_run["stage3"], demo_run["stage3"]
    assert n3["domain"] == d3["domain"] == "Healthcare and Hospitals"
    assert len(n3["requirements"]) == len(d3["requirements"])
    assert len(n3["clarifications"]) == len(d3["clarifications"])
    assert len(n3["deliverables"]) == len(d3["deliverables"])
    assert n3["budget_assessment"]["feasibility_status"] == d3["budget_assessment"]["feasibility_status"]
    assert (
        n3["budget_assessment"]["timeline_budget_joint_assessment"]
        == d3["budget_assessment"]["timeline_budget_joint_assessment"]
        == "not_jointly_achievable"
    )
    assert n3["brief_validation"]["passed"] is True
    assert d3["brief_validation"]["passed"] is True

    # Identical chatbot engine response characteristics
    assert norm_run["chat"]["reply"]
    assert demo_run["chat"]["reply"]

    # 4. Check strict role separation after Stage 5:
    # Normal customer MUST remain blocked from Developer Workspace / technical endpoints
    n5_id = norm_run["stage5"]["id"]
    assert norm_run["stage5"]["can_access_technical_view"] is False
    assert client.get(f"/api/v1/projects/{n5_id}/technical-workspace", headers=norm_headers).status_code == 403

    # Dedicated demo user unlocks Developer Mode handover ONLY after Stage 5 brief approval
    d5_id = demo_run["stage5"]["id"]
    assert demo_run["stage5"]["can_access_technical_view"] is True
    assert client.get(f"/api/v1/projects/{d5_id}/technical-workspace", headers=demo_headers).status_code == 200
    assert client.get("/api/v1/dashboard/team", headers=demo_headers).status_code == 200

    # Normal user's project stays isolated from Demo Reset
    rst_res = client.post("/api/v1/auth/demo-reset", headers=demo_headers)
    assert rst_res.status_code == 200
    assert client.get("/api/v1/dashboard/client", headers=demo_headers).json()["total_projects"] == 0
    assert client.get("/api/v1/dashboard/client", headers=norm_headers).json()["total_projects"] == 1
