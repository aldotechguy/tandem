import asyncio
from datetime import UTC, datetime

from fastapi.testclient import TestClient


class TestSprint17NotificationDeepLinks:
    def _create_space(self, client: TestClient, headers: dict[str, str]) -> dict:
        res = client.post(
            "/api/spaces",
            headers=headers,
            json={
                "name": "DeepLink Basecamp",
                "currency": "NGN",
                "monthly_pool_target_cents": 500_000_00,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 500_000_00,
            },
        )
        assert res.status_code == 201, res.text
        return res.json()

    def test_event_notifications_include_deep_link_metadata(
        self, client: TestClient, auth_headers
    ):
        h_a = auth_headers("ada@tandem.app", "Ada")
        h_b = auth_headers("tunde@tandem.app", "Tunde")
        created = self._create_space(client, h_a)
        space_id = created["space"]["id"]
        invite_code = created["space"]["invite_code"]
        assert (
            client.post(
                "/api/spaces/join",
                headers=h_b,
                json={"invite_code": invite_code, "pool_role": "dependent"},
            ).status_code
            == 200
        )

        # Ada logs a transaction -> Tunde receives transaction deep link
        tx = client.post(
            "/api/transactions",
            headers=h_a,
            json={
                "type": "expense",
                "amount_cents": 9_000_00,
                "title": "Coffee & Snacks",
                "month_key": "2026-12",
            },
        ).json()["transaction"]
        tx_id = tx["id"]

        notifs_b = client.get("/api/notifications", headers=h_b).json()["notifications"]
        tx_notif = next(n for n in notifs_b if "Coffee & Snacks" in n["body"])
        assert tx_notif["entity_type"] == "transaction"
        assert tx_notif["entity_id"] == tx_id
        assert tx_notif["month_key"] == "2026-12"
        assert f"tx={tx_id}" in tx_notif["target_url"]
        assert f"space={space_id}" in tx_notif["target_url"]

        # Tunde reacts & comments -> Ada gets transaction deep link
        assert (
            client.post(
                f"/api/transactions/{tx_id}/reactions",
                headers=h_b,
                json={"emoji": "👏"},
            ).status_code
            == 200
        )
        assert (
            client.post(
                f"/api/transactions/{tx_id}/comments",
                headers=h_b,
                json={"body": "Nice treat!"},
            ).status_code
            == 201
        )
        # Tunde sends kudos -> Ada gets kudos deep link
        kudos = client.post(
            "/api/kudos",
            headers=h_b,
            json={"message": "Great job saving!", "context_label": "2026-12"},
        ).json()["kudos"]

        notifs_a = client.get("/api/notifications", headers=h_a).json()["notifications"]
        react_notif = next(n for n in notifs_a if "reacted 👏" in n["title"])
        assert react_notif["entity_type"] == "transaction"
        assert react_notif["entity_id"] == tx_id

        comment_notif = next(n for n in notifs_a if "commented on" in n["title"])
        assert comment_notif["entity_type"] == "transaction"
        assert comment_notif["entity_id"] == tx_id

        kudos_notif = next(n for n in notifs_a if "High-Five" in n["title"])
        assert kudos_notif["entity_type"] == "kudos"
        assert kudos_notif["entity_id"] == kudos["id"]
        assert "tab=quests" in kudos_notif["target_url"]

    def test_cron_notifications_include_deep_link_metadata(
        self, client: TestClient, auth_headers
    ):
        from tandem.app import run_scheduled_notifications

        h_a = auth_headers("ada@tandem.app", "Ada")
        self._create_space(client, h_a)
        assert (
            client.patch(
                "/api/notifications/preferences",
                headers=h_a,
                json={"reminder_time": "20:00", "timezone": "UTC"},
            ).status_code
            == 200
        )
        bill = client.post(
            "/api/bills",
            headers=h_a,
            json={"title": "Water Utility", "amount_cents": 8_000_00, "due_day": 30},
        ).json()["bill"]

        now_utc = datetime(2026, 12, 29, 20, 5, tzinfo=UTC)
        asyncio.run(run_scheduled_notifications(client.app.db, now_utc=now_utc))

        notifs = client.get("/api/notifications", headers=h_a).json()["notifications"]
        daily = next(n for n in notifs if n["type"] == "daily_reminder")
        assert daily["entity_type"] == "daily_reminder"
        assert "action=quick-log" in daily["target_url"]

        bill_n = next(n for n in notifs if n["type"] == "bill_due")
        assert bill_n["entity_type"] == "bill"
        assert bill_n["entity_id"] == bill["id"]
        assert "tab=bills" in bill_n["target_url"]

        md = next(n for n in notifs if n["type"] == "money_date")
        assert md["entity_type"] == "money_date"
        assert md["month_key"] == "2026-12"
        assert "tab=money-date" in md["target_url"]
