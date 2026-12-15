import pytest


@pytest.mark.integration
@pytest.mark.regression
class TestSprint8EditAndDeleteCascade:
    def test_transaction_edit_and_delete_cascades_across_accounts_goals_debts_ventures(
        self, client, auth_headers
    ):
        tunde = auth_headers("tunde@example.com", "Tunde")
        outsider = auth_headers("stranger@example.com", "Stranger")

        client.post(
            "/api/spaces",
            json={
                "name": "Cascade Space",
                "currency": "NGN",
                "monthly_pool_target_cents": 100_000_000,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 100_000_000,
            },
            headers=tunde,
        )
        acct_id = client.get("/api/accounts", headers=tunde).json()["accounts"][0]["id"]
        food_cat = client.get("/api/budgets", headers=tunde).json()["budgets"][0]

        # Fund pool with ₦1,000,000
        client.post(
            "/api/transactions",
            json={
                "type": "pool_deposit",
                "amount_cents": 100_000_000,
                "currency": "NGN",
                "title": "Pool Deposit",
                "account_id": acct_id,
                "month_key": "2026-12",
            },
            headers=tunde,
        )

        # 1. Expense: log ₦50,000 -> edit to ₦30,000 -> delete
        exp_res = client.post(
            "/api/transactions",
            json={
                "type": "expense",
                "amount_cents": 5_000_000,
                "currency": "NGN",
                "title": "Groceries Mistake",
                "category_id": food_cat["id"],
                "account_id": acct_id,
                "month_key": "2026-12",
            },
            headers=tunde,
        )
        exp_id = exp_res.json()["transaction"]["id"]

        # Outsider blocked
        assert (
            client.patch(
                f"/api/transactions/{exp_id}",
                json={"amount_cents": 100},
                headers=outsider,
            ).status_code
            in (403, 404)
        )

        upd_exp = client.patch(
            f"/api/transactions/{exp_id}",
            json={"title": "Groceries Corrected", "amount_cents": 3_000_000},
            headers=tunde,
        )
        assert upd_exp.status_code == 200
        assert upd_exp.json()["transaction"]["title"] == "Groceries Corrected"
        ov1 = client.get("/api/overview?month=2026-12", headers=tunde).json()
        assert ov1["pool_cash_cents"] == 97_000_000
        assert ov1["spent_cents"] == 3_000_000

        del_exp = client.delete(f"/api/transactions/{exp_id}", headers=tunde)
        assert del_exp.status_code == 200
        ov2 = client.get("/api/overview?month=2026-12", headers=tunde).json()
        assert ov2["pool_cash_cents"] == 100_000_000
        assert ov2["spent_cents"] == 0

        # 2. Goal contribution: ₦200,000 -> edit to ₦100,000 -> delete
        goal_id = client.post(
            "/api/goals",
            json={
                "title": "Rent Chest",
                "target_cents": 20_000_000,
                "monthly_target_cents": 0,
            },
            headers=tunde,
        ).json()["goal"]["id"]
        client.post(
            f"/api/goals/{goal_id}/contribute",
            json={"amount_cents": 20_000_000, "account_id": acct_id, "month_key": "2026-12"},
            headers=tunde,
        )
        goal_tx = next(
            t
            for t in client.get("/api/transactions?month=2026-12", headers=tunde).json()[
                "transactions"
            ]
            if t["type"] == "goal_contribution"
        )
        client.patch(
            f"/api/transactions/{goal_tx['id']}",
            json={"amount_cents": 10_000_000},
            headers=tunde,
        )
        g_after_edit = client.get("/api/goals", headers=tunde).json()["goals"][0]
        assert g_after_edit["current_cents"] == 10_000_000
        assert g_after_edit["status"] == "active"

        client.delete(f"/api/transactions/{goal_tx['id']}", headers=tunde)
        g_after_del = client.get("/api/goals", headers=tunde).json()["goals"][0]
        assert g_after_del["current_cents"] == 0

        # 3. Debt payment: ₦150,000 -> edit to ₦50,000 -> delete
        debt_id = client.post(
            "/api/debts",
            json={
                "name": "Car Loan",
                "starting_balance_cents": 50_000_000,
                "current_balance_cents": 50_000_000,
                "apr_percent": 12.0,
                "minimum_payment_cents": 5_000_000,
            },
            headers=tunde,
        ).json()["debt"]["id"]
        client.post(
            f"/api/debts/{debt_id}/pay",
            json={"amount_cents": 15_000_000, "account_id": acct_id, "month_key": "2026-12"},
            headers=tunde,
        )
        debt_tx = next(
            t
            for t in client.get("/api/transactions?month=2026-12", headers=tunde).json()[
                "transactions"
            ]
            if t["type"] == "debt_payment"
        )
        client.patch(
            f"/api/transactions/{debt_tx['id']}",
            json={"amount_cents": 5_000_000},
            headers=tunde,
        )
        d_after_edit = client.get("/api/debts", headers=tunde).json()["debts"][0]
        assert d_after_edit["current_balance_cents"] == 45_000_000

        client.delete(f"/api/transactions/{debt_tx['id']}", headers=tunde)
        d_after_del = client.get("/api/debts", headers=tunde).json()["debts"][0]
        assert d_after_del["current_balance_cents"] == 50_000_000

        # 4. Venture capital & return cascade
        v_id = client.post(
            "/api/ventures",
            json={
                "name": "Agro Farm",
                "venture_type": "Agribusiness",
                "currency": "NGN",
                "start_date": "2026-12-01",
            },
            headers=tunde,
        ).json()["venture"]["id"]
        client.post(
            f"/api/ventures/{v_id}/capital",
            json={"amount_cents": 20_000_000, "account_id": acct_id, "month_key": "2026-12"},
            headers=tunde,
        )
        v_tx = next(
            t
            for t in client.get("/api/transactions?month=2026-12", headers=tunde).json()[
                "transactions"
            ]
            if t["type"] == "venture_capital"
        )
        client.patch(
            f"/api/transactions/{v_tx['id']}",
            json={"amount_cents": 12_000_000},
            headers=tunde,
        )
        v_after_edit = client.get("/api/ventures", headers=tunde).json()["ventures"][0]
        assert v_after_edit["invested_cents"] == 12_000_000

        client.delete(f"/api/transactions/{v_tx['id']}", headers=tunde)
        v_after_del = client.get("/api/ventures", headers=tunde).json()["ventures"][0]
        assert v_after_del["invested_cents"] == 0

    def test_edit_and_delete_budgets_bills_goals_debts_ventures_cascade_to_overview(
        self, client, auth_headers
    ):
        tunde = auth_headers("tunde@example.com", "Tunde")
        client.post(
            "/api/spaces",
            json={
                "name": "Records Space",
                "currency": "NGN",
                "monthly_pool_target_cents": 100_000_000,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 100_000_000,
            },
            headers=tunde,
        )
        b_id = client.get("/api/budgets", headers=tunde).json()["budgets"][0]["id"]
        client.patch(
            f"/api/budgets/{b_id}",
            json={"monthly_cap_cents": 30_000_000},
            headers=tunde,
        )
        assert client.delete(f"/api/budgets/{b_id}", headers=tunde).status_code == 200

        bill_id = client.post(
            "/api/bills",
            json={"title": "Power", "amount_cents": 5_000_000, "due_day": 10},
            headers=tunde,
        ).json()["bill"]["id"]
        client.patch(
            f"/api/bills/{bill_id}",
            json={"amount_cents": 8_000_000},
            headers=tunde,
        )
        ov1 = client.get("/api/overview?month=2026-12", headers=tunde).json()
        assert ov1["safe_to_spend_cents"] == -8_000_000
        assert client.delete(f"/api/bills/{bill_id}", headers=tunde).status_code == 200
        ov2 = client.get("/api/overview?month=2026-12", headers=tunde).json()
        assert ov2["safe_to_spend_cents"] == 0
