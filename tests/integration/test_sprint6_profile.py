import pytest


@pytest.mark.integration
@pytest.mark.regression
class TestSprint6ProfileAndThemes:
    def test_update_profile_syncs_user_and_member_and_validates_theme(self, client, auth_headers):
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

        # Default gender_theme is neutral
        me_a = client.get("/api/me", headers=tunde).json()
        assert me_a["gender_theme"] == "neutral"

        # Partner A picks masculine look & updates display name
        upd_a = client.patch(
            "/api/profile",
            json={
                "display_name": "Tunde A.",
                "gender_theme": "masculine",
                "pool_role": "contributor",
                "monthly_contribution_target_cents": 90_000_000,
            },
            headers=tunde,
        )
        assert upd_a.status_code == 200
        assert upd_a.json()["user"]["display_name"] == "Tunde A."
        assert upd_a.json()["user"]["gender_theme"] == "masculine"

        # Partner B picks feminine look & updates allowance
        upd_b = client.patch(
            "/api/profile",
            json={
                "display_name": "Amaka B.",
                "gender_theme": "feminine",
                "pool_role": "dependent",
                "monthly_allowance_cents": 15_000_000,
            },
            headers=amaka,
        )
        assert upd_b.status_code == 200
        assert upd_b.json()["user"]["gender_theme"] == "feminine"

        # Verify member display names synced in space bundle
        bundle = client.get("/api/spaces/current", headers=tunde).json()
        names = {m["email"]: m["display_name"] for m in bundle["members"]}
        assert names["tunde@example.com"] == "Tunde A."
        assert names["amaka@example.com"] == "Amaka B."

        # Invalid theme rejected
        bad = client.patch(
            "/api/profile",
            json={"gender_theme": "invalid_theme"},
            headers=tunde,
        )
        assert bad.status_code == 422
