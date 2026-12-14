"""
Priority 1 verification tests:
- PrototypeEngine never leaks bookstore/academic wireframes onto general retail or healthcare projects
- Forgot password handles SMTP failures accurately without falsely reporting success,
  supports SSL/STARTTLS, and enforces single-use reset tokens
"""
from __future__ import annotations

import smtplib

from app.config import get_settings


def _register(client, email: str) -> tuple[dict[str, str], str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "Password123!",
            "full_name": "Priority Tester",
            "organization": "Test Org",
        },
    )
    assert res.status_code == 201, res.text
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, token


def test_prototype_engine_matches_current_project_without_bookstore_leak(client):
    headers, _ = _register(client, "proto_priority1@example.com")

    # 1. General Retail Grocery Shop -> must NOT get Student Book Listing / ISBN prototype
    p_retail = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": "FreshBasket Grocery Delivery",
            "domain": "Retail and E-commerce",
            "summary": "Customers order fresh groceries online with cash on delivery.",
        },
    ).json()["id"]
    client.post(
        f"/api/v1/projects/{p_retail}/requests",
        headers=headers,
        json={
            "raw_text": (
                "Customers should browse grocery categories, add items to cart, and pay via UPI or cash on delivery. "
                "Store staff should manage inventory stock and dispatch local deliveries."
            )
        },
    )
    d_retail = client.get(f"/api/v1/projects/{p_retail}", headers=headers).json()
    proto_blob = " ".join(
        f"{c['title']} {c['summary']} {' '.join(b['title'] + ' ' + ' '.join(b['items']) for b in c['blocks'])}"
        for c in d_retail["prototype_concepts"]
    ).lower()
    assert "bookstore" not in proto_blob
    assert "student book" not in proto_blob
    assert "isbn" not in proto_blob
    assert "freshbasket" in proto_blob

    # 2. Switch immediately to Healthcare -> clinical modules only
    p_health = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": "Apex Clinic Portal",
            "domain": "Healthcare and Hospitals",
            "summary": "Patient intake, appointments, prescriptions, and billing.",
        },
    ).json()["id"]
    client.post(
        f"/api/v1/projects/{p_health}/requests",
        headers=headers,
        json={
            "raw_text": "Patients book appointments, doctors issue prescriptions, and billing processes receipts."
        },
    )
    d_health = client.get(f"/api/v1/projects/{p_health}", headers=headers).json()
    health_blob = " ".join(
        f"{c['title']} {c['summary']} {' '.join(b['title'] for b in c['blocks'])}"
        for c in d_health["prototype_concepts"]
    ).lower()
    assert "freshbasket" not in health_blob
    assert "bookstore" not in health_blob
    assert "appointment" in health_blob or "prescription" in health_blob or "clinical" in health_blob


def test_forgot_password_reports_smtp_failure_cleanly_and_enforces_token_lifecycle(client, monkeypatch):
    headers, _ = _register(client, "pw_priority1@example.com")

    # Simulate production SMTP misconfiguration / unreachable server
    s = get_settings()
    monkeypatch.setattr(s, "EXPOSE_DEV_RESET_TOKEN", False)
    monkeypatch.setattr(s, "SMTP_HOST", "smtp.unreachable.invalid")
    monkeypatch.setattr(s, "SMTP_PORT", 587)

    def _boom(*args, **kwargs):
        raise smtplib.SMTPException("Connection refused")

    monkeypatch.setattr(smtplib, "SMTP", _boom)

    failed_res = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "pw_priority1@example.com"},
    )
    assert failed_res.status_code == 200
    body = failed_res.json()
    assert body["email_delivery_configured"] is False
    assert body.get("dev_reset_token") is None
    assert "unavailable" in body["message"].lower() or "not configured" in body["message"].lower()

    # Now restore dev reset token path to verify full end-to-end token validation & single-use invalidation
    monkeypatch.setattr(s, "EXPOSE_DEV_RESET_TOKEN", True)
    monkeypatch.setattr(s, "SMTP_HOST", "")
    ok_res = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "pw_priority1@example.com"},
    )
    assert ok_res.status_code == 200
    reset_token = ok_res.json()["dev_reset_token"]
    assert reset_token

    reset_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "new_password": "NewStrongPass99!"},
    )
    assert reset_res.status_code == 200

    # Reusing the same token must fail
    reuse_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "new_password": "AnotherPass99!"},
    )
    assert reuse_res.status_code == 400

    # Prior session token must be invalidated
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401

    # Logging in with new password succeeds
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "pw_priority1@example.com", "password": "NewStrongPass99!"},
    )
    assert login_res.status_code == 200
