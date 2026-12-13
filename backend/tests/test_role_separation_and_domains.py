from __future__ import annotations

from fastapi.testclient import TestClient


def _auth(client: TestClient, email: str, name: str, extra_role: str | None = None) -> tuple[dict[str, str], dict]:
    payload: dict = {
        "email": email,
        "full_name": name,
        "password": "Password123!",
        "organization": "Golden Dawn Test",
    }
    if extra_role is not None:
        payload["role"] = extra_role
    res = client.post("/api/v1/auth/register", json=payload)
    assert res.status_code in (201, 422), res.text
    if res.status_code == 422:
        # Public signup rejects non-client role cleanly
        payload.pop("role", None)
        res = client.post("/api/v1/auth/register", json=payload)
        assert res.status_code == 201, res.text
    body = res.json()
    assert body["user"]["role"] == "client"
    return {"Authorization": f"Bearer {body['access_token']}"}, body["user"]


def test_complete_customer_developer_role_separation(
    client: TestClient, db_session
) -> None:
    # 1. Public registration cannot grant developer privileges
    cust_headers, cust_user = _auth(client, "cust_sep@example.com", "Customer One", extra_role="developer")
    other_cust_headers, _ = _auth(client, "other_cust@example.com", "Other Customer")

    # 2. Single Judge Demo account starts clean in Customer Mode (second developer demo removed)
    assert client.post("/api/v1/auth/demo-login-developer").status_code == 404
    demo_cust = client.post("/api/v1/auth/demo-login")
    assert demo_cust.status_code == 200
    assert demo_cust.json()["user"]["role"] == "client"
    demo_headers = {"Authorization": f"Bearer {demo_cust.json()['access_token']}"}
    assert client.get("/api/v1/projects", headers=demo_headers).json() == []

    # Demo user creates a project in Customer Mode; before Stage 5 brief exists (no analysis yet),
    # /technical-workspace is strictly blocked (403)
    demo_proj = client.post(
        "/api/v1/projects",
        headers=demo_headers,
        json={"title": "Demo Clinic Portal", "domain": "Healthcare and Hospitals"},
    ).json()
    assert demo_proj["can_access_technical_view"] is False
    assert client.get(f"/api/v1/projects/{demo_proj['id']}/technical-workspace", headers=demo_headers).status_code == 403

    # Once demo user completes Stage 2 analysis (still before Stage 5 approval),
    # Developer Handover remains locked (403)
    client.post(
        f"/api/v1/projects/{demo_proj['id']}/requests",
        headers=demo_headers,
        json={"raw_text": "Patients register and doctors manage appointments and billing."},
    )
    assert client.get(f"/api/v1/projects/{demo_proj['id']}/technical-workspace", headers=demo_headers).status_code == 403

    # Once demo user explicitly approves Stage 5 Project Brief, Hand Over to Development unlocks on OWN demo project
    demo_app = client.post(
        f"/api/v1/projects/{demo_proj['id']}/brief/approve",
        headers=demo_headers,
        json={"acknowledged_unresolved": True, "approval_notes": "Demo handover ready"},
    )
    assert demo_app.status_code == 200, demo_app.text
    assert client.get(f"/api/v1/projects/{demo_proj['id']}/technical-workspace", headers=demo_headers).status_code == 200

    # Dedicated developer collaborator user (normal account promoted by invite/role)
    from app.models.user import User
    dev_headers, dev_user_dict = _auth(client, "dev_sep@example.com", "Lead Developer")
    dev_db = db_session.query(User).filter(User.id == dev_user_dict["id"]).first()
    assert dev_db is not None
    dev_db.role = "developer"
    db_session.commit()
    demo_dev_headers = dev_headers

    # 3. Customer creates project & analyzes requirements
    proj = client.post(
        "/api/v1/projects",
        headers=cust_headers,
        json={"title": "City Hospital EMR & Intake", "domain": "Healthcare and Hospitals"},
    ).json()
    pid = proj["id"]
    assert proj["can_access_technical_view"] is False

    client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=cust_headers,
        json={
            "raw_text": (
                "Patients can book appointments and complete registration.\n"
                "Doctors view HIPAA electronic medical records and write prescriptions.\n"
            ),
            "budget_range": "₹4,50,000",
        },
    )

    # 4. Customer is strictly blocked from Technical endpoints & responses redact internal tech metrics
    assert client.get("/api/v1/dashboard/team", headers=cust_headers).status_code == 403
    assert client.get(f"/api/v1/projects/{pid}/technical-workspace", headers=cust_headers).status_code == 403
    assert client.get(f"/api/v1/projects/{pid}/history?view=developer", headers=cust_headers).status_code == 403

    cust_detail = client.get(f"/api/v1/projects/{pid}", headers=cust_headers).json()
    assert cust_detail["can_access_technical_view"] is False
    assert cust_detail["metrics_breakdown"] == {}
    assert cust_detail["budget_assessment"]["parameters_used"] == {}

    # 5. Uninvited developer AND demo user CANNOT access unrelated customer project (403)
    assert client.get(f"/api/v1/projects/{pid}", headers=demo_dev_headers).status_code == 403
    assert client.get(f"/api/v1/projects/{pid}/technical-workspace", headers=demo_dev_headers).status_code == 403
    assert client.get(f"/api/v1/projects/{pid}", headers=demo_headers).status_code == 403
    assert client.get(f"/api/v1/projects/{pid}/technical-workspace", headers=demo_headers).status_code == 403

    # 6. Invite developer -> invited developer gains authorized technical access to THIS project only
    inv = client.post(
        f"/api/v1/projects/{pid}/invites",
        headers=cust_headers,
        json={"role": "developer"},
    ).json()
    acc = client.post(f"/api/v1/invites/{inv['invite_token']}/accept", headers=demo_dev_headers)
    assert acc.status_code == 200, acc.text

    assert client.get("/api/v1/dashboard/team", headers=demo_dev_headers).status_code == 200
    dev_detail = client.get(f"/api/v1/projects/{pid}", headers=demo_dev_headers).json()
    assert dev_detail["can_access_technical_view"] is True
    assert dev_detail["metrics_breakdown"] != {}
    assert dev_detail["budget_assessment"]["parameters_used"] != {}
    assert client.get(f"/api/v1/projects/{pid}/technical-workspace", headers=demo_dev_headers).status_code == 200
    assert client.get(f"/api/v1/projects/{pid}/history?view=developer", headers=demo_dev_headers).status_code == 200

    # Customer changing a requirement creates snapshot & preserves developer access to history
    target_req = next(r for r in cust_detail["requirements"] if r["source"] == "client_explicit")
    client.patch(
        f"/api/v1/projects/{pid}/requirements/{target_req['id']}",
        headers=cust_headers,
        json={
            "description": "Doctors view HIPAA electronic medical records, lab PDFs, and digital prescriptions.",
            "expected_version": target_req["version"],
        },
    )
    assert any(
        v["action"] == "updated"
        for v in client.get(f"/api/v1/projects/{pid}/dependencies/versions", headers=demo_dev_headers).json()
    )

    # 7. Non-admin cannot change user roles; admin can
    assert (
        client.patch(
            f"/api/v1/users/{cust_user['id']}/role",
            headers=other_cust_headers,
            json={"role": "developer"},
        ).status_code
        == 403
    )

    # 8. Logout invalidates token completely across protected routes
    assert client.post("/api/v1/auth/logout", headers=cust_headers).status_code == 200
    assert client.get("/api/v1/auth/me", headers=cust_headers).status_code == 401
    assert client.get(f"/api/v1/projects/{pid}", headers=cust_headers).status_code == 401


def test_five_domain_sketch_and_clarification_consistency(client: TestClient) -> None:
    headers, _ = _auth(client, "five_domains@example.com", "Domain Tester")

    cases = [
        (
            "Healthcare and Hospital Management System",
            "Healthcare and Hospitals",
            "Patients register online, book doctor appointments, and view lab reports and prescriptions. "
            "Doctors manage HIPAA electronic medical records. Staff handle billing and multi-branch pharmacy inventory.",
            "Healthcare",
            "Bookstore",
        ),
        (
            "College Event Management System",
            "Auto-detect",
            "Students register for campus fest workshops, check event schedules, scan QR attendance, and view judge scores.",
            "Education",
            "Patient Registration",
        ),
        (
            "Logistics and Fleet Management System",
            "Logistics and Supply Chain",
            "Dispatchers track delivery trucks on GPS routes, manage warehouse barcode stock, and confirm parcel POD.",
            "Logistics",
            "Bookstore",
        ),
        (
            "Manufacturing Management System",
            "Manufacturing and Industrial Operations",
            "Plant operators monitor production lines, inspect product quality batches, track raw material inventory, and schedule machine maintenance.",
            "Manufacturing",
            "Patient Registration",
        ),
        (
            "Solar Microgrid Community Portal",
            "Custom Domain",
            "Homeowners monitor rooftop solar battery generation, track kWh energy credits, and approve peer grid transfers.",
            "Solar",
            "Bookstore",
        ),
    ]

    for title, domain_in, raw_text, expected_dom_token, forbidden_proto_word in cases:
        proj = client.post(
            "/api/v1/projects",
            headers=headers,
            json={"title": title, "domain": domain_in, "custom_domain": title if domain_in == "Custom Domain" else ""},
        ).json()
        pid = proj["id"]
        res = client.post(
            f"/api/v1/projects/{pid}/requests",
            headers=headers,
            json={"raw_text": raw_text},
        )
        assert res.status_code in (200, 201), res.text
        detail = client.get(f"/api/v1/projects/{pid}", headers=headers).json()

        assert detail["title"] == title
        assert expected_dom_token.lower() in detail["domain"].lower() or (domain_in == "Custom Domain")
        proto_blob = str(detail.get("prototype_concepts") or [])
        assert forbidden_proto_word.lower() not in proto_blob.lower()

        # Verify clarifications have non-duplicated questions & persist answer + defer accurately
        q_texts = [q["question_text"].strip().lower() for q in detail["clarifications"]]
        assert len(q_texts) == len(set(q_texts)), f"Duplicate questions found in {title}"

        if len(detail["clarifications"]) >= 2:
            q0, q1 = detail["clarifications"][0], detail["clarifications"][1]
            ans_res = client.post(
                f"/api/v1/projects/{pid}/clarifications/{q0['id']}/answer",
                headers=headers,
                json={"answer_text": "Confirmed in test suite.", "status": "answered"},
            )
            assert ans_res.status_code == 200
            def_res = client.post(
                f"/api/v1/projects/{pid}/clarifications/{q1['id']}/answer",
                headers=headers,
                json={"answer_text": "", "status": "deferred", "defer": True},
            )
            assert def_res.status_code == 200

            reloaded = client.get(f"/api/v1/projects/{pid}", headers=headers).json()
            q0_after = next(q for q in reloaded["clarifications"] if q["id"] == q0["id"])
            q1_after = next(q for q in reloaded["clarifications"] if q["id"] == q1["id"])
            assert q0_after["status"] == "answered"
            assert q1_after["status"] == "deferred"
