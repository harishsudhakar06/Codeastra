from fastapi.testclient import TestClient

from app.services.nlp.intelligence_pipeline import IntelligencePipeline


def test_nlp_pipeline_detects_domain_ambiguity_conflicts_and_never_confirms_suggestions() -> None:
    pipeline = IntelligencePipeline()
    raw_text = (
        "Build a HIPAA patient clinic portal where doctors review records and collect patient billing.\n"
        "Patients should access everything with no login, while having a role-based admin dashboard.\n"
        "Make the interface fast, modern, and seamless."
    )

    output = pipeline.run(project_title="Clinic Intake", raw_text=raw_text, target_timeline="8 weeks")

    assert output.domain == "Healthcare & Clinical Systems"
    statuses = {req.status for req in output.requirements}
    assert "conflicting" in statuses
    assert "ambiguous" in statuses
    assert "missing" in statuses
    assert "suggested" in statuses

    missing_dims = output.metadata["missing_dimensions"]
    assert "budget" in missing_dims
    assert "payment_provider" in missing_dims
    assert "ehr_telehealth" in missing_dims

    for req in output.requirements:
        if req.source == "system_suggested":
            assert req.status in {"suggested", "missing"}

    metrics = output.metadata["intelligence_metrics"]
    assert metrics["extraction_confidence"] > 0
    assert metrics["clarification_progress"] == 0
    assert metrics["requirement_completeness"] < 100
    assert output.certainty_score < 85
    assert len(output.questions) >= 3


def test_autonomous_campus_delivery_relationships_conflicts_and_feasibility(client: TestClient) -> None:
    """
    Verifies all 6 test cases (A-F) + domain adaptation + missing prerequisites +
    unresolved decisions + persona/compliance separation + REQ-XXX relationship links.
    """
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "robotics@university.edu",
            "full_name": "Dr. Priya Nair",
            "password": "Password123",
            "role": "client",
            "organization": "State University",
        },
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    proj = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "Campus Autonomous Delivery Robot Fleet", "domain": "Auto-detect"},
    ).json()

    complex_request = (
        "Students must authenticate parcel pickup via facial recognition at delivery.\n"
        "The university strictly prohibits cameras, video recording, biometric identification, and facial data storage.\n"
        "Administrators must be able to remotely redirect robots to new destinations at any time.\n"
        "The safety department strictly prohibits changing assigned robot routes after departure.\n"
        "Robots must operate fully offline without any internet connection.\n"
        "Fleet operators require real-time remote monitoring and instant cross-building synchronization.\n"
        "Each robot must operate 72 hours without charging while using a compact battery.\n"
        "Robot empty weight must stay under 15 kg while carrying a 25 kg payload.\n"
        "Delivery is guaranteed within five-minute delivery regardless of distance, traffic, weather, and simultaneous orders.\n"
        "GPS is unavailable indoors and no additional infrastructure may be installed inside campus buildings.\n"
        "Robots must navigate campus buildings containing stairs and elevators.\n"
        "Robots must account for campus emergency evacuation and hazardous materials restrictions.\n"
        "Whether robots may enter restricted research labs has not been decided yet."
    )

    res = client.post(
        f"/api/v1/projects/{proj['id']}/requests",
        headers=headers,
        json={"raw_text": complex_request},
    )
    assert res.status_code == 200
    detail = client.get(f"/api/v1/projects/{proj['id']}", headers=headers).json()

    # 1. Domain adaptation: Autonomous Robotics & Mobility + Campus Logistics secondary
    ctx = detail["detected_context"]
    assert detail["domain"] == "Autonomous Robotics & Mobility"
    assert "Campus Logistics & Fleet Management" in ctx["secondary_domains"]

    # 2. Separated personas & inferred compliance
    assert "Students" in ctx["explicit_personas"]
    assert "Administrators" in ctx["explicit_personas"]
    assert len(ctx["inferred_stakeholders"]) >= 2
    assert len(ctx["inferred_compliance_considerations"]) >= 1

    # 3. Relationship detection covers Cases A, B, C (conflicts) and D, E, F (feasibility concerns)
    rels = ctx["relationships"]
    rel_types = {r["relationship_type"] for r in rels}
    assert "direct_contradiction" in rel_types  # Case A: facial recognition vs no cameras/biometrics
    assert "operational_conflict" in rel_types  # Case B: redirect vs immutable route after departure
    assert "conditional_conflict" in rel_types  # Case C: offline vs instant sync/remote monitoring
    assert "feasibility_concern" in rel_types   # Cases D, E, F: 72h/compact battery, 15kg/25kg, 5-min SLA
    assert "missing_prerequisite" in rel_types  # Indoor localization, stairs/elevators, emergency/hazmat

    # Every relationship references concrete REQ-XXX codes
    req_codes = {r["code"] for r in detail["requirements"]}
    for rel in rels:
        assert rel["source_code"] in req_codes
        assert rel["target_code"] in req_codes

    # 4. Feasibility concerns MUST NOT be labeled as 'conflicting' contradictions
    reqs_by_code = {r["code"]: r for r in detail["requirements"]}
    feas_rels = [r for r in rels if r["relationship_type"] == "feasibility_concern"]
    assert len(feas_rels) >= 3
    for fr in feas_rels:
        assert reqs_by_code[fr["source_code"]]["status"] != "conflicting"
        assert "[Feasibility Concern]" in reqs_by_code[fr["source_code"]]["rationale"]

    # 5. Direct conflicts ARE marked 'conflicting' and linked via conflict_with_id
    conflicting_reqs = [r for r in detail["requirements"] if r["status"] == "conflicting"]
    assert len(conflicting_reqs) >= 4
    assert any(r["conflict_with_id"] is not None for r in conflicting_reqs)

    # 6. Known unresolved decision is marked 'unresolved', not 'confirmed'
    unresolved_reqs = [r for r in detail["requirements"] if r["status"] == "unresolved"]
    assert any("not been decided" in r["description"].lower() for r in unresolved_reqs)

    # 7. AI suggestions stay 'suggested'
    for r in detail["requirements"]:
        if r["source"] == "system_suggested":
            assert r["status"] in {"suggested", "missing"}

    # 8. Metrics separation & realistic certainty
    assert detail["extraction_confidence"] > detail["requirement_completeness"]
    assert detail["conflict_severity"] > 0
    assert detail["clarification_progress"] == 0
    assert detail["certainty_score"] < 68
    assert detail["certainty_explanation"]

    # 9. Clarification questions reference REQ-XXX codes
    assert any("[Related: REQ-" in q["reason"] for q in detail["clarifications"])
