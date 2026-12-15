import pytest


@pytest.mark.integration
@pytest.mark.regression
class TestSprint3BillsDebtsVentures:
    def test_bills_goals_debts_and_ventures_end_to_end(self, client, auth_headers):
        tunde = auth_headers("tunde@example.com", "Tunde")
        space_res = client.post(
            "/api/spaces",
            json={
                "name": "Wealth Builders",
                "currency": "NGN",
                "monthly_pool_target_cents": 100_000_000,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 100_000_000,
            },
            headers=tunde,
        )
        assert space_res.status_code == 201
        acct_id = client.get("/api/accounts", headers=tunde).json()["accounts"][0]["id"]

        # Fund pool with ₦1,000,000
        client.post(
            "/api/transactions",
            json={
                "type": "pool_deposit",
                "amount_cents": 100_000_000,
                "currency": "NGN",
                "title": "December Pool",
                "account_id": acct_id,
                "month_key": "2026-12",
            },
            headers=tunde,
        )

        # 1. Recurring Bill: Starlink Internet ₦45,000
        bill_res = client.post(
            "/api/bills",
            json={
                "title": "Starlink Internet",
                "amount_cents": 4_500_000,
                "due_day": 15,
                "account_id": acct_id,
            },
            headers=tunde,
        )
        assert bill_res.status_code == 201
        bill_id = bill_res.json()["bill"]["id"]

        pay_bill = client.post(
            f"/api/bills/{bill_id}/pay",
            json={"month_key": "2026-12"},
            headers=tunde,
        )
        assert pay_bill.status_code == 200
        assert pay_bill.json()["bill"]["last_paid_month_key"] == "2026-12"

        # 2. Savings Goal: Annual Rent Sinking Fund
        goal_res = client.post(
            "/api/goals",
            json={
                "title": "Annual Rent Sinking Fund",
                "target_cents": 250_000_000,
                "monthly_target_cents": 20_000_000,
            },
            headers=tunde,
        )
        assert goal_res.status_code == 201
        goal_id = goal_res.json()["goal"]["id"]

        contrib_res = client.post(
            f"/api/goals/{goal_id}/contribute",
            json={"amount_cents": 20_000_000, "account_id": acct_id, "month_key": "2026-12"},
            headers=tunde,
        )
        assert contrib_res.status_code == 200
        assert contrib_res.json()["goal"]["current_cents"] == 20_000_000

        # 3. Debt + Payoff Simulator
        debt_res = client.post(
            "/api/debts",
            json={
                "name": "Car Loan",
                "lender": "Access Bank",
                "starting_balance_cents": 120_000_000,
                "current_balance_cents": 100_000_000,
                "apr_percent": 18.0,
                "minimum_payment_cents": 10_000_000,
                "due_day": 25,
                "owner_type": "shared",
            },
            headers=tunde,
        )
        assert debt_res.status_code == 201
        debt_id = debt_res.json()["debt"]["id"]

        pay_debt = client.post(
            f"/api/debts/{debt_id}/pay",
            json={"amount_cents": 15_000_000, "account_id": acct_id, "month_key": "2026-12"},
            headers=tunde,
        )
        assert pay_debt.status_code == 200
        assert pay_debt.json()["debt"]["current_balance_cents"] == 85_000_000

        sim_res = client.get(
            "/api/debts/simulate?strategy=avalanche&extra_cents=5000000",
            headers=tunde,
        )
        assert sim_res.status_code == 200
        assert sim_res.json()["months_to_debt_free"] > 0

        # 4. Venture + Capital Injection + Realized Return + Valuation
        v_res = client.post(
            "/api/ventures",
            json={
                "name": "Agro-Processing Co-op",
                "venture_type": "Agribusiness",
                "currency": "NGN",
                "start_date": "2026-12-01",
            },
            headers=tunde,
        )
        assert v_res.status_code == 201
        v_id = v_res.json()["venture"]["id"]

        client.post(
            f"/api/ventures/{v_id}/capital",
            json={"amount_cents": 30_000_000, "account_id": acct_id, "month_key": "2026-12"},
            headers=tunde,
        )
        ret_res = client.post(
            f"/api/ventures/{v_id}/return",
            json={
                "amount_cents": 15_000_000,
                "account_id": acct_id,
                "month_key": "2026-12",
                "sweep_target": "pool",
            },
            headers=tunde,
        )
        assert ret_res.status_code == 200
        assert ret_res.json()["venture"]["metrics"]["payback_pct"] == 50.0
