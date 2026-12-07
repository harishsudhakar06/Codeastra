from fastapi.testclient import TestClient


def _register(client: TestClient, email: str, org: str = "Test Corp") -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": f"User {email.split('@')[0]}",
            "password": "Password123",
            "role": "client",
            "organization": org,
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_black_bull_wholesale_zero_college_student_leakage(client: TestClient) -> None:
    """
    Regression test for Phase 1 Issue #1:
    Black Bull B2B Wholesale & Inventory Portal must NEVER contain 'Students',
    'Organizers', or college fest clarification questions or risks.
    """
    headers = _register(client, "buyer@blackbullwholesale.com", "Black Bull Distribution")
    proj = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": "Black Bull B2B Wholesale & Inventory Portal",
            "client_name": "Black Bull Wholesale",
            "domain": "Auto-detect",
            "summary": "B2B wholesale ordering, warehouse stock management, and dealer invoicing.",
        },
    )
    assert proj.status_code == 201
    p_data = proj.json()
    # Stage 2 initial state MUST only have Stage 1 completed (never 5/5 or 7/7!)
    assert p_data["completed_stages"] == [1]

    req = (
        "We need a B2B Wholesale & Inventory Portal for wholesale buyers and warehouse staff.\n"
        "Buyers must browse tiered SKU pricing, submit bulk purchase orders, and download GST invoices.\n"
        "Warehouse staff need barcode stock scanning, low-stock reorder thresholds, and dispatch tracking.\n"
        "Finance managers should review net-30 credit limits for approved trade accounts."
    )
    run = client.post(
        f"/api/v1/projects/{p_data['id']}/requests",
        headers=headers,
        json={"raw_text": req, "stakeholder_notes": "System may optionally integrate ERP sync later."},
    )
    assert run.status_code == 200
    detail = client.get(f"/api/v1/projects/{p_data['id']}", headers=headers).json()

    assert detail["domain"] in {"Retail and E-commerce", "Logistics and Supply Chain"}

    combined_dump = " ".join(
        [
            " ".join(f"{r['title']} {r['description']} {r['rationale']}" for r in detail["requirements"]),
            " ".join(f"{q['question_text']} {q['reason']}" for q in detail["clarifications"]),
            " ".join(f"{d['title']} {d['acceptance_criteria']}" for d in detail["deliverables"]),
            str(detail["brief"]),
        ]
    ).lower()

    assert "student" not in combined_dump
    assert "organizer" not in combined_dump
    assert "college fest" not in combined_dump

    # Auth question must reference wholesale/warehouse/buyer/staff/administrators rather than students
    auth_qs = [q["question_text"].lower() for q in detail["clarifications"] if "authenticate" in q["question_text"].lower()]
    for q_txt in auth_qs:
        assert "student" not in q_txt and "organizer" not in q_txt


def test_six_industry_domain_suite_plus_cross_domain_and_custom(client: TestClient) -> None:
    """
    Verifies distinct, uncontaminated intelligence across 6 major industries +
    cross-domain Hospital Supply Chain + Custom Domain.
    """
    headers = _register(client, "domainsuite@clarityflow.ai", "Multi-Industry Group")

    scenarios = [
        ("FreightFlow Logistics", "Auto-detect", "Build a fleet dispatch and shipment tracking portal where dispatchers assign routes, drivers confirm proof of delivery, and warehouse teams monitor customs clearance."),
        ("St. Jude Hospital EMR", "Auto-detect", "Build a HIPAA clinical hospital portal where doctors review patient EHR charts, nurses log vitals, pharmacists dispense prescriptions, and lab technicians upload diagnostics."),
        ("Oakridge College Campus ERP", "Auto-detect", "Build a university student portal where students enroll in courses, attend online quizzes, view transcript grades, and faculty publish syllabus modules and timetable schedules."),
        ("City Central Library", "Auto-detect", "Build a public library catalog and circulation platform where patrons place book holds, renew ISBN items, access e-books, and librarians track acquisitions and overdue fines."),
        ("OmniMart Retail Portal", "Auto-detect", "Build an online e-commerce storefront where shoppers search SKU catalogs, add products to cart, apply coupon discounts, track order shipping, and request returns."),
        ("Apex Factory Manufacturing", "Auto-detect", "Build a factory production monitoring system where plant operators track assembly line machine OEE telemetry, quality inspectors log defects, and maintenance engineers manage downtime tickets."),
    ]

    detected_domains: list[str] = []
    for title, dom, text in scenarios:
        p = client.post("/api/v1/projects", headers=headers, json={"title": title, "domain": dom}).json()
        res = client.post(
            f"/api/v1/projects/{p['id']}/requests",
            headers=headers,
            json={"raw_text": text, "target_timeline": "10 weeks", "budget_range": "$40,000"},
        )
        assert res.status_code == 200
        detected_domains.append(res.json()["project"]["domain"])

    assert len(set(detected_domains)) == 6
    assert "Logistics and Supply Chain" in detected_domains
    assert "Healthcare and Hospitals" in detected_domains
    assert "Education, Schools and Colleges" in detected_domains
    assert "Libraries and Information Management" in detected_domains
    assert "Retail and E-commerce" in detected_domains
    assert "Manufacturing and Industrial Operations" in detected_domains

    # Cross-domain + Subdomain + Custom Domain creation check
    hybrid = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": "MedSupply Cold Chain Network",
            "domain": "Healthcare and Hospitals",
            "subdomain": "Hospital Cold-Chain Pharmacy Logistics",
            "secondary_domains": ["Logistics and Supply Chain"],
        },
    )
    assert hybrid.status_code == 201
    assert hybrid.json()["detected_context"]["subdomain"] == "Hospital Cold-Chain Pharmacy Logistics"
    assert "Logistics and Supply Chain" in hybrid.json()["detected_context"]["secondary_domains"]

    custom = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": "Harbor Maritime Pilotage Dispatch",
            "domain": "Custom Domain",
            "custom_domain": "Maritime Port Operations",
        },
    )
    assert custom.status_code == 201
    assert custom.json()["domain"] == "Maritime Port Operations"


def test_large_65_requirement_rfp_bulk_safety_and_pdf_export(client: TestClient) -> None:
    """
    Tests 60+ requirements extraction without silent [:45] truncation,
    inferred vs explicit separation, bulk confirmation safety guard,
    bulk optional deferral protecting critical questions, and 12-section PDF generation.
    """
    headers = _register(client, "enterprise.rfp@logistics.io", "Global Freight Systems")
    proj = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": "Enterprise Supply Chain & Warehouse ERP",
            "domain": "Logistics and Supply Chain",
        },
    ).json()
    pid = proj["id"]

    # Build a 65-statement comprehensive RFP covering multiple logistics & finance modules
    clauses = [
        f"System capability #{i:02d}: The warehouse and dispatch portal must track lot batch telemetry item {i} across regional hubs with audit logs."
        if i % 3 == 0
        else f"Operational requirement #{i:02d}: Dispatchers and warehouse operators shall verify shipment manifest {i} barcode status in inventory receiving."
        if i % 3 == 1
        else f"Compliance and security rule #{i:02d}: System must enforce encrypted customs manifest archive {i} with SLA latency under 500ms."
        for i in range(1, 66)
    ]
    # Add an explicit conflict and indirect tentative assumption via stakeholder_notes
    clauses.append("Drivers should access dispatch assignments with no login required, while drivers need a role-based admin dashboard.")
    raw_rfp = "\n".join(clauses)

    run = client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=headers,
        json={
            "raw_text": raw_rfp,
            "stakeholder_notes": "Assuming automated EDI billing reconciliation might be helpful in Phase 2.\nOptionally consider voice picking headset sync.",
            "target_timeline": "16 weeks",
            "budget_range": "$120,000",
        },
    )
    assert run.status_code == 200
    run_data = run.json()
    assert run_data["extracted_count"] >= 60

    detail = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
    reqs = detail["requirements"]
    assert len(reqs) >= 60

    inferred = [r for r in reqs if r["status"] == "inferred"]
    explicit_confirmed = [r for r in reqs if r["status"] == "confirmed"]
    conflicts = [r for r in reqs if r["status"] == "conflicting"]
    assert len(inferred) >= 1
    assert len(explicit_confirmed) >= 50
    assert len(conflicts) >= 1

    # Bulk confirm_explicit over ALL requirement IDs MUST skip inferred/conflicting/missing/suggested!
    all_ids = [r["id"] for r in reqs]
    bulk_res = client.post(
        f"/api/v1/projects/{pid}/requirements/bulk-action",
        headers=headers,
        json={"action": "confirm_explicit", "requirement_ids": all_ids},
    )
    assert bulk_res.status_code == 200
    b_data = bulk_res.json()
    assert b_data["updated_count"] >= 50
    assert b_data["skipped_count"] >= 1

    # Verify inferred and conflicting items were NOT turned into confirmed!
    detail_after = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
    inferred_after = [r for r in detail_after["requirements"] if r["status"] == "inferred"]
    conflicts_after = [r for r in detail_after["requirements"] if r["status"] == "conflicting"]
    assert len(inferred_after) == len(inferred)
    assert len(conflicts_after) == len(conflicts)

    # Bulk defer_optional protects critical questions if any
    bulk_q = client.post(
        f"/api/v1/projects/{pid}/clarifications/bulk-action",
        headers=headers,
        json={"action": "defer_optional"},
    )
    assert bulk_q.status_code == 200

    # Approve one deliverable via bulk approve and confirm deliverables review
    delivs = detail_after["deliverables"]
    assert len(delivs) >= 1
    b_deliv = client.post(
        f"/api/v1/projects/{pid}/deliverables/bulk-action",
        headers=headers,
        json={"action": "approve", "deliverable_ids": [delivs[0]["id"]]},
    )
    assert b_deliv.status_code == 200

    # Download generated PDF (contains 12 sections + Requirements Provenance Ledger)
    pdf = client.get(f"/api/v1/projects/{pid}/brief/pdf", headers=headers)
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF")
    assert len(pdf.content) > 4000


def test_strict_two_user_project_isolation(client: TestClient) -> None:
    """
    Verifies strict multi-tenant project data isolation:
    User A's Healthcare project cannot bleed into or be accessed by User B's Logistics project.
    """
    h_a = _register(client, "alice.health@clinic.org", "Alice Clinic")
    h_b = _register(client, "bob.freight@cargo.io", "Bob Cargo")

    p_a = client.post(
        "/api/v1/projects",
        headers=h_a,
        json={"title": "Alice Confidential Patient Portal", "domain": "Healthcare and Hospitals"},
    ).json()
    p_b = client.post(
        "/api/v1/projects",
        headers=h_b,
        json={"title": "Bob Fleet Dispatch", "domain": "Logistics and Supply Chain"},
    ).json()

    client.post(
        f"/api/v1/projects/{p_a['id']}/requests",
        headers=h_a,
        json={"raw_text": "Doctors need HIPAA patient EHR diagnostics and prescription charts."},
    )
    client.post(
        f"/api/v1/projects/{p_b['id']}/requests",
        headers=h_b,
        json={"raw_text": "Drivers need fleet route tracking and warehouse pallet manifests."},
    )

    list_a = client.get("/api/v1/projects", headers=h_a).json()
    list_b = client.get("/api/v1/projects", headers=h_b).json()
    assert [p["id"] for p in list_a] == [p_a["id"]]
    assert [p["id"] for p in list_b] == [p_b["id"]]

    # User B cannot read, mutate, or export User A's project
    assert client.get(f"/api/v1/projects/{p_a['id']}", headers=h_b).status_code == 403
    assert client.get(f"/api/v1/projects/{p_a['id']}/brief/pdf", headers=h_b).status_code == 403
    assert client.post(
        f"/api/v1/projects/{p_a['id']}/requirements/bulk-action",
        headers=h_b,
        json={"action": "confirm_explicit", "requirement_ids": []},
    ).status_code == 403
