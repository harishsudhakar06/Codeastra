"""
Regression tests for Healthcare vs Education isolation, grammatical sentence splitting,
clarification specificity validation, 45-day timeline conflict detection, clean deliverable
generation, and consecutive cross-domain runs.
"""
from __future__ import annotations


HEALTHCARE_PROMPT = (
    "We need a healthcare and clinic management system for 5 doctors and approximately 500 patients. "
    "Receptionists should manage patient registration and appointment bookings and billing, "
    "while administrators should manage doctors, staff, departments and overall clinic operations. "
    "Doctors should view patient medical records, issue prescriptions, and order lab tests. "
    "The system should support online and cash payments. "
    "First version within 45 days, limited initial budget, and plan for multiple clinic branches later."
)


def _register_and_auth(client, email: str, full_name: str) -> dict[str, str]:
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "Password123!",
            "full_name": full_name,
            "organization": "Golden Dawn Clinic",
        },
    )
    assert reg.status_code in (200, 201), reg.text
    token = reg.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_healthcare_clinic_extraction_isolation_timeline_deliverables_and_pdf(client):
    headers = _register_and_auth(client, "clinic_owner@example.com", "Dr. Karthik")

    # 1. Create exact healthcare project (must NEVER mutate title/client or inject Education)
    p_res = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": "Clinic Management Portal",
            "client_name": "Sunrise Care Clinic",
            "domain": "Auto-detect",
            "summary": "Manage patient registration, appointments, prescriptions, and clinic operations.",
        },
    )
    assert p_res.status_code == 201, p_res.text
    pid = p_res.json()["id"]

    # 2. Submit realistic healthcare request WITHOUT manually filling separate timeline/budget boxes
    an_res = client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=headers,
        json={"raw_text": HEALTHCARE_PROMPT, "replace_existing": True},
    )
    assert an_res.status_code in (200, 201), an_res.text

    detail = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
    assert detail["title"] == "Clinic Management Portal"
    assert detail["client_name"] == "Sunrise Care Clinic"
    assert "Health" in detail["domain"]

    ctx = detail.get("detected_context") or {}
    # ZERO Education/Bookstore/Robotics contamination
    sec_blob = " ".join(ctx.get("secondary_domains") or []).lower()
    assert "education" not in sec_blob
    assert "college" not in sec_blob
    assert "bookstore" not in sec_blob
    assert "robot" not in sec_blob

    roles_blob = " ".join(
        (ctx.get("explicit_personas") or []) + (ctx.get("suggested_stakeholders") or [])
    ).lower()
    assert "faculty" not in roles_blob
    assert "moderator" not in roles_blob
    assert "campus" not in roles_blob
    assert "receptionists" in roles_blob

    comp_blob = " ".join(
        (ctx.get("compliance_signals") or [])
        + (ctx.get("inferred_compliance_considerations") or [])
        + (ctx.get("recommended_frameworks") or [])
    ).lower()
    assert "ferpa" not in comp_blob

    # Timeline "45 days" must be preserved, NEVER turned into "flexible milestone"
    assert "45" in (ctx.get("target_timeline") or "").lower()
    assert "flexible milestone" not in (ctx.get("target_timeline") or "").lower()

    # Check grammatical requirements (no broken splits)
    req_blob = " ".join(f"{r['title']} {r['description']}" for r in detail["requirements"]).lower()
    assert "should while " not in req_blob
    assert "should cash " not in req_blob
    assert "should staff." not in req_blob
    assert "should online." not in req_blob
    assert "learning materials" not in req_blob
    assert "grading workflow" not in req_blob
    assert "online and cash payments" in req_blob

    # Receptionists and Administrators must have distinct non-garbled requirements
    recep_reqs = [
        r for r in detail["requirements"]
        if "receptionist" in (r.get("stakeholder_role") or "").lower()
        or "receptionist" in (r.get("description") or "").lower()
    ]
    admin_reqs = [
        r for r in detail["requirements"]
        if (r.get("stakeholder_role") or "").lower() == "administrators"
        or "administrators should manage doctors" in (r.get("description") or "").lower()
    ]
    assert recep_reqs, "Expected Receptionist requirement"
    assert admin_reqs, "Expected separate Administrator requirement"

    # Clarifications: genuine healthcare slots, NO education grading/curriculum questions
    q_texts = " | ".join(q["question_text"] for q in detail["clarifications"]).lower()
    assert "learning materials" not in q_texts
    assert "student" not in q_texts
    assert "grading" not in q_texts
    assert any(k in q_texts for k in ("patient", "appointment", "medical", "privacy", "compliance"))

    # Vague placeholder answers like "Define for MVP" must NOT falsely mark a requirement confirmed
    comp_q = next(
        (q for q in detail["clarifications"] if "privacy" in q["question_text"].lower() or "compliance" in q["question_text"].lower()),
        detail["clarifications"][0],
    )
    vague_res = client.post(
        f"/api/v1/projects/{pid}/clarifications/{comp_q['id']}/answer",
        headers=headers,
        json={"selected_option": "Define for MVP", "answer_text": ""},
    )
    assert vague_res.status_code == 200, vague_res.text
    assert vague_res.json()["status"] == "unresolved"
    assert vague_res.json()["answered_at"] is None

    # Budget & 45-day timeline conflict detection
    ba = detail["budget_assessment"]
    assert ba["feasibility_status"] == "Insufficient Information"
    assert ba["timeline_budget_joint_assessment"] == "not_jointly_achievable"
    assert "45 days" in ba["timeline_budget_explanation"].lower()

    # Deliverables: cohesive grouped modules, ZERO malformed fragment deliverables
    delivs = detail["deliverables"]
    assert 2 <= len(delivs) <= 15, f"Unexpected deliverable count: {len(delivs)}"
    deliv_blob = " | ".join(d["title"] for d in delivs).lower()
    assert "while administrators" not in deliv_blob
    assert "support online" not in deliv_blob
    assert "some decisions are not yet" not in deliv_blob
    assert "learning materials" not in deliv_blob

    # Brief validation gate must pass with zero warnings
    bv = detail["brief_validation"]
    assert bv["passed"] is True, f"Brief validation warnings: {bv['warnings']}"
    assert bv["checks"]["domain_consistency"] is True
    assert bv["checks"]["requirement_grammar_clean"] is True
    assert bv["checks"]["deliverable_quality_clean"] is True
    assert bv["checks"]["timeline_conflict_flagged"] is True

    # PDF export succeeds cleanly
    pdf_res = client.get(f"/api/v1/projects/{pid}/brief/pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"].startswith("application/pdf")
    assert len(pdf_res.content) > 1500


def test_consecutive_multi_domain_projects_have_zero_cross_contamination(client):
    headers = _register_and_auth(client, "multi_domain@example.com", "Multi Domain Tester")

    # Project 1: Education College Event portal
    p1 = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": "College Fest Portal",
            "client_name": "National Engg College",
            "domain": "Auto-detect",
            "summary": "Manage campus events, student registrations, faculty approvals, and test schedules.",
        },
    ).json()["id"]
    client.post(
        f"/api/v1/projects/{p1}/requests",
        headers=headers,
        json={
            "raw_text": (
                "Students should register for college fest events, view timetables, and submit quizzes. "
                "Faculty advisors approve student event budgets and grade assessments."
            )
        },
    )

    # Project 2 immediately after on same user: Healthcare Clinic
    p2 = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": "Apex Dental Clinic",
            "client_name": "Apex Medical Group",
            "domain": "Auto-detect",
            "summary": "Patient appointments, lab test tracking, and billing.",
        },
    ).json()["id"]
    client.post(
        f"/api/v1/projects/{p2}/requests",
        headers=headers,
        json={"raw_text": HEALTHCARE_PROMPT},
    )

    # Project 3: Logistics Fleet
    p3 = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": "Fleet Dispatch Portal",
            "client_name": "FastFreight Logistics",
            "domain": "Auto-detect",
            "summary": "Dispatch trucks, track warehouse shipments, and delivery routes.",
        },
    ).json()["id"]
    client.post(
        f"/api/v1/projects/{p3}/requests",
        headers=headers,
        json={"raw_text": "Dispatchers should assign shipments to drivers, track delivery routes, and update warehouse stock."},
    )

    d1 = client.get(f"/api/v1/projects/{p1}", headers=headers).json()
    d2 = client.get(f"/api/v1/projects/{p2}", headers=headers).json()
    d3 = client.get(f"/api/v1/projects/{p3}", headers=headers).json()

    assert "Education" in d1["domain"]
    assert "Health" in d2["domain"]
    assert "Logistics" in d3["domain"] or "Fleet" in d3["domain"]

    # Confirm Project 2 stayed 100% free of Project 1's Education & Project 3's Logistics domains
    assert d2["title"] == "Apex Dental Clinic"
    assert d2["client_name"] == "Apex Medical Group"
    assert not any("education" in s.lower() or "college" in s.lower() for s in (d2["detected_context"].get("secondary_domains") or []))
    assert d2["brief_validation"]["passed"] is True, d2["brief_validation"]
