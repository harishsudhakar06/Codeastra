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
