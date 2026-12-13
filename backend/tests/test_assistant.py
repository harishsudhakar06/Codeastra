from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.core.security import hash_password
from app.models.user import User


def _register_and_auth(client: TestClient, email: str, full_name: str) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": full_name,
            "password": "Password123!",
            "organization": "Test Org",
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _create_admin_headers(client: TestClient, db_session, email: str) -> dict[str, str]:
    user = User(
        email=email,
        full_name="Directory Admin",
        password_hash=hash_password("AdminPass123!"),
        role="team",
        organization="ClarityFlow Ops",
        job_title="Directory Admin",
    )
    db_session.add(user)
    db_session.commit()
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "AdminPass123!"},
    )
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_assistant_multiturn_conversation_domains_and_fallbacks(client: TestClient) -> None:
    headers = _register_and_auth(client, "conv@example.com", "Conversation Tester")

    # 1. Domain list includes 12+ extensible local packs
    doms = client.get("/api/v1/assistant/domains", headers=headers)
    assert doms.status_code == 200
    dom_names = {d["domain"] for d in doms.json()}
    assert {
        "Healthcare and Hospitals",
        "Education, Schools and Colleges",
        "Logistics and Supply Chain",
        "Retail and E-commerce",
        "Manufacturing and Industrial Operations",
        "Banking and Financial Services",
        "Real Estate and Property Management",
        "Cybersecurity and Data Protection",
    }.issubset(dom_names)

    # 2. Greeting & Thanks & Capabilities
    hi = client.post("/api/v1/assistant/chat", headers=headers, json={"message": "Hi"}).json()
    assert hi["intent"] == "greeting"
    assert "ClarityFlow" in hi["reply"]

    caps = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "What can you do?"},
    ).json()
    assert caps["intent"] == "capabilities"

    thx = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "Thank you!"},
    ).json()
    assert thx["intent"] == "thanks"

    # 3. Concept glossary in plain words ("What is an API?")
    api_q = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "What is an API?"},
    ).json()
    assert api_q["intent"] == "concept_glossary"
    assert "waiter" in api_q["reply"].lower() or "request" in api_q["reply"].lower()

    # 4. Multi-turn idea -> follow-up team recommendation preserving Healthcare domain
    idea = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "I want to develop a hospital management system."},
    ).json()
    assert idea["intent"] == "idea_intake"
    assert idea["detected_domain"] == "Healthcare and Hospitals"
    ctx_state = idea["updated_context"]
    assert ctx_state.get("last_domain") == "Healthcare and Hospitals"

    team = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "How many developers do I need?", "context_state": ctx_state},
    ).json()
    assert team["intent"] == "team_estimation"
    assert team["detected_domain"] == "Healthcare and Hospitals"
    assert team["team_recommendation"] is not None
    assert len(team["team_recommendation"]["roles"]) >= 2
    assert "indicative" in team["team_recommendation"]["indicative_note"].lower()

    # 5. Technology question
    tech = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "What technology should I use?", "context_state": ctx_state},
    ).json()
    assert tech["intent"] == "tech_stack"
    assert "PostgreSQL" in tech["reply"] or "React" in tech["reply"]

    # 6. Unknown question triggers honest fallback (no hallucinated facts)
    unk = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "Zorblax hypercube telemetry coefficient zx99"},
    ).json()
    assert unk["confidence_label"] == "Low"
    assert "won't guess" in unk["reply"] or "don't have enough" in unk["reply"]


def test_assistant_project_context_isolation_and_extensible_knowledge(
    client: TestClient, db_session
) -> None:
    user_a = _register_and_auth(client, "owner_a@example.com", "Owner A")
    user_b = _register_and_auth(client, "outsider_b@example.com", "Outsider B")
    admin_headers = _create_admin_headers(client, db_session, "kbadmin@example.com")

    proj = client.post(
        "/api/v1/projects",
        headers=user_a,
        json={"title": "Private Clinic Portal", "domain": "Healthcare and Hospitals"},
    ).json()
    pid = proj["id"]
    client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=user_a,
        json={
            "raw_text": "Patients book doctor appointments and view fast medical reports."
        },
    )

    # Owner gets real project analysis inside assistant
    missing_q = client.post(
        "/api/v1/assistant/chat",
        headers=user_a,
        json={"message": "What is missing in my project?", "project_id": pid},
    )
    assert missing_q.status_code == 200
    assert "Private Clinic Portal" in missing_q.json()["reply"]

    explain_q = client.post(
        "/api/v1/assistant/chat",
        headers=user_a,
        json={"message": "I don't understand REQ-001", "project_id": pid, "technical_view": True},
    )
    assert explain_q.status_code == 200
    assert "REQ-001" in explain_q.json()["reply"]

    # Cross-user isolation enforced strictly
    blocked_chat = client.post(
        "/api/v1/assistant/chat",
        headers=user_b,
        json={"message": "What is missing in my project?", "project_id": pid},
    )
    assert blocked_chat.status_code == 403

    blocked_sugg = client.get(
        f"/api/v1/assistant/suggestions?project_id={pid}",
        headers=user_b,
    )
    assert blocked_sugg.status_code == 403

    # Non-admin customer cannot alter global knowledge base
    forbidden_kb = client.post(
        "/api/v1/assistant/knowledge",
        headers=user_a,
        json={
            "domain": "Aviation Logistics",
            "topic": "Drone Flight Permits",
            "keywords": ["drone", "aviation", "airspace"],
            "answer_summary": "Commercial drone routes require DGCA/FAA corridor clearance before dispatch.",
        },
    )
    assert forbidden_kb.status_code == 403

    # Admin adds new domain Q&A entry cleanly without rewriting chatbot
    ok_kb = client.post(
        "/api/v1/assistant/knowledge",
        headers=admin_headers,
        json={
            "domain": "Aviation Logistics",
            "topic": "Drone Flight Permits",
            "keywords": ["drone", "aviation", "airspace", "permit"],
            "question_patterns": ["What permits are needed for drone delivery?"],
            "answer_summary": "Commercial drone routes require corridor clearance and no-fly geofencing before dispatch.",
            "example_text": "Campus drone delivery checks helipad exclusion zones before takeoff.",
        },
    )
    assert ok_kb.status_code == 201

    kb_ans = client.post(
        "/api/v1/assistant/chat",
        headers=user_a,
        json={"message": "Tell me about drone airspace permits"},
    )
    assert kb_ans.status_code == 200
    assert "geofencing" in kb_ans.json()["reply"].lower()


def test_verified_expert_directory_respects_verification_and_consent(
    client: TestClient, db_session
) -> None:
    client_headers = _register_and_auth(client, "banker@example.com", "Bank Founder")
    admin_headers = _create_admin_headers(client, db_session, "expadmin@example.com")

    # 1. Before any verified expert exists -> honest empty state, zero invented phone numbers
    no_exp = client.post(
        "/api/v1/assistant/chat",
        headers=client_headers,
        json={"message": "I am still confused about the security requirements of my banking application. Who can help me?"},
    ).json()
    assert no_exp["expert_matches"] == []
    assert "no verified" in no_exp["reply"].lower() or no_exp["no_expert_note"]

    # 2. Regular client cannot create experts
    assert (
        client.post(
            "/api/v1/assistant/experts",
            headers=client_headers,
            json={
                "full_name": "Fake Expert",
                "phone_number": "+91-9999999999",
                "domain": "Banking and Financial Services",
                "is_verified": True,
                "consent_to_list": True,
            },
        ).status_code
        == 403
    )

    # 3. Admin adds unverified / non-consenting specialist -> must NEVER appear publicly
    client.post(
        "/api/v1/assistant/experts",
        headers=admin_headers,
        json={
            "full_name": "Unverified Person",
            "phone_number": "+91-1111111111",
            "domain": "Banking and Financial Services",
            "specialization": "Banking Cybersecurity",
            "is_verified": False,
            "consent_to_list": True,
        },
    )
    client.post(
        "/api/v1/assistant/experts",
        headers=admin_headers,
        json={
            "full_name": "Private Non-Consenting Expert",
            "phone_number": "+91-2222222222",
            "domain": "Banking and Financial Services",
            "specialization": "Banking Cybersecurity",
            "is_verified": True,
            "consent_to_list": False,
        },
    )

    still_none = client.post(
        "/api/v1/assistant/chat",
        headers=client_headers,
        json={"message": "Who can help with banking security requirements?"},
    ).json()
    assert still_none["expert_matches"] == []

    # 4. Admin adds verified + consenting specialist -> surfaced cleanly!
    client.post(
        "/api/v1/assistant/experts",
        headers=admin_headers,
        json={
            "full_name": "Priya Nair",
            "phone_number": "+91-9840012345",
            "domain": "Banking and Financial Services",
            "specialization": "Application Security, Authentication & PCI-DSS",
            "location": "Chennai, India",
            "experience_years": 9,
            "availability": "Mon-Fri 10am-6pm IST",
            "is_verified": True,
            "consent_to_list": True,
        },
    )

    matched = client.post(
        "/api/v1/assistant/chat",
        headers=client_headers,
        json={"message": "Who can help with banking security requirements?"},
    ).json()
    assert len(matched["expert_matches"]) == 1
    assert matched["expert_matches"][0]["full_name"] == "Priya Nair"
    assert matched["expert_matches"][0]["phone_number"] == "+91-9840012345"

    public_list = client.get("/api/v1/assistant/experts", headers=client_headers).json()
    assert [e["full_name"] for e in public_list] == ["Priya Nair"]


def test_alembic_0008_migration_upgrades_from_0007_cleanly(tmp_path: Path) -> None:
    db_file = tmp_path / "mig_0008.db"
    db_url = f"sqlite:///{db_file}"

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    command.upgrade(alembic_cfg, "0007_stage3_graph")
    command.upgrade(alembic_cfg, "head")

    engine = create_engine(db_url)
    with engine.connect() as conn:
        tables = {
            row[0]
            for row in conn.execute(text("SELECT name FROM sqlite_master WHERE type='table'")).fetchall()
        }
    engine.dispose()
    assert {"expert_profiles", "domain_knowledge_entries"}.issubset(tables)
