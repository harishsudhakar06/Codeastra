from __future__ import annotations

import time
from fastapi.testclient import TestClient

from app.models.assistant import ExpertProfile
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


def test_readiness_expert_recommendations_and_verified_contacts(
    client: TestClient, db_session
) -> None:
    owner_headers = _register_and_auth(client, "hosp_ready@example.com", "Hospital Owner")
    proj = client.post(
        "/api/v1/projects",
        headers=owner_headers,
        json={"title": "Metro Clinical EMR", "domain": "Healthcare and Hospitals"},
    ).json()
    pid = proj["id"]

    req_text = (
        "1. Patients register online and clinicians manage HIPAA electronic medical records.\n"
        "2. Doctors write digital prescriptions linked to patient visits.\n"
        "3. Emergency override access allows trauma nurses to view vitals during urgent care.\n"
        "4. Patients pay invoices with cash or insurance claims.\n"
    )
    res = client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=owner_headers,
        json={"raw_text": req_text, "budget_range": "₹1,50,000", "target_timeline": "3 weeks"},
    )
    assert res.status_code in (200, 201), res.text

    detail = client.get(f"/api/v1/projects/{pid}", headers=owner_headers).json()
    # Readiness must NOT claim "Ready for development planning" when questions/privacy/budget are open
    readiness = detail["readiness_assessment"]
    assert readiness is not None
    assert readiness["readiness_state"] in {
        "Not ready due to critical unresolved issues",
        "Needs further clarification",
    }
    assert len(readiness["checks"]) >= 5

    # Customer view must hide developer-only architecture details while keeping roles
    dev_plan = detail["developer_recommendations"]
    assert dev_plan is not None
    assert dev_plan["architecture_options"] == []
    assert len(dev_plan["recommended_roles"]) >= 3

    # Healthcare Data Security Specialist must be triggered from EMR/HIPAA/emergency access requirements
    recs = detail["expert_recommendations"]
    sec_rec = next((r for r in recs if r["key"] == "healthcare_data_security"), None)
    assert sec_rec is not None
    assert sec_rec["verified_contacts"] == []
    assert "no verified specialist contact is currently listed" in sec_rec["no_verified_contact_note"].lower()

    # Add one verified+consenting expert and one unverified expert to DB -> only verified appears
    verified_exp = ExpertProfile(
        full_name="Dr. Kavitha Nair",
        phone_number="+91 90000 12345",
        email="kavitha@example.org",
        domain="Healthcare and Hospitals",
        specialization="Healthcare Data Security Specialist & HIPAA Compliance",
        location="Chennai",
        experience_years=11,
        availability="Weekdays",
        bio_note="HIPAA EMR security audits",
        is_verified=True,
        consent_to_list=True,
    )
    unverified_exp = ExpertProfile(
        full_name="Unverified Contact",
        phone_number="+91 99999 00000",
        email="unverified@example.org",
        domain="Healthcare and Hospitals",
        specialization="Healthcare Data Security",
        location="Delhi",
        experience_years=5,
        availability="Anytime",
        bio_note="Not verified",
        is_verified=False,
        consent_to_list=True,
    )
    db_session.add_all([verified_exp, unverified_exp])
    db_session.commit()

    detail_with_exp = client.get(f"/api/v1/projects/{pid}", headers=owner_headers).json()
    sec_rec_with_exp = next(
        r for r in detail_with_exp["expert_recommendations"] if r["key"] == "healthcare_data_security"
    )
    assert len(sec_rec_with_exp["verified_contacts"]) == 1
    assert sec_rec_with_exp["verified_contacts"][0]["full_name"] == "Dr. Kavitha Nair"

    # Owner can acknowledge or dismiss recommendation; decision persists across refresh and re-analysis
    dec_res = client.post(
        f"/api/v1/projects/{pid}/expert-recommendations/healthcare_data_security/decision",
        headers=owner_headers,
        json={"decision": "deferred"},
    )
    assert dec_res.status_code == 200
    assert next(r for r in dec_res.json() if r["key"] == "healthcare_data_security")["decision_status"] == "deferred"

    # Invited developer can view architecture recommendations, CANNOT overwrite owner's expert decision
    dev_headers = _register_and_auth(client, "hosp_dev@example.com", "Hospital Dev")
    dev_u = db_session.query(User).filter(User.email == "hosp_dev@example.com").first()
    assert dev_u is not None
    dev_u.role = "team"
    db_session.commit()
    inv_tok = client.post(
        f"/api/v1/projects/{pid}/invites",
        headers=owner_headers,
        json={"role": "developer"},
    ).json()["invite_token"]
    client.post(f"/api/v1/invites/{inv_tok}/accept", headers=dev_headers)

    dev_detail = client.get(f"/api/v1/projects/{pid}", headers=dev_headers).json()
    assert len(dev_detail["developer_recommendations"]["architecture_options"]) >= 1
    assert (
        client.post(
            f"/api/v1/projects/{pid}/expert-recommendations/healthcare_data_security/decision",
            headers=dev_headers,
            json={"decision": "dismissed"},
        ).status_code
        == 403
    )

    # Assistant response surfaces live project readiness & expert recommendation context
    chat_res = client.post(
        "/api/v1/assistant/chat",
        headers=owner_headers,
        json={"message": "What is missing in my project?", "project_id": pid},
    )
    assert chat_res.status_code == 200
    assert "Project Readiness" in chat_res.json()["reply"]
    assert "Healthcare Data Security Specialist" in chat_res.json()["reply"]


def test_multidomain_contextual_experts_and_100_req_grouping_scalability(client: TestClient) -> None:
    headers = _register_and_auth(client, "scale_qa@example.com", "Scale Owner")

    # Domain 1: Logistics (Route Optimization Specialist triggered)
    logi = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "SwiftFleet Operations", "domain": "Logistics and Supply Chain"},
    ).json()
    client.post(
        f"/api/v1/projects/{logi['id']}/requests",
        headers=headers,
        json={
            "raw_text": (
                "1. Track commercial fleet vehicles with live GPS telematics.\n"
                "2. Dispatch drivers with automated delivery route optimization and proof of delivery.\n"
                "3. Monitor warehouse inventory and shipment scanning.\n"
            )
        },
    )
    d_logi = client.get(f"/api/v1/projects/{logi['id']}", headers=headers).json()
    assert any(r["key"] == "logistics_route_operations" for r in d_logi["expert_recommendations"])
    assert not any(r["key"] == "healthcare_data_security" for r in d_logi["expert_recommendations"])

    # Domain 2: Small / Medium / Large (105 requirements) Scalability & Grouping completeness check
    large = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "Enterprise Retail Suite", "domain": "Retail and E-commerce"},
    ).json()
    l_id = large["id"]

    # Submit an initial request so brief/project flows exist, then bulk add 105 requirements across diverse modules
    client.post(
        f"/api/v1/projects/{l_id}/requests",
        headers=headers,
        json={"raw_text": "Customers browse product catalogue, place orders, and track payments online."},
    )
    topics = [
        ("Product Catalogue Item", "functional", "confirmed"),
        ("Warehouse Stock Sync", "functional", "confirmed"),
        ("Billing & Invoice Export", "functional", "ambiguous"),
        ("Security Role Permission", "security_compliance", "missing"),
        ("SMS Order Notification", "integration", "inferred"),
    ]
    t0 = time.perf_counter()
    for idx in range(100):
        label, cat, st = topics[idx % len(topics)]
        r = client.post(
            f"/api/v1/projects/{l_id}/requirements",
            headers=headers,
            json={
                "title": f"{label} Workflow #{idx + 1}",
                "description": f"Automated workflow step {idx + 1} for {label.lower()} tracking.",
                "category": cat,
                "priority": "high" if idx % 3 == 0 else "medium",
                "status": st,
            },
        )
        assert r.status_code == 201, r.text

    d_large = client.get(f"/api/v1/projects/{l_id}", headers=headers).json()
    elapsed = time.perf_counter() - t0
    assert elapsed < 30.0
    reqs = d_large["requirements"]
    groups_data = d_large["requirement_groups"]
    assert groups_data is not None
    assert len(reqs) >= 100
    assert groups_data["total_requirements"] == len(reqs)

    # Verify EVERY requirement ID appears once across modules and once across Level 1/2/3 buckets (zero drops)
    grouped_ids = [rid for g in groups_data["groups"] for rid in g["requirement_ids"]]
    bucket_ids = (
        groups_data["level_1_critical_ids"]
        + groups_data["level_2_needs_confirmation_ids"]
        + groups_data["level_3_clear_ids"]
    )
    assert set(grouped_ids) == {r["id"] for r in reqs}
    assert set(bucket_ids) == {r["id"] for r in reqs}
    assert groups_data["functional_group_count"] >= 3
    assert "functional area" in groups_data["review_summary_text"].lower()
