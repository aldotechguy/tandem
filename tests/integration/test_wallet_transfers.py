from fastapi.testclient import TestClient


class TestWalletToPoolAndPartnerTransfers:
    def _create_space(self, client: TestClient, headers: dict[str, str]) -> dict:
        res = client.post(
            "/api/spaces",
            headers=headers,
            json={
                "name": "Wallet Flow Camp",
                "currency": "NGN",
                "monthly_pool_target_cents": 500_000_00,
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 500_000_00,
            },
        )
        assert res.status_code == 201, res.text
        return res.json()

    def test_fund_partner_from_my_wallet_and_pool_from_my_wallet_with_cascade(
        self, client: TestClient, auth_headers
    ):
        h_a = auth_headers("ada@tandem.app", "Ada")
        h_b = auth_headers("tunde@tandem.app", "Tunde")
        created = self._create_space(client, h_a)
        ada_id = created["members"][0]["user_id"]
        invite_code = created["space"]["invite_code"]

        join_res = client.post(
            "/api/spaces/join",
            headers=h_b,
            json={"invite_code": invite_code, "pool_role": "dependent"},
        )
        assert join_res.status_code == 200
        tunde_id = next(
            m["user_id"]
            for m in join_res.json()["members"]
            if m["email"] == "tunde@tandem.app"
        )

        # Seed Ada's personal wallet with external ₦100,000
        seed_res = client.post(
            f"/api/partners/{ada_id}/fund",
            headers=h_a,
            json={
                "amount_cents": 100_000_00,
                "source": "external",
                "month_key": "2026-12",
                "note": "Side Gig",
            },
        )
        assert seed_res.status_code == 200
        ada_wallet_id = seed_res.json()["wallet"]["id"]

        # 1) Ada funds Tunde's wallet with ₦30,000 FROM MY WALLET
        p2p_res = client.post(
            f"/api/partners/{tunde_id}/fund",
            headers=h_a,
            json={
                "amount_cents": 30_000_00,
                "source": "my_wallet",
                "month_key": "2026-12",
                "note": "Allowance from wallet",
            },
        )
        assert p2p_res.status_code == 200, p2p_res.text

        accts = client.get("/api/accounts", headers=h_a).json()["accounts"]
        pool = next(a for a in accts if a["is_shared"] == 1)
        ada_w = next(a for a in accts if a["id"] == ada_wallet_id)
        tunde_w = next(a for a in accts if a.get("owner_uid") == tunde_id)
        assert pool["balance_cents"] == 0
        assert ada_w["balance_cents"] == 70_000_00
        assert tunde_w["balance_cents"] == 30_000_00

        # 2) Ada funds the Shared Pool with ₦80,000 FROM HER WALLET (goes negative to -₦10,000)
        pool_tx = client.post(
            "/api/transactions",
            headers=h_a,
            json={
                "type": "pool_deposit",
                "amount_cents": 80_000_00,
                "currency": "NGN",
                "title": "Pool top-up from wallet",
                "account_id": pool["id"],
                "source_account_id": ada_wallet_id,
                "month_key": "2026-12",
            },
        )
        assert pool_tx.status_code == 201, pool_tx.text
        pool_tx_id = pool_tx.json()["transaction"]["id"]

        accts2 = client.get("/api/accounts", headers=h_a).json()["accounts"]
        pool2 = next(a for a in accts2 if a["id"] == pool["id"])
        ada_w2 = next(a for a in accts2 if a["id"] == ada_wallet_id)
        assert pool2["balance_cents"] == 80_000_00
        assert ada_w2["balance_cents"] == -10_000_00

        # Counts toward Ada's monthly pool contribution on Basecamp overview
        ov = client.get("/api/overview?month=2026-12", headers=h_a).json()
        ada_pf = next(p for p in ov["partner_funding"] if p["user_id"] == ada_id)
        assert ada_pf["contributed_cents"] == 80_000_00

        # 3) Deleting the pool deposit reverses both Shared Pool and Ada's wallet cleanly
        assert client.delete(f"/api/transactions/{pool_tx_id}", headers=h_a).status_code == 200
        accts3 = client.get("/api/accounts", headers=h_a).json()["accounts"]
        pool3 = next(a for a in accts3 if a["id"] == pool["id"])
        ada_w3 = next(a for a in accts3 if a["id"] == ada_wallet_id)
        assert pool3["balance_cents"] == 0
        assert ada_w3["balance_cents"] == 70_000_00
