from fastapi.testclient import TestClient


class TestSprint10SpaceLifecycleAndSwitching:
    def _create_space(
        self,
        client: TestClient,
        headers: dict[str, str],
        name: str = "Lagos Basecamp",
        pool_target_cents: int = 100_000_000,
    ) -> dict:
        res = client.post(
            "/api/spaces",
            headers=headers,
            json={
                "name": name,
                "currency": "NGN",
                "monthly_pool_target_cents": pool_target_cents,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": pool_target_cents,
            },
        )
        assert res.status_code == 201, res.text
        return res.json()

    def test_multi_space_creation_listing_and_switching(self, client: TestClient, auth_headers):
        h_a = auth_headers("ada@tandem.app", "Ada")

        # Create Space 1
        s1 = self._create_space(client, h_a, "Household Camp")
        space1_id = s1["space"]["id"]

        # Create Space 2 without exiting Space 1
        s2 = self._create_space(client, h_a, "Side Hustle Camp")
        space2_id = s2["space"]["id"]
        assert space2_id != space1_id

        # GET /api/spaces & GET /api/me list both spaces
        spaces_res = client.get("/api/spaces", headers=h_a)
        assert spaces_res.status_code == 200
        space_ids = {s["id"] for s in spaces_res.json()["spaces"]}
        assert {space1_id, space2_id}.issubset(space_ids)

        me_res = client.get("/api/me", headers=h_a)
        assert me_res.status_code == 200
        assert me_res.json()["active_space_id"] == space2_id
        assert len(me_res.json()["spaces"]) == 2

        # Switch back to Space 1 without losing Space 2
        act_res = client.post(f"/api/spaces/{space1_id}/activate", headers=h_a)
        assert act_res.status_code == 200
        assert act_res.json()["space"]["id"] == space1_id

        me_after = client.get("/api/me", headers=h_a)
        assert me_after.json()["active_space_id"] == space1_id
        assert len(me_after.json()["spaces"]) == 2

        # Outsider cannot activate a space they do not belong to
        h_outsider = auth_headers("stranger@tandem.app", "Stranger")
        forbidden_res = client.post(f"/api/spaces/{space1_id}/activate", headers=h_outsider)
        assert forbidden_res.status_code == 403

    def test_exit_space_keeps_partner_active_and_switches_exiting_user(
        self, client: TestClient, auth_headers
    ):
        h_a = auth_headers("ada@tandem.app", "Ada")
        h_b = auth_headers("tunde@tandem.app", "Tunde")

        s1 = self._create_space(client, h_a, "Camp One")
        s1_id = s1["space"]["id"]
        invite_code = s1["space"]["invite_code"]

        # Ada also creates a second space so exiting Camp One falls back to Camp Two
        s2 = self._create_space(client, h_a, "Camp Two")
        s2_id = s2["space"]["id"]

        # Tunde joins Camp One as dependent
        join_res = client.post(
            "/api/spaces/join",
            headers=h_b,
            json={"invite_code": invite_code, "pool_role": "dependent"},
        )
        assert join_res.status_code == 200

        # Ada activates Camp One, then exits it
        assert client.post(f"/api/spaces/{s1_id}/activate", headers=h_a).status_code == 200
        exit_res = client.post("/api/spaces/current/exit", headers=h_a)
        assert exit_res.status_code == 200
        # Ada falls back to Camp Two automatically
        assert exit_res.json()["active_space_id"] == s2_id

        # Tunde still has Camp One active with member_count == 1
        cur_b = client.get("/api/spaces/current", headers=h_b)
        assert cur_b.status_code == 200
        assert cur_b.json()["space"]["id"] == s1_id
        assert cur_b.json()["space"]["member_count"] == 1

    def test_closedown_read_only_and_permanent_deletion(
        self, client: TestClient, auth_headers
    ):
        h_a = auth_headers("ada@tandem.app", "Ada")
        h_b = auth_headers("tunde@tandem.app", "Tunde")

        s1 = self._create_space(client, h_a, "Family Camp")
        invite_code = s1["space"]["invite_code"]

        join_res = client.post(
            "/api/spaces/join",
            headers=h_b,
            json={"invite_code": invite_code, "pool_role": "dependent"},
        )
        assert join_res.status_code == 200

        # Dependent cannot close or delete
        assert client.post("/api/spaces/current/close", headers=h_b).status_code == 403
        assert (
            client.request(
                "DELETE",
                "/api/spaces/current",
                headers=h_b,
                json={"confirm_name": "Family Camp"},
            ).status_code
            == 403
        )

        # Contributor closes down the space
        close_res = client.post("/api/spaces/current/close", headers=h_a)
        assert close_res.status_code == 200
        assert close_res.json()["space"]["status"] == "closed"

        # Writes are blocked with 409 Conflict
        tx_res = client.post(
            "/api/transactions",
            headers=h_a,
            json={"type": "expense", "amount_cents": 500_00, "title": "Blocked"},
        )
        assert tx_res.status_code == 409

        # Reads & CSV export still work
        assert client.get("/api/overview", headers=h_a).status_code == 200
        assert client.get("/api/transactions/export.csv", headers=h_a).status_code == 200

        # Delete requires exact space name
        bad_del = client.request(
            "DELETE",
            "/api/spaces/current",
            headers=h_a,
            json={"confirm_name": "Wrong Name"},
        )
        assert bad_del.status_code == 422

        ok_del = client.request(
            "DELETE",
            "/api/spaces/current",
            headers=h_a,
            json={"confirm_name": "Family Camp"},
        )
        assert ok_del.status_code == 200

        # Both partners now have no active space
        assert client.get("/api/me", headers=h_a).json()["active_space_id"] is None
        assert client.get("/api/me", headers=h_b).json()["active_space_id"] is None
