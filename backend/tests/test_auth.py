from fastapi.testclient import TestClient


def test_register_login_logout_and_role_protection(client: TestClient) -> None:
    # Register client user
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "founder@acme.io",
            "full_name": "Jordan Blake",
            "password": "StrongPass123",
            "role": "client",
            "organization": "Acme Corp",
            "job_title": "Founder",
        },
    )
    assert reg_res.status_code == 201
    token = reg_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Me endpoint succeeds
    me_res = client.get("/api/v1/auth/me", headers=headers)
    assert me_res.status_code == 200
    assert me_res.json()["role"] == "client"

    # Client cannot access team-only dashboard
    team_dash = client.get("/api/v1/dashboard/team", headers=headers)
    assert team_dash.status_code == 403

    # Logout revokes session
    logout_res = client.post("/api/v1/auth/logout", headers=headers)
    assert logout_res.status_code == 200

    # Revoked token is rejected
    after_logout = client.get("/api/v1/auth/me", headers=headers)
    assert after_logout.status_code == 401


def test_forgot_and_reset_password_flow(client: TestClient) -> None:
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "resetuser@acme.io",
            "full_name": "Samira Patel",
            "password": "OldPassword1",
            "role": "team",
        },
    )

    forgot_res = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "resetuser@acme.io"},
    )
    assert forgot_res.status_code == 200
    reset_token = forgot_res.json()["dev_reset_token"]
    assert reset_token

    reset_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "new_password": "NewPassword99"},
    )
    assert reset_res.status_code == 200

    # Old password fails
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "resetuser@acme.io", "password": "OldPassword1"},
    )
    assert bad_login.status_code == 401

    # New password succeeds and accesses team dashboard
    good_login = client.post(
        "/api/v1/auth/login",
        json={"email": "resetuser@acme.io", "password": "NewPassword99"},
    )
    assert good_login.status_code == 200
    team_token = good_login.json()["access_token"]
    team_dash = client.get(
        "/api/v1/dashboard/team",
        headers={"Authorization": f"Bearer {team_token}"},
    )
    assert team_dash.status_code == 200
