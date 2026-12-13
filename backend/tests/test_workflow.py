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

    # 1. Stage 1: Create project -> lands on Stage 2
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
    proj_data = proj_res.json()
    project_id = proj_data["id"]
    assert proj_data["workflow_stage"] == 2
    assert 1 in proj_data["completed_stages"]
    assert proj_data["max_unlocked_stage"] == 2

    # 2. Stage 2: Submit vague/incomplete project request -> advances to Stage 3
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
    assert analysis_data["project"]["domain"] == "Retail and E-commerce"
    assert analysis_data["project"]["workflow_stage"] == 3
    assert analysis_data["questions_generated"] >= 1
    assert analysis_data["certainty_score"] < 100

    # Cannot skip directly to Stage 5 before resolving or deferring Stage 4 questions
    locked_res = client.patch(
        f"/api/v1/projects/{project_id}/workflow",
        headers=headers,
        json={"target_stage": 5},
    )
    assert locked_res.status_code == 400

    # 3. Stage 4: Answer first clarification question & explicitly defer remaining questions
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

    # Defer remaining open questions explicitly
    defer_res = client.post(
        f"/api/v1/projects/{project_id}/clarifications/defer-remaining",
        headers=headers,
    )
    assert defer_res.status_code == 200

    updated_detail = client.get(f"/api/v1/projects/{project_id}", headers=headers).json()
    assert updated_detail["pending_questions_count"] == 0
    assert updated_detail["deferred_questions_count"] >= 1
    assert 4 not in updated_detail["completed_stages"]
    assert updated_detail["max_unlocked_stage"] >= 5

    # 4. Stage 5: Toggle/confirm deliverable & confirm deliverables checklist review -> unlocks Stage 6
    delivs = updated_detail["deliverables"]
    assert len(delivs) >= 1
    deliv_res = client.patch(
        f"/api/v1/projects/{project_id}/deliverables/{delivs[0]['id']}",
        headers=headers,
        json={"is_completed": True, "is_confirmed": True},
    )
    assert deliv_res.status_code == 200
    assert deliv_res.json()["is_confirmed"] is True

    confirm_delivs = client.post(
        f"/api/v1/projects/{project_id}/deliverables/confirm-review",
        headers=headers,
    )
    assert confirm_delivs.status_code == 200
    assert confirm_delivs.json()["deliverables_confirmed"] is True
    assert 5 in confirm_delivs.json()["completed_stages"]

    # 5. Stage 6: Edit project brief & verify no-op save does NOT increment version
    brief_res = client.patch(
        f"/api/v1/projects/{project_id}/brief",
        headers=headers,
        json={"executive_summary": "Updated executive summary approved by Acme Retail."},
    )
    assert brief_res.status_code == 200
    v_after_edit = brief_res.json()["version"]
    assert "Acme Retail" in brief_res.json()["executive_summary"]

    noop_res = client.patch(
        f"/api/v1/projects/{project_id}/brief",
        headers=headers,
        json={
            "executive_summary": "Updated executive summary approved by Acme Retail.",
            "is_autosave": True,
        },
    )
    assert noop_res.status_code == 200
    assert noop_res.json()["version"] == v_after_edit

    review_res = client.patch(
        f"/api/v1/projects/{project_id}/brief",
        headers=headers,
        json={"mark_reviewed": True},
    )
    assert review_res.status_code == 200

    # 6. Stage 7: Final review state persisted, Back/Continue works, and PDF export succeeds
    final_detail = client.get(f"/api/v1/projects/{project_id}", headers=headers).json()
    assert final_detail["workflow_stage"] == 7
    assert 6 in final_detail["completed_stages"]
    assert 7 in final_detail["completed_stages"]
    assert final_detail["deferred_questions_count"] >= 1
    assert any(q["status"] == "deferred" for q in final_detail["clarifications"])

    # Back navigation to completed Stage 3 and forward again to Stage 7
    back_res = client.patch(
        f"/api/v1/projects/{project_id}/workflow",
        headers=headers,
        json={"target_stage": 3},
    )
    assert back_res.status_code == 200
    assert back_res.json()["workflow_stage"] == 3

    forward_res = client.patch(
        f"/api/v1/projects/{project_id}/workflow",
        headers=headers,
        json={"target_stage": 7},
    )
    assert forward_res.status_code == 200
    assert forward_res.json()["workflow_stage"] == 7

    # Fresh login restores workflow stage, brief edits, and unresolved questions
    relogin = client.post(
        "/api/v1/auth/login",
        json={"email": "workflow@acme.io", "password": "Password123"},
    )
    assert relogin.status_code == 200
    fresh_headers = {"Authorization": f"Bearer {relogin.json()['access_token']}"}
    restored = client.get(f"/api/v1/projects/{project_id}", headers=fresh_headers).json()
    assert restored["workflow_stage"] == 7
    assert "Acme Retail" in restored["brief"]["executive_summary"]
    assert restored["deferred_questions_count"] >= 1

    pdf_res = client.get(f"/api/v1/projects/{project_id}/brief/pdf", headers=fresh_headers)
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

    # Normal user creates a private project that must stay isolated from demo reset
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "normal_isolated@example.com",
            "full_name": "Normal User",
            "password": "Password123!",
            "organization": "Private Co",
        },
    )
    assert reg_res.status_code == 201
    norm_headers = {"Authorization": f"Bearer {reg_res.json()['access_token']}"}
    assert (
        client.post(
            "/api/v1/projects",
            headers=norm_headers,
            json={"title": "Normal Private Project", "domain": "Retail and E-commerce"},
        ).status_code
        == 201
    )

    # Demo account starts completely clean with 0 pre-created projects
    login_res = client.post("/api/v1/auth/demo-login")
    assert login_res.status_code == 200, login_res.text
    token = login_res.json()["access_token"]
    demo_headers = {"Authorization": f"Bearer {token}"}

    dash_clean = client.get("/api/v1/dashboard/client", headers=demo_headers).json()
    assert dash_clean["total_projects"] == 0

    # Demo user creates a brand new project and analyzes a request using identical backend logic
    created = client.post(
        "/api/v1/projects",
        headers=demo_headers,
        json={"title": "Demo Clinic App", "domain": "Healthcare and Hospitals"},
    )
    assert created.status_code == 201
    assert client.get("/api/v1/dashboard/client", headers=demo_headers).json()["total_projects"] == 1

    # Demo reset returns demo workspace to clean 0-project state without touching normal users
    rst = client.post("/api/v1/auth/demo-reset", headers=demo_headers)
    assert rst.status_code == 200
    assert client.get("/api/v1/dashboard/client", headers=demo_headers).json()["total_projects"] == 0
    assert client.get("/api/v1/dashboard/client", headers=norm_headers).json()["total_projects"] == 1
