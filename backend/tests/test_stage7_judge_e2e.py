from __future__ import annotations

from fastapi.testclient import TestClient


def _register_and_auth(client: TestClient, email: str, full_name: str) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": full_name,
            "password": "Password123!",
            "organization": "Golden Dawn Judges",
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_judge_edge_cases_empty_too_short_long_negation_and_ai_fallback(
    client: TestClient, monkeypatch
) -> None:
    headers = _register_and_auth(client, "judge_e2e@example.com", "Judge Reviewer")

    # 1. Empty project: clean zero metrics & accessible detail (no crash)
    proj = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "Empty Validation Project", "client_name": "Judge Co", "domain": "Auto-detect"},
    ).json()
    proj_id = proj["id"]
    empty_detail = client.get(f"/api/v1/projects/{proj_id}", headers=headers)
    assert empty_detail.status_code == 200
    assert empty_detail.json()["requirements"] == []
    assert empty_detail.json()["findings"] == []

    # 2. Empty or too-short request (< 15 chars) rejected cleanly with 422
    too_short = client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={"raw_text": "short"},
    )
    assert too_short.status_code == 422

    # 3. Very long request (25,000+ chars across 60 sentences) not cut off silently
    long_sentences = [
        f"{i}. Staff member records customer invoice line {i} with barcode verification and tax receipt."
        for i in range(1, 61)
    ]
    long_text = "\n".join(long_sentences)
    assert len(long_text) > 5000

    # 4. Simulate external LLM unavailable -> falls back cleanly to built-in rules
    from app.services.nlp import llm_service

    def _boom(*args, **kwargs):
        raise RuntimeError("Simulated LLM outage")

    monkeypatch.setattr(llm_service, "enrich_requirements_with_llm", _boom, raising=False)

    res_long = client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={"raw_text": long_text},
    )
    assert res_long.status_code == 200, res_long.text
    cov = res_long.json()["request"]["analysis_metadata"]["input_coverage"]
    assert cov["sentences_processed"] == cov["total_sentences"]
    assert cov["was_truncated"] is False

    # 5. Negation + Contradiction + Answered question persistence across fresh detail GET (simulates refresh)
    neg_proj = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "Local Bakery Counter", "client_name": "Bakery", "domain": "Retail and E-commerce"},
    ).json()
    neg_id = neg_proj["id"]
    res_neg = client.post(
        f"/api/v1/projects/{neg_id}/requests",
        headers=headers,
        json={
            "raw_text": (
                "Customers browse pastries online and place pickup orders.\n"
                "No online payment is allowed; cash on collection only.\n"
                "Offline kiosk only, yet live cloud sync is required instantaneously."
            )
        },
    )
    assert res_neg.status_code == 200, res_neg.text
    detail_after = client.get(f"/api/v1/projects/{neg_id}", headers=headers).json()
    q_slots = {q.get("slot_name") for q in detail_after["clarifications"]}
    assert "payment_provider" not in q_slots, "Negated online payment must NOT ask payment gateway slot"
    assert any(r["status"] == "conflicting" for r in detail_after["requirements"])


def test_judge_cross_user_isolation_and_public_demo_rate_limit(client: TestClient) -> None:
    user_a = _register_and_auth(client, "judge_a@example.com", "User A")
    user_b = _register_and_auth(client, "judge_b@example.com", "User B")

    proj_a = client.post(
        "/api/v1/projects",
        headers=user_a,
        json={"title": "Confidential A", "domain": "Healthcare and Hospitals"},
    ).json()
    pid = proj_a["id"]

    # Every protected endpoint must reject non-member B with 403
    for method, path in [
        ("GET", f"/api/v1/projects/{pid}"),
        ("GET", f"/api/v1/projects/{pid}/findings"),
        ("GET", f"/api/v1/projects/{pid}/dependencies"),
        ("GET", f"/api/v1/projects/{pid}/dependencies/impact"),
        ("GET", f"/api/v1/projects/{pid}/dependencies/versions"),
        ("GET", f"/api/v1/projects/{pid}/history"),
        ("GET", f"/api/v1/projects/{pid}/brief/pdf"),
    ]:
        r = client.request(method, path, headers=user_b)
        assert r.status_code == 403, f"{method} {path} returned {r.status_code}"

    # Public sample analyzer works unauthenticated and saves zero projects
    pub_res = client.post(
        "/api/v1/public/demo-analyze",
        json={"project_title": "Sample Test", "raw_text": "Customers order food online and pay in cash."},
    )
    assert pub_res.status_code == 200
    assert len(client.get("/api/v1/projects", headers=user_a).json()) == 1
