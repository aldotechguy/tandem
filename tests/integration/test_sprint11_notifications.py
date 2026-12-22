from datetime import UTC, datetime

from fastapi.testclient import TestClient

from tandem.domain.notifications import (
    is_bill_due_soon,
    is_money_date_window,
    should_send_daily_reminder,
    validate_reminder_time,
)


class TestNotificationDomain:
    def test_validate_reminder_time(self):
        assert validate_reminder_time("08:30") == "08:30"
        assert validate_reminder_time("20:00") == "20:00"
        for bad in ("25:00", "8:00", "20:60", "evening"):
            try:
                validate_reminder_time(bad)
                raise AssertionError(f"Expected ValueError for {bad}")
            except ValueError:
                pass

    def test_daily_reminder_skips_if_logged_or_already_sent(self):
        # 19:05 UTC == 20:05 Africa/Lagos (UTC+1)
        now_utc = datetime(2026, 12, 22, 19, 5, tzinfo=UTC)
        send, local_date = should_send_daily_reminder(
            enabled=True,
            reminder_time="20:00",
            tz_name="Africa/Lagos",
            last_daily_sent_date=None,
            logged_today=False,
            now_utc=now_utc,
        )
        assert send is True
        assert local_date == "2026-12-22"

        # Already logged today -> skip
        send_logged, _ = should_send_daily_reminder(
            enabled=True,
            reminder_time="20:00",
            tz_name="Africa/Lagos",
            last_daily_sent_date=None,
            logged_today=True,
            now_utc=now_utc,
        )
        assert send_logged is False

        # Already sent today -> skip
        send_dup, _ = should_send_daily_reminder(
            enabled=True,
            reminder_time="20:00",
            tz_name="Africa/Lagos",
            last_daily_sent_date="2026-12-22",
            logged_today=False,
            now_utc=now_utc,
        )
        assert send_dup is False

    def test_bill_due_soon_and_money_date_window(self):
        dt = datetime(2026, 12, 29, 20, 0, tzinfo=UTC)
        assert is_bill_due_soon(30, None, dt) is True
        assert is_bill_due_soon(30, "2026-12", dt) is False
        assert is_bill_due_soon(10, None, dt) is False
        assert is_money_date_window(dt) is True
        assert is_money_date_window(datetime(2026, 12, 15, 20, 0, tzinfo=UTC)) is False


class TestSprint11NotificationsAPI:
    def _create_space(self, client: TestClient, headers: dict[str, str]) -> dict:
        res = client.post(
            "/api/spaces",
            headers=headers,
            json={
                "name": "Lagos Home",
                "currency": "NGN",
                "monthly_pool_target_cents": 500_000_00,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 500_000_00,
            },
        )
        assert res.status_code == 201, res.text
        return res.json()

    def test_preferences_push_subscription_and_partner_notifications(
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

        # Preferences default & update
        pref_get = client.get("/api/notifications/preferences", headers=h_a)
        assert pref_get.status_code == 200
        assert pref_get.json()["preferences"]["reminder_time"] == "20:00"

        pref_patch = client.patch(
            "/api/notifications/preferences",
            headers=h_a,
            json={
                "reminder_time": "21:00",
                "timezone": "Africa/Lagos",
                "daily_reminder_enabled": True,
                "partner_alerts_enabled": True,
            },
        )
        assert pref_patch.status_code == 200
        assert pref_patch.json()["preferences"]["reminder_time"] == "21:00"
        assert pref_patch.json()["preferences"]["timezone"] == "Africa/Lagos"

        # Invalid time rejected
        bad_pref = client.patch(
            "/api/notifications/preferences",
            headers=h_a,
            json={"reminder_time": "99:99"},
        )
        assert bad_pref.status_code == 422

        # Push subscription register & unsubscribe
        sub_res = client.post(
            "/api/push/subscribe",
            headers=h_a,
            json={
                "endpoint": "https://push.example.com/sub/123",
                "keys": {"p256dh": "pub-key-abc", "auth": "auth-secret-xyz"},
            },
        )
        assert sub_res.status_code == 201
        assert client.get("/api/push/vapid-public-key", headers=h_a).status_code == 200

        # Partner Tunde logs an expense -> Ada gets a partner_activity notification
        tx_res = client.post(
            "/api/transactions",
            headers=h_b,
            json={
                "type": "expense",
                "amount_cents": 12_500_00,
                "title": "Market Run",
                "month_key": "2026-12",
            },
        )
        assert tx_res.status_code == 201

        # Partner Tunde sends a High-Five -> Ada gets notified
        k_res = client.post(
            "/api/kudos",
            headers=h_b,
            json={"message": "Thanks for covering groceries!", "context_label": "2026-12"},
        )
        assert k_res.status_code == 201

        notif_res = client.get("/api/notifications", headers=h_a)
        assert notif_res.status_code == 200
        data = notif_res.json()
        assert data["unread_count"] >= 2
        titles = " ".join(n["title"] + " " + n["body"] for n in data["notifications"])
        assert "Market Run" in titles
        assert "High-Five" in titles or "Thanks for covering groceries" in titles

        # Mark all read
        read_res = client.post("/api/notifications/read", headers=h_a, json={"all": True})
        assert read_res.status_code == 200
        assert client.get("/api/notifications", headers=h_a).json()["unread_count"] == 0

        # Unsubscribe
        del_res = client.request(
            "DELETE",
            "/api/push/unsubscribe",
            headers=h_a,
            json={"endpoint": "https://push.example.com/sub/123"},
        )
        assert del_res.status_code == 200

    def test_cron_reminder_runner_sends_daily_bill_and_money_date_notifications(
        self, client: TestClient, auth_headers
    ):
        h_a = auth_headers("ada@tandem.app", "Ada")
        self._create_space(client, h_a)

        # Configure Ada for 20:00 UTC
        assert (
            client.patch(
                "/api/notifications/preferences",
                headers=h_a,
                json={"reminder_time": "20:00", "timezone": "UTC"},
            ).status_code
            == 200
        )

        # Add an unpaid bill due on Dec 30
        assert (
            client.post(
                "/api/bills",
                headers=h_a,
                json={"title": "PHCN Light", "amount_cents": 25_000_00, "due_day": 30},
            ).status_code
            == 201
        )

        # Run cron endpoint simulation via helper (Dec 29 20:05 UTC)
        import asyncio

        from tandem.app import run_scheduled_notifications

        now_utc = datetime(2026, 12, 29, 20, 5, tzinfo=UTC)
        stats = asyncio.run(run_scheduled_notifications(client.app.db, now_utc=now_utc))
        assert stats["daily_sent"] == 1
        assert stats["bill_alerts"] == 1
        assert stats["money_date_alerts"] == 1

        # Re-running in the same hour does not duplicate daily reminder
        stats2 = asyncio.run(run_scheduled_notifications(client.app.db, now_utc=now_utc))
        assert stats2["daily_sent"] == 0
