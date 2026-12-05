from fastapi.testclient import TestClient


def test_full_scoping_workflow_and_pdf_export(client: TestClient) -> None:
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "workflow@acme.io",
            "full_name": "Elena Vance",
            "password": "Password123",
            "role": "client",
            "organization": "Acme Retail",
        },
    )
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Create project
    proj_res = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": "Acme Storefront & Inventory Hub",
            "client_name": "Acme Retail",
            "domain": "Auto-detect",
            "summary": "Online store with inventory sync.",
        },
    )
    assert proj_res.status_code == 201
    project_id = proj_res.json()["id"]

    # 2. Submit vague/incomplete project request
    analysis_res = client.post(
        f"/api/v1/projects/{project_id}/requests",
        headers=headers,
        json={
            "raw_text": (
                "We need an e-commerce store with product catalog, shopping cart, and checkout.\n"
                "Make checkout fast and user-friendly."
            ),
            "target_timeline": "8 weeks",
            "budget_range": "$35,000",
        },
    )
    assert analysis_res.status_code == 200
    analysis_data = analysis_res.json()
    assert analysis_data["project"]["domain"] == "E-Commerce & Marketplace"
    assert analysis_data["questions_generated"] >= 1
    initial_score = analysis_data["certainty_score"]

    # 3. Fetch project detail & answer first clarification question
    detail = client.get(f"/api/v1/projects/{project_id}", headers=headers).json()
    pending_qs = [q for q in detail["clarifications"] if q["status"] == "pending"]
    assert len(pending_qs) >= 1

    first_q = pending_qs[0]
    ans_res = client.post(
        f"/api/v1/projects/{project_id}/clarifications/{first_q['id']}/answer",
        headers=headers,
        json={
            "selected_option": first_q["options"][0] if first_q["options"] else None,
            "answer_text": "Confirmed for Release 1 MVP.",
        },
    )
    assert ans_res.status_code == 200
    assert ans_res.json()["status"] == "answered"

    # Verify certainty score improved or stayed valid
    updated_detail = client.get(f"/api/v1/projects/{project_id}", headers=headers).json()
    assert updated_detail["certainty_score"] >= initial_score

    # 4. Toggle deliverable completion
    delivs = updated_detail["deliverables"]
    assert len(delivs) >= 1
    deliv_res = client.patch(
        f"/api/v1/projects/{project_id}/deliverables/{delivs[0]['id']}",
        headers=headers,
        json={"is_completed": True},
    )
    assert deliv_res.status_code == 200
    assert deliv_res.json()["is_completed"] is True

    # 5. Edit project brief
    brief_res = client.patch(
        f"/api/v1/projects/{project_id}/brief",
        headers=headers,
        json={"executive_summary": "Updated executive summary approved by Acme Retail."},
    )
    assert brief_res.status_code == 200
    assert "Acme Retail" in brief_res.json()["executive_summary"]

    # 6. Export PDF
    pdf_res = client.get(f"/api/v1/projects/{project_id}/brief/pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content[:4] == b"%PDF"

    # 7. Dashboard reflects project
    dash_res = client.get("/api/v1/dashboard/client", headers=headers)
    assert dash_res.status_code == 200
    assert dash_res.json()["total_projects"] == 1


def test_seed_demo_data_and_demo_login(client: TestClient, db_session) -> None:
    from app.services.seed_service import seed_demo_data

    seed_demo_data(db_session)

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "client@clarityflow.demo", "password": "ClarityDemo123!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    dash = client.get(
        "/api/v1/dashboard/client",
        headers={"Authorization": f"Bearer {token}"},
    ).json()
    assert dash["total_projects"] == 2
    assert dash["projects_requiring_clarification"] >= 1

