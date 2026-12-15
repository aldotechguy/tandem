import pytest


@pytest.mark.integration
@pytest.mark.regression
class TestSprint4GamificationAndMoneyDate:
    def test_effort_equal_xp_challenges_kudos_and_closeout(self, client, auth_headers):
        tunde = auth_headers("tunde@example.com", "Tunde")
        amaka = auth_headers("amaka@example.com", "Amaka")

        space_res = client.post(
            "/api/spaces",
            json={
                "name": "Tunde & Amaka",
                "currency": "NGN",
                "monthly_pool_target_cents": 85_000_000,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 85_000_000,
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

        # Dependent partner logs an expense -> earns +10 XP equally!
        client.post(
            "/api/transactions",
            json={
                "type": "expense",
                "amount_cents": 2_000_000,
                "currency": "NGN",
                "title": "Market Run",
                "account_id": acct_id,
                "month_key": "2026-12",
            },
            headers=amaka,
        )

        # Create a Co-Op Challenge
        ch_res = client.post(
            "/api/challenges",
            json={
                "title": "Log 1 Shared Entry",
                "description": "Kickstart our December tracking streak",
                "rule_type": "tx_count",
                "target_value": 1,
                "xp_reward": 50,
                "month_key": "2026-12",
            },
            headers=amaka,
        )
        assert ch_res.status_code == 201

        gam_res = client.get("/api/gamification?month=2026-12", headers=amaka)
        assert gam_res.status_code == 200
        gam = gam_res.json()
        assert gam["xp_total"] >= 10
        assert gam["active_streak_days"] >= 1
        assert gam["challenges"][0]["completed"] is True

        # Partner Kudos
        kudos_res = client.post(
            "/api/kudos",
            json={
                "message": "Thanks for logging the market run cleanly!",
                "context_label": "Market Run",
            },
            headers=tunde,
        )
        assert kudos_res.status_code == 201
        assert len(client.get("/api/kudos", headers=amaka).json()["kudos"]) == 1

        # Monthly Money Date closeout (+100 XP)
        close_res = client.post(
            "/api/closeouts",
            json={
                "month_key": "2026-12",
                "completed_steps": ["reconcile_pool", "review_bills", "plan_next_month"],
                "surplus_cents": 15_000_000,
                "surplus_allocation_note": "Sweep to Annual Rent Reserve",
            },
            headers=tunde,
        )
        assert close_res.status_code == 200
        assert close_res.json()["closeout"]["month_key"] == "2026-12"
