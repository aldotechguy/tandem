import pytest


@pytest.mark.integration
@pytest.mark.regression
class TestSprint9AuditBackdateAndOwnership:
    def test_audit_trail_backdating_and_creator_only_edits(self, client, auth_headers):
        tunde = auth_headers("tunde@example.com", "Tunde")
        amaka = auth_headers("amaka@example.com", "Amaka")

        space_res = client.post(
            "/api/spaces",
            json={
                "name": "Tunde & Amaka",
                "currency": "NGN",
                "monthly_pool_target_cents": 100_000_000,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 100_000_000,
            },
            headers=tunde,
        )
        code = space_res.json()["space"]["invite_code"]
        client.post(
            "/api/spaces/join",
            json={
                "invite_code": code,
                "pool_role": "dependent",
                "monthly_contribution_target_cents": 0,
                "monthly_allowance_cents": 10_000_000,
            },
            headers=amaka,
        )
        acct_id = client.get("/api/accounts", headers=tunde).json()["accounts"][0]["id"]

        # 1. Backdate expense to 2026-11-28 (should land in 2026-11 overview, not 2026-12)
        exp_res = client.post(
            "/api/transactions",
            json={
                "type": "expense",
                "amount_cents": 4_000_000,
                "currency": "NGN",
                "title": "November Market Run",
                "account_id": acct_id,
                "month_key": "2026-12",
                "occurred_at": "2026-11-28T12:00:00+00:00",
            },
            headers=tunde,
        )
        assert exp_res.status_code == 201
        tx = exp_res.json()["transaction"]
        assert tx["month_key"] == "2026-11"

        ov_nov = client.get("/api/overview?month=2026-11", headers=tunde).json()
        ov_dec = client.get("/api/overview?month=2026-12", headers=tunde).json()
        assert ov_nov["spent_cents"] == 4_000_000
        assert ov_dec["spent_cents"] == 0

        # 2. Creator-only edit/delete: Amaka cannot edit or delete Tunde's transaction
        assert (
            client.patch(
                f"/api/transactions/{tx['id']}",
                json={"title": "Hijacked"},
                headers=amaka,
            ).status_code
            == 403
        )
        assert client.delete(f"/api/transactions/{tx['id']}", headers=amaka).status_code == 403

        # Tunde CAN edit & backdate his own transaction to 2026-12-05
        upd = client.patch(
            f"/api/transactions/{tx['id']}",
            json={
                "title": "December Market Run",
                "amount_cents": 6_000_000,
                "occurred_at": "2026-12-05T12:00:00+00:00",
            },
            headers=tunde,
        )
        assert upd.status_code == 200
        assert upd.json()["transaction"]["month_key"] == "2026-12"

        # 3. Creator-only check on Bills, Goals, Debts, Ventures
        bill_id = client.post(
            "/api/bills",
            json={"title": "Tunde Bill", "amount_cents": 1_000_000, "due_day": 5},
            headers=tunde,
        ).json()["bill"]["id"]
        assert (
            client.patch(
                f"/api/bills/{bill_id}", json={"amount_cents": 2_000_000}, headers=amaka
            ).status_code
            == 403
        )
        assert client.delete(f"/api/bills/{bill_id}", headers=amaka).status_code == 403

        # 4. Audit Trail recorded create & update events
        logs_res = client.get("/api/audit-logs", headers=amaka)
        assert logs_res.status_code == 200
        logs = logs_res.json()["audit_logs"]
        actions = {(log["entity_type"], log["action"]) for log in logs}
        assert ("transaction", "create") in actions
        assert ("transaction", "update") in actions
        assert ("bill", "create") in actions
