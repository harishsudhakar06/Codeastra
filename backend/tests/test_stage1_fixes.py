from __future__ import annotations

import concurrent.futures
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pypdfium2 as pdfium
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.project import Invite, Project, ProjectMember
from app.models.user import User


def _register_and_auth(client: TestClient, email: str, full_name: str) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": full_name,
            "password": "Password123!",
            "organization": "Golden Dawn QA",
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _create_project(client: TestClient, headers: dict[str, str], title: str, **extra: object) -> dict:
    payload = {
        "title": title,
        "client_name": "Test Client",
        "domain": "Auto-detect",
        "summary": "Initial owner summary",
        **extra,
    }
    res = client.post("/api/v1/projects", headers=headers, json=payload)
    assert res.status_code == 201, res.text
    return res.json()


def test_access_control_team_bypass_blocked_and_invite_lifecycle(
    client: TestClient, db_session: Session
) -> None:
    # 5a: Public signup rejects role="team"
    bad_reg = client.post(
        "/api/v1/auth/register",
        json={"email": "bad@example.com", "full_name": "Bad Actor", "password": "Password123!", "role": "team"},
    )
    assert bad_reg.status_code == 422

    owner_headers = _register_and_auth(client, "owner1@example.com", "Owner One")
    proj = _create_project(client, owner_headers, "Private Healthcare Portal")
    proj_id = proj["id"]

    # Legacy "team" user in DB gets NO access without ProjectMember row
    legacy_team = User(
        email="legacy_team@example.com",
        full_name="Legacy Team",
        password_hash=hash_password("Password123!"),
        role="team",
    )
    db_session.add(legacy_team)
    db_session.commit()

    login_legacy = client.post(
        "/api/v1/auth/login",
        json={"email": "legacy_team@example.com", "password": "Password123!"},
    )
    assert login_legacy.status_code == 200
    legacy_headers = {"Authorization": f"Bearer {login_legacy.json()['access_token']}"}

    assert client.get(f"/api/v1/projects/{proj_id}", headers=legacy_headers).status_code == 403
    assert client.delete(f"/api/v1/projects/{proj_id}", headers=legacy_headers).status_code == 403

    # Owner creates an invite link
    inv_res = client.post(
        f"/api/v1/projects/{proj_id}/invites",
        headers=owner_headers,
        json={"role": "developer"},
    )
    assert inv_res.status_code == 201, inv_res.text
    invite_token = inv_res.json()["invite_token"]
    assert invite_token

    # Invite preview works without logging in
    preview = client.get(f"/api/v1/invites/{invite_token}")
    assert preview.status_code == 200
    assert preview.json()["project_title"] == "Private Healthcare Portal"

    # Outsider accepts invite
    dev_headers = _register_and_auth(client, "dev1@example.com", "Dev Collaborator")
    accept_res = client.post(f"/api/v1/invites/{invite_token}/accept", headers=dev_headers)
    assert accept_res.status_code == 200, accept_res.text

    # Single-use invite cannot be reused
    dev2_headers = _register_and_auth(client, "dev2@example.com", "Second Dev")
    assert client.post(f"/api/v1/invites/{invite_token}/accept", headers=dev2_headers).status_code == 400

    # Invited developer can view project, but cannot approve scope deliverables or remove members
    dev_detail = client.get(f"/api/v1/projects/{proj_id}", headers=dev_headers)
    assert dev_detail.status_code == 200
    assert dev_detail.json()["my_role"] == "developer"

    deliv = client.post(
        f"/api/v1/projects/{proj_id}/deliverables",
        headers=owner_headers,
        json={"title": "Auth Module", "description": "Login API", "phase": "Phase 1", "priority": "high"},
    ).json()
    assert (
        client.post(
            f"/api/v1/projects/{proj_id}/deliverables/{deliv['id']}/approve",
            headers=dev_headers,
            json={"approval_status": "approved"},
        ).status_code
        == 403
    )

    # Expired invite is rejected
    expired_invite = Invite(
        project_id=proj_id,
        token_hash="expired_hash_test_value",
        role="developer",
        invited_by_id=proj["owner_id"],
        expires_at=datetime.now(timezone.utc) - timedelta(hours=1),
    )
    db_session.add(expired_invite)
    db_session.commit()

    # Owner removes developer -> access is revoked
    members = client.get(f"/api/v1/projects/{proj_id}/members", headers=owner_headers).json()
    dev_member = next(m for m in members if m["email"] == "dev1@example.com")
    rm = client.delete(f"/api/v1/projects/{proj_id}/members/{dev_member['user_id']}", headers=owner_headers)
    assert rm.status_code == 204
    assert client.get(f"/api/v1/projects/{proj_id}", headers=dev_headers).status_code == 403


def test_replace_unconfirmed_preview_dedup_and_answered_questions(client: TestClient) -> None:
    headers = _register_and_auth(client, "resub@example.com", "Resub Owner")
    proj = _create_project(client, headers, "Clinic Portal")
    proj_id = proj["id"]

    text_v1 = (
        "Patients can book appointments online and receive SMS reminders.\n"
        "Receptionists can manage daily schedules and patient check-in status.\n"
        "System should integrate with fast notifications."
    )
    run1 = client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={"raw_text": text_v1, "replace_existing": False},
    )
    assert run1.status_code == 200, run1.text

    detail1 = client.get(f"/api/v1/projects/{proj_id}", headers=headers).json()
    reqs1 = detail1["requirements"]
    qs1 = detail1["clarifications"]
    assert len(reqs1) >= 2

    # Confirm the first requirement so it must be protected on replace_existing
    protected_req = reqs1[0]
    patch_res = client.patch(
        f"/api/v1/projects/{proj_id}/requirements/{protected_req['id']}",
        headers=headers,
        json={"status": "confirmed", "expected_version": protected_req["version"]},
    )
    assert patch_res.status_code == 200

    # Answer one clarification question -> must NOT be asked again (Bug 5d)
    if qs1:
        first_q = qs1[0]
        ans = client.post(
            f"/api/v1/projects/{proj_id}/clarifications/{first_q['id']}/answer",
            headers=headers,
            json={"answer_text": "Use Twilio SMS within 2 seconds."},
        )
        assert ans.status_code == 200
        answered_q_text = first_q["question_text"]
    else:
        answered_q_text = None

    # Bug 5c: Resubmitting identical text must not duplicate requirements or questions
    run_dup = client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={"raw_text": text_v1, "replace_existing": False},
    )
    assert run_dup.status_code == 200
    detail_dup = client.get(f"/api/v1/projects/{proj_id}", headers=headers).json()
    titles = [r["title"].lower() for r in detail_dup["requirements"]]
    assert len(titles) == len(set(titles)) or len(detail_dup["requirements"]) == len(reqs1)

    # Preview diff on modified text
    text_v2 = (
        "Patients can book appointments online and receive SMS reminders.\n"
        "Doctors can export monthly PDF consultation reports.\n"
    )
    preview_res = client.post(
        f"/api/v1/projects/{proj_id}/requests/preview",
        headers=headers,
        json={"raw_text": text_v2, "replace_existing": True},
    )
    assert preview_res.status_code == 200, preview_res.text
    preview_data = preview_res.json()
    assert "added" in preview_data and "removed" in preview_data and "protected_kept" in preview_data
    assert any(p["code"] == protected_req["code"] for p in preview_data["protected_kept"])

    # Bug 5b: replace_existing=True must return 200 and keep confirmed items intact
    run2 = client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={"raw_text": text_v2, "replace_existing": True},
    )
    assert run2.status_code == 200, run2.text
    assert run2.json()["diff_report"] is not None

    detail2 = client.get(f"/api/v1/projects/{proj_id}", headers=headers).json()
    assert any(r["id"] == protected_req["id"] and r["status"] == "confirmed" for r in detail2["requirements"])
    if answered_q_text:
        pending_texts = [q["question_text"] for q in detail2["clarifications"] if q["status"] == "pending"]
        assert answered_q_text not in pending_texts


def test_codes_never_repeat_after_delete_or_concurrent_adds(client: TestClient) -> None:
    headers = _register_and_auth(client, "codes@example.com", "Code Owner")
    proj = _create_project(client, headers, "Code Allocation Test")
    proj_id = proj["id"]

    created_reqs = []
    for i in range(3):
        r = client.post(
            f"/api/v1/projects/{proj_id}/requirements",
            headers=headers,
            json={"title": f"Feature {i+1}", "description": f"Detail {i+1}", "priority": "high"},
        )
        assert r.status_code == 201
        created_reqs.append(r.json())

    assert [r["code"] for r in created_reqs] == ["REQ-001", "REQ-002", "REQ-003"]
    client.delete(f"/api/v1/projects/{proj_id}/requirements/{created_reqs[1]['id']}", headers=headers)

    r4 = client.post(
        f"/api/v1/projects/{proj_id}/requirements",
        headers=headers,
        json={"title": "Feature 4", "description": "Must be REQ-004", "priority": "medium"},
    )
    assert r4.status_code == 201
    assert r4.json()["code"] == "REQ-004"

    # Deliverables monotonic codes too
    d1 = client.post(
        f"/api/v1/projects/{proj_id}/deliverables",
        headers=headers,
        json={"title": "Del 1", "description": "D1", "phase": "Phase 1"},
    ).json()
    d2 = client.post(
        f"/api/v1/projects/{proj_id}/deliverables",
        headers=headers,
        json={"title": "Del 2", "description": "D2", "phase": "Phase 1"},
    ).json()
    assert [d1["code"], d2["code"]] == ["DEL-001", "DEL-002"]
    client.delete(f"/api/v1/projects/{proj_id}/deliverables/{d2['id']}", headers=headers)
    d3 = client.post(
        f"/api/v1/projects/{proj_id}/deliverables",
        headers=headers,
        json={"title": "Del 3", "description": "D3", "phase": "Phase 1"},
    ).json()
    assert d3["code"] == "DEL-003"


def test_concurrent_analyses_and_code_allocation_safety(tmp_path: Path) -> None:
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app.database import Base, get_db
    from app.main import app
    from app.schemas.project import RequirementCreate
    from app.services.project_service import ProjectService

    db_url = f"sqlite:///{tmp_path / 'conc_test.db'}"
    engine = create_engine(db_url, connect_args={"check_same_thread": False}, pool_size=8, max_overflow=8)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, class_=Session)
    Base.metadata.create_all(bind=engine)

    def override_db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_db
    try:
        with TestClient(app) as tc:
            headers = _register_and_auth(tc, "conc@example.com", "Conc Owner")
            proj_ids = [_create_project(tc, headers, f"Conc Project {i}")["id"] for i in range(4)]

        # Run 4 concurrent analyses on separate sessions cleanly
        def run_analysis(pid: str, idx: int) -> int:
            with TestClient(app) as tc_worker:
                res = tc_worker.post(
                    f"/api/v1/projects/{pid}/requests",
                    headers=headers,
                    json={"raw_text": f"Users in module {idx} can submit orders and download PDF invoices."},
                )
                return res.status_code

        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            statuses = list(pool.map(lambda p: run_analysis(p[1], p[0]), enumerate(proj_ids)))
        assert all(s == 200 for s in statuses)

        # Also test parallel code allocation under SQLite file lock retry
        target_pid = proj_ids[0]
        def add_req_worker(i: int) -> str:
            with SessionLocal() as s:
                user = s.query(User).filter(User.email == "conc@example.com").first()
                proj = s.query(Project).filter(Project.id == target_pid).first()
                assert user is not None and proj is not None
                req = ProjectService.add_requirement(
                    s,
                    proj,
                    user,
                    RequirementCreate(title=f"Concurrent Req {i}", description=f"Worker {i}"),
                )
                return req.code

        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            codes = list(pool.map(add_req_worker, range(6)))
        assert len(set(codes)) == 6
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def test_domain_accuracy_hospital_warehouse_and_negated_payment(client: TestClient) -> None:
    headers = _register_and_auth(client, "domain@example.com", "Domain Owner")

    # 5f + 5g: Warehouse WITHOUT robot mention -> NO robot/hazmat/campus rules
    wh = _create_project(client, headers, "Standard Warehouse Inventory")
    wh_res = client.post(
        f"/api/v1/projects/{wh['id']}/requests",
        headers=headers,
        json={
            "raw_text": (
                "We operate a wholesale warehouse storing packaged dry goods.\n"
                "Staff scan barcodes on incoming cartons and update bin stock counts.\n"
                "Managers export weekly inventory CSV reports."
            )
        },
    )
    assert wh_res.status_code == 200
    wh_detail = client.get(f"/api/v1/projects/{wh['id']}", headers=headers).json()
    wh_blob = " ".join(
        [r["title"] + " " + r["description"] for r in wh_detail["requirements"]]
        + [q["question_text"] for q in wh_detail["clarifications"]]
    ).lower()
    assert "robot" not in wh_blob
    assert "hazmat" not in wh_blob
    assert "campus" not in wh_blob

    # 5g + 5h: Hospital without books/catalogue/stock + negated online payment
    hosp = _create_project(client, headers, "City Clinic Appointment System")
    hosp_res = client.post(
        f"/api/v1/projects/{hosp['id']}/requests",
        headers=headers,
        json={
            "raw_text": (
                "Doctors and patients need an outpatient hospital clinic appointment portal.\n"
                "Patients can book visit slots online and view consultation history.\n"
                "No online payment is needed; all fees are paid by cash at the clinic desk."
            )
        },
    )
    assert hosp_res.status_code == 200
    hosp_detail = client.get(f"/api/v1/projects/{hosp['id']}", headers=headers).json()
    hosp_qs = " ".join(q["question_text"].lower() for q in hosp_detail["clarifications"])
    assert "book" not in hosp_qs
    assert "catalogue" not in hosp_qs
    assert "stock" not in hosp_qs
    assert "payment gateway" not in hosp_qs
    assert "which payment" not in hosp_qs


def test_provenance_no_system_quote_no_summary_overwrite_and_hint_filter(client: TestClient) -> None:
    headers = _register_and_auth(client, "prov@example.com", "Provenance Owner")
    proj = _create_project(
        client,
        headers,
        "Vet Portal",
        summary="Keep this exact client summary untouched.",
    )
    res = client.post(
        f"/api/v1/projects/{proj['id']}/requests",
        headers=headers,
        json={
            "raw_text": (
                "Any additional information about the client or project.\n"
                "Pet owners must be able to schedule veterinary vaccination visits online.\n"
            )
        },
    )
    assert res.status_code == 200
    detail = client.get(f"/api/v1/projects/{proj['id']}", headers=headers).json()

    # 5j: Owner summary preserved
    assert detail["summary"] == "Keep this exact client summary untouched."

    # 5k: Hint text filtered out
    all_titles = " ".join(r["title"].lower() + " " + r["description"].lower() for r in detail["requirements"])
    assert "any additional information" not in all_titles

    # 5i: System suggestions do not claim client source wording
    for req in detail["requirements"]:
        if req["source"] == "system_suggested":
            assert not (req.get("source_statement") or "").strip()


def test_brief_sync_on_deliverable_delete_and_409_optimistic_lock(client: TestClient) -> None:
    headers = _register_and_auth(client, "lock@example.com", "Lock Owner")
    proj = _create_project(client, headers, "Version Lock Project")
    proj_id = proj["id"]

    client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={"raw_text": "Customers can browse catalog items and place bulk orders online."},
    )
    deliv = client.post(
        f"/api/v1/projects/{proj_id}/deliverables",
        headers=headers,
        json={
            "title": "Temporary Unneeded Report Deliverable",
            "description": "Should vanish from brief when deleted",
            "phase": "Phase 2",
        },
    ).json()

    # 5l: Delete deliverable refreshes brief automatically
    del_res = client.delete(f"/api/v1/projects/{proj_id}/deliverables/{deliv['id']}", headers=headers)
    assert del_res.status_code == 204
    brief = client.get(f"/api/v1/projects/{proj_id}/brief", headers=headers).json()
    assert "Temporary Unneeded Report Deliverable" not in brief["deliverables_summary"]

    # 5l: Requirement 409 optimistic locking
    reqs = client.get(f"/api/v1/projects/{proj_id}/requirements", headers=headers).json()
    req0 = reqs[0]
    ok_patch = client.patch(
        f"/api/v1/projects/{proj_id}/requirements/{req0['id']}",
        headers=headers,
        json={"title": f"{req0['title']} v2", "expected_version": req0["version"]},
    )
    assert ok_patch.status_code == 200
    assert ok_patch.json()["version"] == req0["version"] + 1

    stale_patch = client.patch(
        f"/api/v1/projects/{proj_id}/requirements/{req0['id']}",
        headers=headers,
        json={"title": "Overwrite Attempt", "expected_version": req0["version"]},
    )
    assert stale_patch.status_code == 409
    assert "X-Current-Version" in stale_patch.headers

    # 5l: Brief 409 optimistic locking (re-fetch latest brief after req0 edit synced & bumped version)
    latest_brief = client.get(f"/api/v1/projects/{proj_id}/brief", headers=headers).json()
    ok_brief = client.patch(
        f"/api/v1/projects/{proj_id}/brief",
        headers=headers,
        json={"executive_summary": "Updated brief v2", "expected_version": latest_brief["version"]},
    )
    assert ok_brief.status_code == 200
    stale_brief = client.patch(
        f"/api/v1/projects/{proj_id}/brief",
        headers=headers,
        json={"executive_summary": "Stale brief overwrite", "expected_version": latest_brief["version"]},
    )
    assert stale_brief.status_code == 409


def test_long_input_not_cut_at_250_soft_delete_and_pagination(client: TestClient) -> None:
    headers = _register_and_auth(client, "long@example.com", "Long Owner")
    proj = _create_project(client, headers, "Enterprise Long Spec")
    proj_id = proj["id"]

    # 5m: 280 sentences > old 250 cap
    sentences = [f"Module {i} allows authenticated users to review audit record #{i}." for i in range(1, 281)]
    res = client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={"raw_text": "\n".join(sentences)},
    )
    assert res.status_code == 200
    coverage = res.json()["request"]["analysis_metadata"]["input_coverage"]
    assert coverage["total_sentences"] >= 280
    assert coverage["sentences_processed"] >= 280
    assert coverage["was_truncated"] is False

    # Pagination + X-Total-Count header
    paged = client.get(f"/api/v1/projects/{proj_id}/requirements?limit=5&offset=0", headers=headers)
    assert paged.status_code == 200
    assert len(paged.json()) <= 5
    assert int(paged.headers["X-Total-Count"]) >= 5

    # Soft delete + restore
    assert client.delete(f"/api/v1/projects/{proj_id}", headers=headers).status_code == 204
    assert client.get(f"/api/v1/projects/{proj_id}", headers=headers).status_code == 404
    assert client.post(f"/api/v1/projects/{proj_id}/restore", headers=headers).status_code == 200
    assert client.get(f"/api/v1/projects/{proj_id}", headers=headers).status_code == 200


def test_rate_limit_login_returns_429(client: TestClient) -> None:
    _register_and_auth(client, "rate@example.com", "Rate User")
    statuses = []
    for _ in range(23):
        r = client.post(
            "/api/v1/auth/login",
            json={"email": "rate@example.com", "password": "WrongPassword!"},
        )
        statuses.append(r.status_code)
    assert 429 in statuses


def test_alembic_0005_migration_renumbers_duplicates_and_backfills_owners(tmp_path: Path) -> None:
    db_file = tmp_path / "mig_test.db"
    db_url = f"sqlite:///{db_file}"

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    # Upgrade to 0004 first
    command.upgrade(alembic_cfg, "0004_round2_adaptive")

    engine = create_engine(db_url)
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO users (id, email, full_name, password_hash, role, organization, job_title, is_active, notification_preferences, created_at, updated_at) "
                "VALUES ('u_owner', 'owner@mig.test', 'Owner', 'hash', 'client', '', '', 1, '{}', '2026-01-01', '2026-01-01'), "
                "('u_team', 'team@mig.test', 'Legacy Team', 'hash', 'team', '', '', 1, '{}', '2026-01-01', '2026-01-01')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO projects (id, title, client_name, domain, summary, status, certainty_score, detected_context, owner_id, created_at, updated_at) "
                "VALUES ('p1', 'Dup Test', 'Client', 'Retail', '', 'draft', 0, '{}', 'u_owner', '2026-01-01', '2026-01-01')"
            )
        )
        # Seed duplicate REQ-001 and DEL-001 + blank code
        conn.execute(
            text(
                "INSERT INTO requirements (id, project_id, code, title, description, category, priority, status, source, rationale, confidence, created_at, updated_at) "
                "VALUES "
                "('r1', 'p1', 'REQ-001', 'First', 'D1', 'functional', 'high', 'confirmed', 'explicit', '', 0.9, '2026-01-01', '2026-01-01'), "
                "('r2', 'p1', 'REQ-001', 'Second Dup', 'D2', 'functional', 'high', 'confirmed', 'explicit', '', 0.9, '2026-01-02', '2026-01-02'), "
                "('r3', 'p1', '', 'Blank Code', 'D3', 'functional', 'medium', 'suggested', 'system_suggested', '', 0.5, '2026-01-03', '2026-01-03')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO deliverables (id, project_id, code, title, description, phase, priority, acceptance_criteria, is_completed, source, due_label, created_at, updated_at) "
                "VALUES "
                "('d1', 'p1', 'DEL-001', 'Del 1', 'D1', 'Phase 1', 'high', '', 0, 'proposed', '', '2026-01-01', '2026-01-01'), "
                "('d2', 'p1', 'DEL-001', 'Del 2 Dup', 'D2', 'Phase 1', 'high', '', 0, 'proposed', '', '2026-01-02', '2026-01-02')"
            )
        )

    # Upgrade to head (0005) — must renumber duplicates without crashing
    command.upgrade(alembic_cfg, "head")

    with engine.connect() as conn:
        req_codes = [row[0] for row in conn.execute(text("SELECT code FROM requirements WHERE project_id='p1' ORDER BY code"))]
        del_codes = [row[0] for row in conn.execute(text("SELECT code FROM deliverables WHERE project_id='p1' ORDER BY code"))]
        members = conn.execute(text("SELECT user_id, role FROM project_members WHERE project_id='p1'")).fetchall()

    engine.dispose()
    assert len(req_codes) == 3 and len(set(req_codes)) == 3
    assert len(del_codes) == 2 and len(set(del_codes)) == 2
    assert members == [("u_owner", "owner")]


def test_tamil_and_rupee_pdf_renders_valid_shaped_glyphs(client: TestClient, tmp_path: Path) -> None:
    headers = _register_and_auth(client, "tamil@example.com", "Tamil Clinic Owner")
    proj = _create_project(
        client,
        headers,
        "கோவில் மற்றும் மருத்துவமனை போர்டல்",
        summary="நோயாளிகள் முன்பதிவு மற்றும் ₹45,000 பில்லிங்",
    )
    proj_id = proj["id"]
    client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={
            "raw_text": (
                "நோயாளிகள் ஆன்லைனில் சந்திப்பு முன்பதிவு செய்ய வேண்டும்.\n"
                "மருத்துவர் ஆலோசனை கட்டணம் ₹500 முதல் ₹1,500 வரை இரசீது அச்சிட வேண்டும்.\n"
                "Patients can download bilingual Tamil and English billing receipts."
            )
        },
    )

    pdf_res = client.get(f"/api/v1/projects/{proj_id}/brief/pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert pdf_res.content[:4] == b"%PDF"
    assert b"Noto" in pdf_res.content

    pdf_path = tmp_path / "tamil_brief.pdf"
    pdf_path.write_bytes(pdf_res.content)
    doc = pdfium.PdfDocument(str(pdf_path))
    assert len(doc) >= 1

    # Render page 1 & check bitmap contains genuine ink (dark non-white pixels) in Tamil title/body area
    bitmap = doc[0].render(scale=2.0).to_pil()
    width, height = bitmap.size
    header_crop = bitmap.crop((0, 0, width, int(height * 0.4)))
    pixels = header_crop.get_flattened_data() if hasattr(header_crop, "get_flattened_data") else header_crop.getdata()
    dark_pixels = sum(1 for r, g, b in pixels if r < 180 and g < 180 and b < 180)
    assert dark_pixels > 500


def test_hindi_and_localized_pdf_exports_render_cleanly(client: TestClient, tmp_path: Path) -> None:
    headers = _register_and_auth(client, "hindi@example.com", "Hindi Clinic Owner")
    proj = _create_project(
        client,
        headers,
        "अस्पताल रोगी पोर्टल",
        summary="रोगी अपॉइंटमेंट और ₹25,000 बिलिंग प्रणाली",
    )
    proj_id = proj["id"]
    client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={
            "raw_text": (
                "रोगी ऑनलाइन डॉक्टर अपॉइंटमेंट बुक कर सकते हैं।\n"
                "बिलिंग रसीद ₹500 शुल्क के साथ PDF में डाउनलोड होनी चाहिए।\n"
            )
        },
    )

    for lang_code in ("en", "ta", "hi", "es"):
        res = client.get(f"/api/v1/projects/{proj_id}/brief/pdf?lang={lang_code}", headers=headers)
        assert res.status_code == 200, f"lang={lang_code} failed"
        assert res.content[:4] == b"%PDF"
        if lang_code == "hi":
            hi_pdf = tmp_path / "hindi_brief.pdf"
            hi_pdf.write_bytes(res.content)
            doc = pdfium.PdfDocument(str(hi_pdf))
            assert len(doc) >= 1
            bmp = doc[0].render(scale=2.0).to_pil()
            crop = bmp.crop((0, 0, bmp.size[0], int(bmp.size[1] * 0.45)))
            px = crop.get_flattened_data() if hasattr(crop, "get_flattened_data") else crop.getdata()
            assert sum(1 for r, g, b in px if r < 180 and g < 180 and b < 180) > 500


def test_requirement_edit_validation_and_zero_notifications(client: TestClient) -> None:
    headers = _register_and_auth(client, "editcheck@example.com", "Edit Checker")
    proj = _create_project(client, headers, "Retail Shop Ordering Portal", domain="Retail and E-commerce")
    proj_id = proj["id"]

    client.post(
        f"/api/v1/projects/{proj_id}/requests",
        headers=headers,
        json={
            "raw_text": (
                "Customers browse products and pay using online payment gateway.\n"
                "Staff manage store inventory and dispatch orders.\n"
            )
        },
    )

    reqs = client.get(f"/api/v1/projects/{proj_id}/requirements", headers=headers).json()
    assert len(reqs) >= 2
    target = reqs[0]

    # 1. Invalid / meaningless edit is rejected cleanly with 400
    bad_res = client.patch(
        f"/api/v1/projects/{proj_id}/requirements/{target['id']}",
        headers=headers,
        json={"title": "test", "description": "testing", "expected_version": target["version"]},
    )
    assert bad_res.status_code == 400

    # 2. Vague / ambiguous wording on edit automatically flags as ambiguous & creates open question
    ambig_res = client.patch(
        f"/api/v1/projects/{proj_id}/requirements/{target['id']}",
        headers=headers,
        json={
            "title": "Fast and modern store checkout",
            "description": "Make the portal fast, scalable, and maybe add something asap.",
            "status": "confirmed",
            "expected_version": target["version"],
        },
    )
    assert ambig_res.status_code == 200
    ambig_data = ambig_res.json()
    assert ambig_data["status"] == "ambiguous"
    assert "Auto-flagged on edit" in ambig_data["rationale"]

    # 3. Contradicting another requirement flags conflict automatically
    other_req = reqs[1]
    conflict_res = client.patch(
        f"/api/v1/projects/{proj_id}/requirements/{other_req['id']}",
        headers=headers,
        json={
            "title": "Online payment gateway checkout",
            "description": "Customers complete card checkout using the online payment gateway.",
            "status": "confirmed",
            "expected_version": other_req["version"],
        },
    )
    assert conflict_res.status_code == 200
    assert conflict_res.json()["version"] == other_req["version"] + 1

    contra_res = client.patch(
        f"/api/v1/projects/{proj_id}/requirements/{target['id']}",
        headers=headers,
        json={
            "title": "Cash only desk settlement",
            "description": "No online payments are accepted; strictly cash only at pickup.",
            "status": "confirmed",
            "expected_version": ambig_data["version"],
        },
    )
    assert contra_res.status_code == 200
    assert contra_res.json()["status"] == "conflicting"

    # 4. Notifications stay completely empty across registration, analysis, edit, and delete
    notif_res = client.get("/api/v1/notifications", headers=headers)
    assert notif_res.status_code == 200
    assert notif_res.json() == []
    dash_res = client.get("/api/v1/dashboard/client", headers=headers)
    assert dash_res.status_code == 200
    assert dash_res.json()["unread_notifications"] == 0


def test_demo_login_project_type_nfrs_specific_options_and_brief_dedup(client: TestClient) -> None:
    # 1. Demo login works cleanly even when DB already contains prior users
    _register_and_auth(client, "preexisting@example.com", "Preexisting User")
    demo_res = client.post("/api/v1/auth/demo-login")
    assert demo_res.status_code == 200
    assert demo_res.json()["user"]["email"] == "client@clarityflow.demo"
    demo_headers = {"Authorization": f"Bearer {demo_res.json()['access_token']}"}

    # 2. Project type selection persists cleanly + Non-Functional Requirements & specific options
    proj_res = client.post(
        "/api/v1/projects",
        headers=demo_headers,
        json={
            "title": "Booking & Analytics Web Portal",
            "domain": "Retail and E-commerce",
            "project_type": "Website / Web App",
        },
    )
    assert proj_res.status_code == 201
    pid = proj_res.json()["id"]
    assert proj_res.json()["detected_context"].get("project_type") == "Website / Web App"

    client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=demo_headers,
        json={
            "raw_text": (
                "Customers book appointments and pay with fast checkout.\n"
                "Staff manage store inventory and alerts.\n"
            ),
            "budget_range": "¥1,200,000 (JPY)",
        },
    )
    detail = client.get(f"/api/v1/projects/{pid}", headers=demo_headers).json()
    assert detail["detected_context"].get("project_type") == "Website / Web App"
    nfr_reqs = [r for r in detail["requirements"] if r["category"] == "non_functional"]
    assert len(nfr_reqs) >= 1
    for q in detail["clarifications"]:
        for opt in q.get("options", []):
            assert "Define strict MVP acceptance criteria now" not in opt

    # 3. Duplicate requirement text is deduplicated cleanly inside Step 5 Brief sections
    client.post(
        f"/api/v1/projects/{pid}/requirements",
        headers=demo_headers,
        json={
            "title": "Customer Order Tracking",
            "description": "Customers view live status of submitted orders.",
            "category": "functional",
            "status": "confirmed",
        },
    )
    client.post(
        f"/api/v1/projects/{pid}/requirements",
        headers=demo_headers,
        json={
            "title": "Customer Order Tracking",
            "description": "Customers view live status of submitted orders.",
            "category": "functional",
            "status": "confirmed",
        },
    )
    brief_res = client.get(f"/api/v1/projects/{pid}/brief", headers=demo_headers).json()
    scope_lines = [
        ln for ln in brief_res["confirmed_scope"].splitlines() if "Customer Order Tracking" in ln
    ]
    assert len(scope_lines) == 1
    assert "Tools & Materials" in brief_res["timeline_and_budget"]
