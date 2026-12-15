from datetime import UTC, datetime, timedelta

import pytest


@pytest.mark.security
@pytest.mark.regression
class TestDirtyDozenSecurity:
    def test_unauthenticated_request_rejected(self, client):
        resp = client.get("/api/me")
        assert resp.status_code == 401

    def test_forged_jwt_rejected_when_access_enforced(self, prod_client):
        resp = prod_client.get(
            "/api/me",
            headers={"Cf-Access-Jwt-Assertion": "forged.jwt.token"},
        )
        assert resp.status_code == 401

    def test_cross_space_isolation_blocks_outsider(self, client, auth_headers):
        # Partner A creates Space A
        a_headers = auth_headers("partner.a@example.com", "Partner A")
        create_resp = client.post(
            "/api/spaces",
            json={
                "name": "A & B Space",
                "currency": "NGN",
                "monthly_pool_target_cents": 50_000_000,
                "pool_role": "contributor",
            },
            headers=a_headers,
        )
        assert create_resp.status_code == 201
        space_id = create_resp.json()["space"]["id"]

        # Outsider C tries to read Space A directly
        c_headers = auth_headers("outsider.c@example.com", "Outsider C")
        resp = client.get(f"/api/spaces/{space_id}", headers=c_headers)
        assert resp.status_code == 403

    def test_cannot_join_space_beyond_two_partners(self, client, auth_headers):
        a_headers = auth_headers("a@example.com", "Partner A")
        b_headers = auth_headers("b@example.com", "Partner B")
        c_headers = auth_headers("c@example.com", "Partner C")

        create_resp = client.post(
            "/api/spaces",
            json={
                "name": "Couple Space",
                "currency": "NGN",
                "monthly_pool_target_cents": 40_000_000,
                "pool_role": "contributor",
            },
            headers=a_headers,
        )
        code = create_resp.json()["space"]["invite_code"]

        join_b = client.post(
            "/api/spaces/join",
            json={"invite_code": code, "pool_role": "dependent"},
            headers=b_headers,
        )
        assert join_b.status_code == 200

        join_c = client.post(
            "/api/spaces/join",
            json={"invite_code": code, "pool_role": "contributor"},
            headers=c_headers,
        )
        assert join_c.status_code == 409

    def test_expired_invite_rejected(self, client, db_conn, auth_headers):
        a_headers = auth_headers("a@example.com", "Partner A")
        b_headers = auth_headers("b@example.com", "Partner B")
        create_resp = client.post(
            "/api/spaces",
            json={
                "name": "Expired Invite Space",
                "currency": "NGN",
                "monthly_pool_target_cents": 40_000_000,
                "pool_role": "contributor",
            },
            headers=a_headers,
        )
        code = create_resp.json()["space"]["invite_code"]
        past = (datetime.now(UTC) - timedelta(days=1)).isoformat()
        db_conn.execute(
            "UPDATE invites SET expires_at = ? WHERE code = ?", (past, code)
        )
        db_conn.commit()

        join_b = client.post(
            "/api/spaces/join",
            json={"invite_code": code, "pool_role": "dependent"},
            headers=b_headers,
        )
        assert join_b.status_code == 410

    def test_negative_monetary_amount_rejected(self, client, auth_headers):
        a_headers = auth_headers("a@example.com", "Partner A")
        resp = client.post(
            "/api/spaces",
            json={
                "name": "Bad Money Space",
                "currency": "NGN",
                "monthly_pool_target_cents": -100,
                "pool_role": "contributor",
            },
            headers=a_headers,
        )
        assert resp.status_code == 422

    def test_sql_injection_in_space_name_is_safe(self, client, auth_headers):
        a_headers = auth_headers("a@example.com", "Partner A")
        payload = "Couple'); DROP TABLE spaces; --"
        resp = client.post(
            "/api/spaces",
            json={
                "name": payload,
                "currency": "NGN",
                "monthly_pool_target_cents": 10_000_000,
                "pool_role": "contributor",
            },
            headers=a_headers,
        )
        assert resp.status_code == 201
        assert resp.json()["space"]["name"] == payload
