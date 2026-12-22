import asyncio
import json
from datetime import UTC, datetime

from fastapi.testclient import TestClient


class TestSprint12SettingsAndAutopay:
    def _create_space(self, client: TestClient, headers: dict[str, str]) -> dict:
        res = client.post(
            "/api/spaces",
            headers=headers,
            json={
                "name": "Lagos HQ",
                "currency": "NGN",
                "monthly_pool_target_cents": 500_000_00,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 500_000_00,
            },
        )
        assert res.status_code == 201, res.text
        return res.json()

    def test_update_space_settings_contributor_only_and_validates_split(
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

        # Dependent cannot edit space settings
        forbidden = client.patch(
            "/api/spaces/current",
            headers=h_b,
            json={"name": "Nope"},
        )
        assert forbidden.status_code == 403

        # Split must sum to 100
        bad_split = client.patch(
            "/api/spaces/current",
            headers=h_a,
            json={
                "needs_target_pct": 60,
                "wants_target_pct": 30,
                "future_target_pct": 20,
            },
        )
        assert bad_split.status_code == 422

        # Valid update
        ok = client.patch(
            "/api/spaces/current",
            headers=h_a,
            json={
                "name": "Lekki Basecamp",
                "monthly_pool_target_cents": 800_000_00,
                "needs_target_pct": 55,
                "wants_target_pct": 25,
                "future_target_pct": 20,
                "fx_rates": {"USD": 1600, "GBP": 2000},
            },
        )
        assert ok.status_code == 200, ok.text
        sp = ok.json()["space"]
        assert sp["name"] == "Lekki Basecamp"
        assert sp["monthly_pool_target_cents"] == 800_000_00
        assert sp["needs_target_pct"] == 55
        assert sp["wants_target_pct"] == 25
        assert sp["future_target_pct"] == 20
        fx = json.loads(sp["fx_rates_json"])
        assert fx["USD"] == 1600
        assert fx["GBP"] == 2000

    def test_autopay_bills_post_automatically_on_due_day_without_duplication(
        self, client: TestClient, auth_headers
    ):
        from tandem.app import run_scheduled_notifications

        h_a = auth_headers("ada@tandem.app", "Ada")
        self._create_space(client, h_a)

        # Create an autopay bill due on day 15
        bill_res = client.post(
            "/api/bills",
            headers=h_a,
            json={
                "title": "Fiber Internet",
                "amount_cents": 25_000_00,
                "due_day": 15,
                "autopay": True,
            },
        )
        assert bill_res.status_code == 201, bill_res.text

        # Before due day -> should NOT auto-pay
        early = datetime(2026, 12, 14, 10, 0, tzinfo=UTC)
        stats_early = asyncio.run(run_scheduled_notifications(client.app.db, now_utc=early))
        assert stats_early["autopay_posted"] == 0

        # On due day -> SHOULD auto-pay once
        due = datetime(2026, 12, 15, 10, 0, tzinfo=UTC)
        stats_due = asyncio.run(run_scheduled_notifications(client.app.db, now_utc=due))
        assert stats_due["autopay_posted"] == 1

        bills = client.get("/api/bills", headers=h_a).json()["bills"]
        assert bills[0]["last_paid_month_key"] == "2026-12"

        txs = client.get("/api/transactions?month=2026-12", headers=h_a).json()["transactions"]
        assert any("Fiber Internet" in t["title"] for t in txs)

        # Re-running on same month -> does NOT duplicate
        stats_dup = asyncio.run(run_scheduled_notifications(client.app.db, now_utc=due))
        assert stats_dup["autopay_posted"] == 0
