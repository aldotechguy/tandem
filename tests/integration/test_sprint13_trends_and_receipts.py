import base64

from fastapi.testclient import TestClient


class TestSprint13TrendsAndReceipts:
    def _create_space(self, client: TestClient, headers: dict[str, str]) -> dict:
        res = client.post(
            "/api/spaces",
            headers=headers,
            json={
                "name": "Abuja Basecamp",
                "currency": "NGN",
                "monthly_pool_target_cents": 600_000_00,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 600_000_00,
            },
        )
        assert res.status_code == 201, res.text
        return res.json()

    def test_six_month_trends_and_category_breakdown(self, client: TestClient, auth_headers):
        h_a = auth_headers("ada@tandem.app", "Ada")
        self._create_space(client, h_a)
        budgets = client.get("/api/budgets", headers=h_a).json()["budgets"]
        cat_id = budgets[0]["id"]

        # Log an inflow in Nov 2026 and an expense in Dec 2026
        assert (
            client.post(
                "/api/transactions",
                headers=h_a,
                json={
                    "type": "pool_deposit",
                    "amount_cents": 400_000_00,
                    "title": "Nov Deposit",
                    "month_key": "2026-11",
                    "occurred_at": "2026-11-10T12:00:00Z",
                },
            ).status_code
            == 201
        )
        assert (
            client.post(
                "/api/transactions",
                headers=h_a,
                json={
                    "type": "expense",
                    "amount_cents": 75_000_00,
                    "title": "Dec Groceries",
                    "category_id": cat_id,
                    "month_key": "2026-12",
                    "occurred_at": "2026-12-12T12:00:00Z",
                },
            ).status_code
            == 201
        )

        res = client.get("/api/overview/trends?month=2026-12&months=6", headers=h_a)
        assert res.status_code == 200, res.text
        data = res.json()
        assert len(data["series"]) == 6
        assert data["series"][-1]["month_key"] == "2026-12"
        assert data["series"][-1]["expenses_cents"] == 75_000_00
        assert data["series"][-2]["month_key"] == "2026-11"
        assert data["series"][-2]["inflows_cents"] == 400_000_00
        assert len(data["categories"]) >= 1
        assert data["categories"][0]["total_cents"] == 75_000_00

    def test_receipt_upload_fetch_and_delete_creator_only(self, client: TestClient, auth_headers):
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
                "amount_cents": 15_000_00,
                "title": "Fuel Receipt",
                "month_key": "2026-12",
            },
        ).json()["transaction"]
        tx_id = tx["id"]

        payload_b64 = base64.b64encode(b"fake-png-bytes").decode("ascii")

        # Non-creator cannot upload receipt
        denied = client.post(
            f"/api/transactions/{tx_id}/receipt",
            headers=h_b,
            json={"content_type": "image/png", "data_base64": payload_b64},
        )
        assert denied.status_code == 403

        # Creator uploads receipt
        up = client.post(
            f"/api/transactions/{tx_id}/receipt",
            headers=h_a,
            json={"content_type": "image/png", "data_base64": payload_b64},
        )
        assert up.status_code == 200, up.text
        assert up.json()["transaction"]["receipt_key"]

        # Both space members can read the receipt
        get_b = client.get(f"/api/transactions/{tx_id}/receipt", headers=h_b)
        assert get_b.status_code == 200
        assert get_b.json()["content_type"] == "image/png"
        assert get_b.json()["data_base64"] == payload_b64

        # Non-creator cannot delete receipt
        assert client.delete(f"/api/transactions/{tx_id}/receipt", headers=h_b).status_code == 403

        # Creator deletes receipt
        dl = client.delete(f"/api/transactions/{tx_id}/receipt", headers=h_a)
        assert dl.status_code == 200
        assert dl.json()["transaction"]["receipt_key"] is None
