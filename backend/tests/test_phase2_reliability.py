import io
import uuid

from fastapi.testclient import TestClient

from app.services.nlp.rule_engine import RuleEngine


QUICKCART_REQUEST = (
    "QuickCart should let customers sign up or log in, browse products by category and "
    "search filters, add items to a cart or wishlist, place orders, and pay online or by "
    "cash on delivery. Customers should receive order status updates, track deliveries, "
    "and manage addresses, returns, or cancellations. Store staff and admins need a "
    "dashboard to manage products, prices, discounts, inventory and order statuses, and "
    "see basic sales reports."
)


def _register_and_auth(client: TestClient, prefix: str = "rel") -> dict[str, str]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": "Reliability Tester",
            "password": "Password123!",
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_empty_short_whitespace_and_nonsense_inputs_never_crash_or_create_confirmed_reqs(
    client: TestClient,
) -> None:
    headers = _register_and_auth(client, "empty_short")

    # Whitespace / punctuation-only project title rejected cleanly
    assert client.post("/api/v1/projects", headers=headers, json={"title": "   "}).status_code == 422
    assert client.post("/api/v1/projects", headers=headers, json={"title": "!!"}).status_code == 422

    proj = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "Reliability Check App"},
    ).json()
    pid = proj["id"]

    # Empty, whitespace-only (>=15 spaces), and very short inputs rejected with 422
    for bad_text in ("", "   ", "               ", "hi", "too short"):
        r = client.post(
            f"/api/v1/projects/{pid}/requests",
            headers=headers,
            json={"raw_text": bad_text},
        )
        assert r.status_code == 422, f"Expected 422 for {bad_text!r}, got {r.status_code}"

    # Gibberish / nonsense text rejected with 400 and NEVER creates confirmed requirements
    for nonsense in (
        "asdfqwer zxcv 12345 !!!",
        "qwertyuiop asdfghjkl zxcvbnm",
        "lorem ipsum dolor sit amet placeholder",
    ):
        rn = client.post(
            f"/api/v1/projects/{pid}/requests",
            headers=headers,
            json={"raw_text": nonsense},
        )
        assert rn.status_code == 400, f"Expected 400 for nonsense {nonsense!r}, got {rn.status_code}"
        re_out = RuleEngine().analyze(nonsense, project_title="Test")
        assert not [x for x in re_out.requirements if x.source == "client_explicit"]

    detail = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
    assert detail["requests"] == []
    assert detail["requirements"] == []

    # PDF export on an empty project must still succeed cleanly without crashing
    empty_pdf = client.get(f"/api/v1/projects/{pid}/brief/pdf", headers=headers)
    assert empty_pdf.status_code == 200
    assert empty_pdf.content.startswith(b"%PDF")


def test_double_submit_and_double_approve_prevent_duplicates(client: TestClient) -> None:
    headers = _register_and_auth(client, "double_click")
    proj = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "QuickCart Shopping App", "client_name": "QuickCart"},
    ).json()
    pid = proj["id"]

    payload = {
        "raw_text": QUICKCART_REQUEST,
        "target_timeline": "3333",
        "budget_range": "Standard (A$Mid-tier)",
    }
    r1 = client.post(f"/api/v1/projects/{pid}/requests", headers=headers, json=payload)
    r2 = client.post(f"/api/v1/projects/{pid}/requests", headers=headers, json=payload)
    assert r1.status_code == 200
    assert r2.status_code == 200

    detail = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
    req_titles = [r["title"].lower() for r in detail["requirements"]]
    assert len(req_titles) == len(set(req_titles)), "Duplicate requirement titles created on double submit"
    q_texts = [q["question_text"].lower() for q in detail["clarifications"]]
    assert len(q_texts) == len(set(q_texts)), "Duplicate questions created on double submit"

    # Double-answering a clarification must not create duplicate deliverables
    q0 = detail["clarifications"][0]
    a1 = client.post(
        f"/api/v1/projects/{pid}/clarifications/{q0['id']}/answer",
        headers=headers,
        json={"selected_option": q0["options"][0] if q0.get("options") else "Confirmed"},
    )
    a2 = client.post(
        f"/api/v1/projects/{pid}/clarifications/{q0['id']}/answer",
        headers=headers,
        json={"selected_option": q0["options"][0] if q0.get("options") else "Confirmed"},
    )
    assert a1.status_code == 200 and a2.status_code == 200
    after_ans = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
    if q0.get("requirement_id"):
        delivs_for_q = [d for d in after_ans["deliverables"] if d.get("requirement_id") == q0["requirement_id"]]
        assert len(delivs_for_q) <= 1

    # Double-clicking Approve Scope within 3 seconds must be idempotent (version only bumps once)
    ap1 = client.post(
        f"/api/v1/projects/{pid}/brief/approve",
        headers=headers,
        json={"acknowledged_unresolved": True, "approval_notes": "First click"},
    )
    ap2 = client.post(
        f"/api/v1/projects/{pid}/brief/approve",
        headers=headers,
        json={"acknowledged_unresolved": True, "approval_notes": "Duplicate second click"},
    )
    assert ap1.status_code == 200 and ap2.status_code == 200
    assert ap1.json()["version"] == ap2.json()["version"]

    # Export full QuickCart PDF and verify text contains no crashes and preserves clean state
    pdf = client.get(f"/api/v1/projects/{pid}/brief/pdf", headers=headers)
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF")
    import pypdfium2 as pdfium

    doc = pdfium.PdfDocument(io.BytesIO(pdf.content))
    full_pdf_text = "\n".join(doc[i].get_textpage().get_text_range() for i in range(len(doc)))
    assert "QuickCart Shopping App" in full_pdf_text
    assert "A$7,650" in full_pdf_text


def test_another_user_cannot_access_or_mutate_any_project_route(client: TestClient) -> None:
    owner_headers = _register_and_auth(client, "owner_iso")
    stranger_headers = _register_and_auth(client, "stranger_iso")

    proj = client.post(
        "/api/v1/projects",
        headers=owner_headers,
        json={"title": "Private Clinical System", "domain": "Healthcare and Hospitals"},
    ).json()
    pid = proj["id"]
    client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=owner_headers,
        json={"raw_text": "Patients book visits and doctors review medical records securely."},
    )
    detail = client.get(f"/api/v1/projects/{pid}", headers=owner_headers).json()
    q_id = detail["clarifications"][0]["id"]

    # Stranger attempting to open any URL/endpoint for pid MUST receive 403
    assert client.get(f"/api/v1/projects/{pid}", headers=stranger_headers).status_code == 403
    assert client.patch(f"/api/v1/projects/{pid}", headers=stranger_headers, json={"title": "Hacked"}).status_code == 403
    assert client.post(f"/api/v1/projects/{pid}/requests", headers=stranger_headers, json={"raw_text": QUICKCART_REQUEST}).status_code == 403
    assert client.get(f"/api/v1/projects/{pid}/brief", headers=stranger_headers).status_code == 403
    assert client.get(f"/api/v1/projects/{pid}/brief/pdf", headers=stranger_headers).status_code == 403
    assert client.post(f"/api/v1/projects/{pid}/clarifications/{q_id}/answer", headers=stranger_headers, json={"answer_text": "Bypass"}).status_code == 403
    assert client.get(f"/api/v1/projects/{pid}/technical-workspace", headers=stranger_headers).status_code == 403
    assert client.get(f"/api/v1/projects/{pid}/handover-package", headers=stranger_headers).status_code == 403
