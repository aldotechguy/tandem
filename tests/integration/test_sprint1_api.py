import pytest


@pytest.mark.integration
@pytest.mark.regression
class TestSprint1SpaceAndPairingFlow:
    def test_health_endpoint(self, client):
        resp = client.get("/api/health")
        assert resp.status_code == 200
        assert resp.json()["status"] == "ok"

    def test_create_space_and_pair_dependent_partner(self, client, auth_headers):
        # Partner A (Sole Provider) signs in via Cloudflare Access
        a_headers = auth_headers("tunde@example.com", "Tunde")
        me_a = client.get("/api/me", headers=a_headers)
        assert me_a.status_code == 200
        assert me_a.json()["email"] == "tunde@example.com"
        assert me_a.json()["active_space_id"] is None

        # Partner A creates TanDem space in NGN
        create_resp = client.post(
            "/api/spaces",
            json={
                "name": "Tunde & Amaka",
                "currency": "NGN",
                "monthly_pool_target_cents": 85_000_000,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 85_000_000,
            },
            headers=a_headers,
        )
        assert create_resp.status_code == 201
        data = create_resp.json()
        space = data["space"]
        assert space["currency"] == "NGN"
        assert space["member_count"] == 1
        assert len(space["invite_code"]) == 8

        # Partner B (Dependent / Non-Contributing) joins with $0 / ₦0 expectation
        b_headers = auth_headers("amaka@example.com", "Amaka")
        join_resp = client.post(
            "/api/spaces/join",
            json={
                "invite_code": space["invite_code"],
                "pool_role": "dependent",
                "monthly_contribution_target_cents": 0,
                "monthly_allowance_cents": 10_000_000,
            },
            headers=b_headers,
        )
        assert join_resp.status_code == 200
        joined = join_resp.json()
        assert joined["space"]["member_count"] == 2
        assert len(joined["members"]) == 2
        roles = {m["email"]: m["pool_role"] for m in joined["members"]}
        assert roles == {
            "tunde@example.com": "contributor",
            "amaka@example.com": "dependent",
        }

        # Both partners can fetch current space
        current_b = client.get("/api/spaces/current", headers=b_headers)
        assert current_b.status_code == 200
        assert current_b.json()["space"]["id"] == space["id"]
