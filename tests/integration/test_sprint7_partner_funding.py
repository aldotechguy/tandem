import pytest


@pytest.mark.integration
@pytest.mark.regression
class TestSprint7PartnerWalletsAndFunding:
    def test_fund_dependent_partner_and_self_and_pay_bill_from_wallet(
        self, client, auth_headers
    ):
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
        join_res = client.post(
            "/api/spaces/join",
            json={
                "invite_code": code,
                "pool_role": "dependent",
                "monthly_contribution_target_cents": 0,
                "monthly_allowance_cents": 10_000_000,
            },
            headers=amaka,
        )
        members = join_res.json()["members"]
        tunde_uid = next(m["user_id"] for m in members if m["email"] == "tunde@example.com")
        amaka_uid = next(m["user_id"] for m in members if m["email"] == "amaka@example.com")

        # Both partners should have Personal Wallets + Shared Pool
        accounts = client.get("/api/accounts", headers=tunde).json()["accounts"]
        pool_acct = next(a for a in accounts if a["is_shared"] == 1)
        amaka_wallet = next(a for a in accounts if a["owner_uid"] == amaka_uid)
        tunde_wallet = next(a for a in accounts if a["owner_uid"] == tunde_uid)
        assert amaka_wallet["balance_cents"] == 0
        assert tunde_wallet["balance_cents"] == 0

        # Fund Shared Pool with ₦500,000
        client.post(
            "/api/transactions",
            json={
                "type": "pool_deposit",
                "amount_cents": 50_000_000,
                "currency": "NGN",
                "title": "Pool Deposit",
                "account_id": pool_acct["id"],
                "month_key": "2026-12",
            },
            headers=tunde,
        )

        # 1. Tunde funds Amaka's wallet ₦100,000 from Shared Pool
        fund_amaka = client.post(
            f"/api/partners/{amaka_uid}/fund",
            json={
                "amount_cents": 10_000_000,
                "source": "pool",
                "month_key": "2026-12",
                "note": "Monthly Allowance",
            },
            headers=tunde,
        )
        assert fund_amaka.status_code == 200
        assert fund_amaka.json()["wallet"]["balance_cents"] == 10_000_000

        # 2. Tunde funds his OWN personal wallet ₦50,000 from External income
        fund_self = client.post(
            f"/api/partners/{tunde_uid}/fund",
            json={
                "amount_cents": 5_000_000,
                "source": "external",
                "month_key": "2026-12",
                "note": "Personal pocket money",
            },
            headers=tunde,
        )
        assert fund_self.status_code == 200
        assert fund_self.json()["wallet"]["balance_cents"] == 5_000_000

        # Verify overview reflects pool_cash = ₦400,000 and both wallet balances
        ov = client.get("/api/overview?month=2026-12", headers=amaka).json()
        assert ov["pool_cash_cents"] == 40_000_000
        wallets = {p["user_id"]: p["wallet_balance_cents"] for p in ov["partner_funding"]}
        assert wallets[amaka_uid] == 10_000_000
        assert wallets[tunde_uid] == 5_000_000

        # 3. Amaka creates & pays her own bill (₦25,000) using her Personal Wallet
        bill_res = client.post(
            "/api/bills",
            json={
                "title": "Amaka Phone & Data",
                "amount_cents": 2_500_000,
                "due_day": 15,
                "account_id": amaka_wallet["id"],
            },
            headers=amaka,
        )
        assert bill_res.status_code == 201
        bill_id = bill_res.json()["bill"]["id"]

        pay_res = client.post(
            f"/api/bills/{bill_id}/pay",
            json={"month_key": "2026-12", "account_id": amaka_wallet["id"]},
            headers=amaka,
        )
        assert pay_res.status_code == 200

        # Amaka's wallet is now ₦75,000; Shared Pool remains ₦400,000
        ov2 = client.get("/api/overview?month=2026-12", headers=amaka).json()
        assert ov2["pool_cash_cents"] == 40_000_000
        wallets2 = {p["user_id"]: p["wallet_balance_cents"] for p in ov2["partner_funding"]}
        assert wallets2[amaka_uid] == 7_500_000

    def test_outsider_cannot_fund_another_space_partner(self, client, auth_headers):
        tunde = auth_headers("tunde@example.com", "Tunde")
        outsider = auth_headers("stranger@example.com", "Stranger")
        res = client.post(
            "/api/spaces",
            json={
                "name": "Private Space",
                "currency": "NGN",
                "monthly_pool_target_cents": 50_000_000,
                "pool_role": "contributor",
            },
            headers=tunde,
        )
        tunde_uid = res.json()["members"][0]["user_id"]
        resp = client.post(
            f"/api/partners/{tunde_uid}/fund",
            json={"amount_cents": 1_000_000, "source": "pool", "month_key": "2026-12"},
            headers=outsider,
        )
        assert resp.status_code in (403, 404)
