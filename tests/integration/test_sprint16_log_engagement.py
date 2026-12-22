from fastapi.testclient import TestClient


class TestSprint16LogEngagement:
    def _create_space(self, client: TestClient, headers: dict[str, str]) -> dict:
        res = client.post(
            "/api/spaces",
            headers=headers,
            json={
                "name": "Ikoyi Basecamp",
                "currency": "NGN",
                "monthly_pool_target_cents": 500_000_00,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 500_000_00,
            },
        )
        assert res.status_code == 201, res.text
        return res.json()

    def test_partner_can_react_and_comment_with_in_app_notifications(
        self, client: TestClient, auth_headers
    ):
        h_a = auth_headers("ada@tandem.app", "Ada")
        h_b = auth_headers("tunde@tandem.app", "Tunde")
        created = self._create_space(client, h_a)
        invite_code = created["space"]["invite_code"]
        assert (
            client.post(
                "/api/spaces/join",
                headers=h_b,
                json={"invite_code": invite_code, "pool_role": "dependent"},
            ).status_code
            == 200
        )

        tx = client.post(
            "/api/transactions",
            headers=h_a,
            json={
                "type": "expense",
                "amount_cents": 18_500_00,
                "title": "Market Run",
                "month_key": "2026-12",
                "notes": "Fresh tomatoes and plantain",
            },
        ).json()["transaction"]
        tx_id = tx["id"]

        # Partner cannot edit Ada's log (creator-only still enforced)
        assert (
            client.patch(
                f"/api/transactions/{tx_id}",
                headers=h_b,
                json={"title": "Hacked"},
            ).status_code
            == 403
        )

        # Partner can react 👍 and invalid emoji is rejected
        bad_emoji = client.post(
            f"/api/transactions/{tx_id}/reactions",
            headers=h_b,
            json={"emoji": "💩"},
        )
        assert bad_emoji.status_code == 422

        react_on = client.post(
            f"/api/transactions/{tx_id}/reactions",
            headers=h_b,
            json={"emoji": "👍"},
        )
        assert react_on.status_code == 200, react_on.text
        assert react_on.json()["toggled"] == "added"
        assert len(react_on.json()["reactions"]) == 1

        # Partner can comment on Ada's log
        c_res = client.post(
            f"/api/transactions/{tx_id}/comments",
            headers=h_b,
            json={"body": "Thanks for grabbing these!"},
        )
        assert c_res.status_code == 201, c_res.text
        assert c_res.json()["comment"]["author_name"] == "Tunde"

        # Fetch combined engagement
        eng = client.get(f"/api/transactions/{tx_id}/engagement", headers=h_a)
        assert eng.status_code == 200
        assert len(eng.json()["reactions"]) == 1
        assert len(eng.json()["comments"]) == 1

        # Ada received in-app notifications for reaction & comment
        notifs = client.get("/api/notifications", headers=h_a).json()["notifications"]
        combined = " ".join(n["title"] + " " + n["body"] for n in notifs)
        assert "reacted" in combined
        assert "commented" in combined or "Thanks for grabbing these" in combined

        # Toggling the same emoji removes it
        react_off = client.post(
            f"/api/transactions/{tx_id}/reactions",
            headers=h_b,
            json={"emoji": "👍"},
        )
        assert react_off.status_code == 200
        assert react_off.json()["toggled"] == "removed"
        assert len(react_off.json()["reactions"]) == 0

        # Outsider cannot access or engage with this log
        h_out = auth_headers("outsider@tandem.app", "Outsider")
        assert client.get(f"/api/transactions/{tx_id}/engagement", headers=h_out).status_code in (
            403,
            404,
        )
