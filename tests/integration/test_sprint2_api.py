import pytest


@pytest.mark.integration
@pytest.mark.regression
class TestSprint2CashflowAndLedger:
    def test_budgets_transactions_overview_and_csv_export(self, client, auth_headers):
        tunde = auth_headers("tunde@example.com", "Tunde")
        amaka = auth_headers("amaka@example.com", "Amaka")

        # Create space + pair dependent partner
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
        assert space_res.status_code == 201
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

        # Default Nigerian categories & Shared Pool account should be seeded
        budgets_res = client.get("/api/budgets", headers=tunde)
        assert budgets_res.status_code == 200
        budgets = budgets_res.json()["budgets"]
        assert len(budgets) >= 4
        food_cat = next(b for b in budgets if b["bucket"] == "needs")

        accounts_res = client.get("/api/accounts", headers=tunde)
        assert accounts_res.status_code == 200
        pool_acct = accounts_res.json()["accounts"][0]

        # Deposit ₦850,000 into Shared Pool
        dep_res = client.post(
            "/api/transactions",
            json={
                "type": "pool_deposit",
                "amount_cents": 85_000_000,
                "currency": "NGN",
                "title": "December Pool Funding",
                "account_id": pool_acct["id"],
                "month_key": "2026-12",
            },
            headers=tunde,
        )
        assert dep_res.status_code == 201

        # Dependent partner logs an expense (₦45,000 groceries)
        exp_res = client.post(
            "/api/transactions",
            json={
                "type": "expense",
                "amount_cents": 4_500_000,
                "currency": "NGN",
                "title": "Shoprite Groceries",
                "category_id": food_cat["id"],
                "account_id": pool_acct["id"],
                "month_key": "2026-12",
            },
            headers=amaka,
        )
        assert exp_res.status_code == 201

        # Mission Control Overview
        ov_res = client.get("/api/overview?month=2026-12", headers=amaka)
        assert ov_res.status_code == 200
        ov = ov_res.json()
        assert ov["pool_cash_cents"] == 80_500_000
        assert ov["safe_to_spend_cents"] == 80_500_000
        assert ov["pool_funded_cents"] == 85_000_000
        assert ov["spent_cents"] == 4_500_000

        # Dependent partner has zero shortfall
        dep_member = next(m for m in ov["partner_funding"] if m["pool_role"] == "dependent")
        assert dep_member["shortfall_cents"] == 0

        # Filterable Ledger + CSV export
        tx_res = client.get("/api/transactions?month=2026-12&type=expense", headers=tunde)
        assert tx_res.status_code == 200
        assert len(tx_res.json()["transactions"]) == 1

        csv_res = client.get("/api/transactions/export.csv?month=2026-12", headers=tunde)
        assert csv_res.status_code == 200
        assert "Shoprite Groceries" in csv_res.text
        assert "text/csv" in csv_res.headers["content-type"]

    def test_outsider_cannot_access_budgets_or_transactions(self, client, auth_headers):
        tunde = auth_headers("tunde@example.com", "Tunde")
        outsider = auth_headers("stranger@example.com", "Stranger")

        client.post(
            "/api/spaces",
            json={
                "name": "Private Space",
                "currency": "NGN",
                "monthly_pool_target_cents": 50_000_000,
                "pool_role": "contributor",
            },
            headers=tunde,
        )
        # Outsider has no active space -> 404/403
        assert client.get("/api/budgets", headers=outsider).status_code in (403, 404)
        assert client.get("/api/overview?month=2026-12", headers=outsider).status_code in (403, 404)

    def test_unassigned_zero_based_balance_updates_with_packs_bills_and_debts(
        self, client, auth_headers
    ):
        tunde = auth_headers("tunde@example.com", "Tunde")
        client.post(
            "/api/spaces",
            json={
                "name": "Zero-Based Test",
                "currency": "NGN",
                "monthly_pool_target_cents": 85_000_000,  # ₦850,000
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 85_000_000,
            },
            headers=tunde,
        )
        # Default seeded Supply Packs = ₦725,000 -> Unassigned = ₦125,000
        ov1 = client.get("/api/overview?month=2026-12", headers=tunde).json()
        assert ov1["total_budget_cents"] == 72_500_000
        assert ov1["unallocated_cents"] == 12_500_000

        # Add Supply Pack (₦50,000), Unpaid Bill (₦25,000), Debt Minimum (₦10,000)
        client.post(
            "/api/budgets",
            json={"name": "Medical", "bucket": "needs", "monthly_cap_cents": 5_000_000},
            headers=tunde,
        )
        client.post(
            "/api/bills",
            json={"title": "Internet", "amount_cents": 2_500_000, "due_day": 15},
            headers=tunde,
        )
        client.post(
            "/api/debts",
            json={
                "name": "Phone Plan",
                "starting_balance_cents": 10_000_000,
                "current_balance_cents": 10_000_000,
                "apr_percent": 0.0,
                "minimum_payment_cents": 1_000_000,
            },
            headers=tunde,
        )

        ov2 = client.get("/api/overview?month=2026-12", headers=tunde).json()
        assert ov2["unallocated_cents"] == 4_000_000  # ₦40,000 remaining

    def test_custom_pool_target_scales_seeded_packs_and_syncs_on_profile_update(
        self, client, auth_headers
    ):
        tunde = auth_headers("tunde@example.com", "Tunde")
        client.post(
            "/api/spaces",
            json={
                "name": "Custom Pool",
                "currency": "NGN",
                "monthly_pool_target_cents": 20_000_000,  # ₦200,000
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 20_000_000,
            },
            headers=tunde,
        )
        ov1 = client.get("/api/overview?month=2026-12", headers=tunde).json()
        # Seeded packs scale proportionally (~85.3%), so Unassigned is positive
        assert ov1["total_budget_cents"] < 20_000_000
        assert ov1["unallocated_cents"] > 0

        # Updating contributor target in Profile updates space pool target & Unassigned
        client.patch(
            "/api/profile",
            json={
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 30_000_000,  # ₦300,000
            },
            headers=tunde,
        )
        ov2 = client.get("/api/overview?month=2026-12", headers=tunde).json()
        assert ov2["pool_target_cents"] == 30_000_000
        assert ov2["unallocated_cents"] == ov1["unallocated_cents"] + 10_000_000
