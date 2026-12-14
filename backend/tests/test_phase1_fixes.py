import io
import uuid

from fastapi.testclient import TestClient


QUICKCART_REQUEST = (
    "QuickCart should let customers sign up or log in, browse products by category and "
    "search filters, add items to a cart or wishlist, place orders, and pay online or by "
    "cash on delivery. Customers should receive order status updates, track deliveries, "
    "and manage addresses, returns, or cancellations. Store staff and admins need a "
    "dashboard to manage products, prices, discounts, inventory and order statuses, and "
    "see basic sales reports."
)


def _register_and_auth(client: TestClient, prefix: str = "p1") -> dict[str, str]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": "Phase One Tester",
            "password": "Password123!",
        },
    )
    assert resp.status_code == 201, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _extract_pdf_text(pdf_bytes: bytes) -> str:
    import pypdfium2 as pdfium

    doc = pdfium.PdfDocument(io.BytesIO(pdf_bytes))
    text_parts = []
    for i in range(len(doc)):
        page = doc[i]
        tp = page.get_textpage()
        text_parts.append(tp.get_text_range())
    return "\n".join(text_parts)


def test_answered_clarification_replaces_missing_specification_across_all_outputs(client: TestClient) -> None:
    headers = _register_and_auth(client, "clarify_clean")
    proj_resp = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "QuickCart Shopping App", "client_name": "QuickCart Retail"},
    )
    assert proj_resp.status_code == 201, proj_resp.text
    pid = proj_resp.json()["id"]

    analyze_resp = client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=headers,
        json={
            "raw_text": QUICKCART_REQUEST,
            "target_timeline": "8 weeks",
            "budget_range": "$15,000 - $30,000",
        },
    )
    assert analyze_resp.status_code == 200, analyze_resp.text

    proj_data = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
    questions = proj_data["clarifications"]
    assert len(questions) >= 2

    # Pick a question linked to a requirement titled "Missing Specification: ..."
    reqs_by_id = {r["id"]: r for r in proj_data["requirements"]}
    target_q = next(
        (
            q
            for q in questions
            if q.get("requirement_id")
            and reqs_by_id.get(q["requirement_id"], {}).get("title", "").startswith("Missing Specification:")
        ),
        None,
    )
    assert target_q is not None, "Expected at least one Missing Specification clarification question"
    original_title = reqs_by_id[target_q["requirement_id"]]["title"]
    topic = original_title.replace("Missing Specification: ", "", 1)

    # Pick a concrete option (not a vague placeholder)
    chosen_opt = next(
        (opt for opt in (target_q.get("options") or []) if "define for mvp" not in opt.lower()),
        "Email & password login with role-based permissions for store staff and admins",
    )
    ans_resp = client.post(
        f"/api/v1/projects/{pid}/clarifications/{target_q['id']}/answer",
        headers=headers,
        json={"selected_option": chosen_opt, "answer_text": "Confirmed for launch release."},
    )
    assert ans_resp.status_code == 200, ans_resp.text

    # Leave another question unanswered (deferred)
    other_q = next((q for q in questions if q["id"] != target_q["id"] and q["status"] == "pending"), None)
    if other_q:
        defer_resp = client.post(
            f"/api/v1/projects/{pid}/clarifications/{other_q['id']}/answer",
            headers=headers,
            json={"defer": True, "answer_text": ""},
        )
        assert defer_resp.status_code == 200, defer_resp.text

    after = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
    updated_req = next(r for r in after["requirements"] if r["id"] == target_q["requirement_id"])

    # 1. Requirements & Deliverables must not contain "Missing Specification: <topic>"
    assert "Missing Specification:" not in updated_req["title"]
    assert topic in updated_req["title"]
    assert updated_req["status"] in {"confirmed", "client_selected"}

    linked_delivs = [d for d in after["deliverables"] if d.get("requirement_id") == updated_req["id"]]
    assert linked_delivs
    for d in linked_delivs:
        assert "Missing Specification:" not in d["title"]
        assert "Missing Specification:" not in d["description"]

    # 2. Brief sections must not contain the answered "Missing Specification: <topic>"
    brief = after["brief"]
    assert f"Missing Specification: {topic}" not in (brief.get("confirmed_scope") or "")
    assert f"Missing Specification: {topic}" not in (brief.get("deliverables_summary") or "")
    assert f"Missing Specification: {topic}" not in (brief.get("risks_and_conflicts") or "")
    assert topic in (brief.get("confirmed_scope") or "")

    # 3. Unanswered/deferred items stay listed as open, NOT confirmed
    if other_q:
        assert other_q["question_text"] in (brief.get("open_questions_summary") or "")
        if other_q.get("requirement_id"):
            other_req = next(r for r in after["requirements"] if r["id"] == other_q["requirement_id"])
            assert other_req["status"] not in {"confirmed", "client_selected"}
            assert f"[{other_req['code']} | CONFIRMED]" not in (brief.get("confirmed_scope") or "")

    # 4. Exported PDF text must not contain "Missing Specification: <topic>"
    pdf_resp = client.get(f"/api/v1/projects/{pid}/brief/pdf", headers=headers)
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF")
    try:
        pdf_text = _extract_pdf_text(pdf_resp.content)
        assert f"Missing Specification: {topic}" not in pdf_text
        assert topic in pdf_text
    except ImportError:
        pass


def test_retail_domain_restricts_healthcare_logistics_modules_and_uses_whole_words(client: TestClient) -> None:
    headers = _register_and_auth(client, "domain_gate")
    proj_resp = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "QuickCart Shopping App", "client_name": "QuickCart Retail"},
    )
    assert proj_resp.status_code == 201
    pid = proj_resp.json()["id"]

    # Include words that previously caused substring/keyword leakage:
    # "Store staff", "track deliveries", plus a custom req mentioning "scalable product labels"
    req_resp = client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=headers,
        json={
            "raw_text": QUICKCART_REQUEST + " Ensure scalable product labels and online help desk.",
            "target_timeline": "10 weeks",
            "budget_range": "$15,000 - $30,000",
        },
    )
    assert req_resp.status_code == 200

    detail = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
    module_names = {g["module_name"] for g in (detail.get("requirement_groups", {}).get("groups") or [])}
    assert len(module_names) > 0, "Expected non-empty module groups"
    forbidden_modules = {
        "Doctor & Staff Management",
        "Patient Management",
        "Electronic Medical Records",
        "Laboratory & Diagnostics",
        "Pharmacy & Medication",
        "Fleet & Vehicle Tracking",
        "Route & Delivery Operations",
        "Course & Learning Management",
        "Student & Attendance Records",
        "Examinations & Grading",
        "Production & Machinery Monitoring",
    }
    assert module_names.isdisjoint(forbidden_modules), f"Leaked modules in retail project: {module_names & forbidden_modules}"
    assert module_names & {"Product Catalogue & Orders", "Store Staff & Administration", "Billing & Payments"}

    expert_keys = {e["key"] for e in (detail.get("expert_recommendations") or [])}
    forbidden_experts = {
        "healthcare_data_security",
        "healthcare_interoperability",
        "logistics_route_operations",
        "industrial_automation_qa",
        "edtech_student_privacy",
    }
    assert expert_keys.isdisjoint(forbidden_experts), f"Leaked experts in retail project: {expert_keys & forbidden_experts}"

    # Verify healthcare & education still work properly in their own domains
    edu = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "Campus LMS Portal", "domain": "Education and EdTech"},
    ).json()
    client.post(
        f"/api/v1/projects/{edu['id']}/requests",
        headers=headers,
        json={
            "raw_text": "Students enroll in courses, view assignments, track attendance, and take graded exams online.",
        },
    )
    edu_detail = client.get(f"/api/v1/projects/{edu['id']}", headers=headers).json()
    edu_mods = {g["module_name"] for g in (edu_detail.get("requirement_groups", {}).get("groups") or [])}
    assert edu_mods & {"Course & Learning Management", "Student & Attendance Records", "Examinations & Grading"}
    assert "Doctor & Staff Management" not in edu_mods

    health = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "City Care Clinic", "domain": "Healthcare and Hospitals"},
    ).json()
    client.post(
        f"/api/v1/projects/{health['id']}/requests",
        headers=headers,
        json={
            "raw_text": "Doctors manage outpatient appointments, electronic medical records, and digital prescriptions.",
        },
    )
    health_detail = client.get(f"/api/v1/projects/{health['id']}", headers=headers).json()
    health_mods = {g["module_name"] for g in (health_detail.get("requirement_groups", {}).get("groups") or [])}
    assert health_mods & {"Doctor & Staff Management", "Electronic Medical Records", "Appointment Management"}


def test_basic_sales_reports_no_payment_question_and_options_match_questions() -> None:
    from app.services.nlp.rule_engine import RuleEngine

    engine = RuleEngine()
    res = engine.analyze(
        raw_text=QUICKCART_REQUEST,
        project_title="QuickCart Shopping App",
        target_timeline="8 weeks",
        budget_range="$15,000 - $30,000",
    )
    assert len(res.questions) >= 2
    for q in res.questions:
        q_low = q.question_text.lower()
        opts_blob = " | ".join(q.options).lower()
        # Any question about basic sales reports / metrics MUST NOT contain payment checkout options
        if any(k in q_low for k in ("sales report", "basic", "metrics", "export format", "dashboard")):
            assert not any(
                bad in opts_blob
                for bad in ("online checkout", "cash-on-delivery", "upi", "payment gateway", "pay at counter")
            ), f"Payment options leaked into non-payment question: {q.question_text} -> {q.options}"
            assert any(k in opts_blob for k in ("sales", "report", "csv", "pdf", "summary", "metrics"))
        # Any payment question must offer payment options, not reporting/timeline options
        if q.slot_name == "payment_provider" or "payment gateway" in q_low:
            assert any(k in opts_blob for k in ("stripe", "razorpay", "paypal", "checkout", "cash"))

    # Focused standalone sentence with "basic sales reports" must not trigger a payment question at all
    sales_only = engine.analyze(
        raw_text="Store managers need a dashboard to view basic sales reports and export monthly CSV summaries.",
        project_title="Sales Reporter",
        explicit_domain="Retail and E-commerce",
    )
    for q in sales_only.questions:
        assert "payment gateway" not in q.question_text.lower()
        assert q.slot_name != "payment_provider"
        assert "online checkout" not in " ".join(q.options).lower()


def test_no_option_gives_administrators_or_staff_public_or_guest_access() -> None:
    from app.services.nlp.rule_engine import RuleEngine

    engine = RuleEngine()
    samples = [
        ("QuickCart Shopping App", "Auto-detect", QUICKCART_REQUEST),
        (
            "Internal Ops Console",
            "General Business Management",
            "Administrators and staff manage inventory approvals and internal audit logs.",
        ),
        (
            "City Clinic Portal",
            "Healthcare and Hospitals",
            "Patients schedule appointments while doctors and hospital staff update medical records.",
        ),
        (
            "Campus Learning Hub",
            "Education and EdTech",
            "Students view assignments while faculty and administrators manage grading.",
        ),
    ]
    for title, domain, text in samples:
        res = engine.analyze(raw_text=text, explicit_domain=domain, project_title=title)
        for q in res.questions:
            for opt in q.options:
                low = opt.lower()
                if "public" in low or "guest" in low:
                    assert "public / guest access for administrators" not in low
                    assert "public / guest browsing for administrators" not in low
                    assert "public / guest access for staff" not in low
                    # Check the clause before ';' (if present) never gives admin/staff public/guest access
                    public_clause = low.split(";")[0]
                    assert "admin" not in public_clause, f"Admin in public/guest clause: {opt}"
                    assert "staff" not in public_clause, f"Staff in public/guest clause: {opt}"


def test_unreadable_timeline_marked_insufficient_and_tier_budget_shows_range(client: TestClient) -> None:
    headers = _register_and_auth(client, "budget_timeline")
    proj = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "QuickCart Shopping App", "client_name": "QuickCart Retail"},
    ).json()
    pid = proj["id"]

    res = client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=headers,
        json={
            "raw_text": QUICKCART_REQUEST,
            "target_timeline": "3333",
            "budget_range": "Standard (A$Mid-tier)",
        },
    )
    assert res.status_code == 200, res.text
    detail = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
    ba = detail["budget_assessment"]
    assert ba is not None

    # Unreadable timeline "3333" MUST NEVER be marked achievable
    assert ba["timeline_budget_joint_assessment"] != "achievable"
    assert ba["timeline_budget_joint_assessment"] == "insufficient_data"
    assert "insufficient information" in ba["timeline_budget_explanation"].lower()
    assert "3333" in ba["timeline_budget_explanation"]

    # Tier budget "Standard (A$Mid-tier)" MUST show range (not an invented single midpoint A$15,300 figure)
    assert "–" in ba["client_budget_display"] or "-" in ba["client_budget_display"]
    assert "15,300" not in ba["client_budget_display"]
    assert "15,300" not in ba["difference_summary"]
    assert "A$7,650–A$22,950" in ba["client_budget_display"]
    assert "A$7,650–A$22,950" in ba["difference_summary"]


def test_demo_login_preserves_existing_demo_projects_until_explicit_reset(client: TestClient) -> None:
    d1 = client.post("/api/v1/auth/demo-login")
    assert d1.status_code == 200, d1.text
    demo_headers1 = {"Authorization": f"Bearer {d1.json()['access_token']}"}

    # Demo user creates QuickCart project
    c_res = client.post(
        "/api/v1/projects",
        headers=demo_headers1,
        json={"title": "QuickCart Demo Saved", "client_name": "QuickCart"},
    )
    assert c_res.status_code == 201, c_res.text
    created_pid = c_res.json()["id"]

    # Logging in again via demo-login MUST NOT delete existing demo projects
    d2 = client.post("/api/v1/auth/demo-login")
    assert d2.status_code == 200, d2.text
    demo_headers2 = {"Authorization": f"Bearer {d2.json()['access_token']}"}
    dash_after_relogin = client.get("/api/v1/dashboard/client", headers=demo_headers2).json()
    assert dash_after_relogin["total_projects"] == 1
    assert dash_after_relogin["projects"][0]["id"] == created_pid

    # Explicit Reset Demo is the only path that clears demo projects back to 0
    rst = client.post("/api/v1/auth/demo-reset", headers=demo_headers2)
    assert rst.status_code == 200, rst.text
    assert rst.json()["deleted_projects"] == 1
    dash_after_reset = client.get("/api/v1/dashboard/client", headers=demo_headers2).json()
    assert dash_after_reset["total_projects"] == 0


def test_multi_action_sentences_split_safely_and_preserve_source_quotes() -> None:
    from app.services.nlp.rule_engine import RuleEngine

    engine = RuleEngine()
    res = engine.analyze(
        raw_text=QUICKCART_REQUEST,
        project_title="QuickCart Shopping App",
        target_timeline="8 weeks",
        budget_range="$15,000 - $30,000",
    )
    explicit_reqs = [r for r in res.requirements if r.source == "client_explicit"]
    # QuickCart's 3 multi-action sentences should split cleanly into >= 8 atomic requirements
    assert len(explicit_reqs) >= 8
    titles = [r.title.lower() for r in explicit_reqs]
    assert any("sign up or log in" in t for t in titles)
    assert any("browse products by category and search filters" in t for t in titles)
    assert any("add items to a cart or wishlist" in t for t in titles)
    assert any("place orders" in t for t in titles)
    assert any("pay online or by cash on delivery" in t for t in titles)
    assert any("receive order status updates" in t for t in titles)
    assert any("track deliveries" in t for t in titles)
    assert any("manage addresses, returns, or cancellations" in t for t in titles)
    assert any("manage products, prices, discounts, inventory and order statuses" in t for t in titles)
    assert any("see basic sales reports" in t for t in titles)

    # Every split requirement must preserve its original sentence source quote & span
    for r in explicit_reqs:
        assert r.source_statement.strip(), f"Missing source_statement on {r.title}"
        assert r.source_start >= 0 and r.source_end > r.source_start
        assert QUICKCART_REQUEST[r.source_start:r.source_end] == r.source_statement

    # Education check: multi-action sentence splits cleanly too without breaking object lists
    edu = engine.analyze(
        raw_text="Students should browse courses, download syllabus materials, and submit graded quizzes.",
        explicit_domain="Education and EdTech",
        project_title="Campus Hub",
    )
    edu_explicit = [r for r in edu.requirements if r.source == "client_explicit"]
    assert len(edu_explicit) == 3
    for r in edu_explicit:
        assert r.source_statement.startswith("Students should browse courses")






