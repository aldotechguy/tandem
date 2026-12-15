import pytest

from tandem.domain.debts import DebtInput, simulate_payoff


@pytest.mark.unit
@pytest.mark.regression
class TestDebtPayoffStrategist:
    def test_avalanche_saves_more_interest_than_snowball(self):
        debts = [
            DebtInput(
                id="d1",
                name="Small 0% Family Loan",
                current_balance_cents=10_000_000,
                apr_percent=0.0,
                minimum_payment_cents=1_000_000,
            ),
            DebtInput(
                id="d2",
                name="High-APR Credit Line",
                current_balance_cents=30_000_000,
                apr_percent=28.0,
                minimum_payment_cents=2_000_000,
            ),
        ]
        avalanche = simulate_payoff(debts, extra_monthly_cents=3_000_000, strategy="avalanche")
        snowball = simulate_payoff(debts, extra_monthly_cents=3_000_000, strategy="snowball")

        assert avalanche["payoff_order"][0] == "d2"
        assert snowball["payoff_order"][0] == "d1"
        assert avalanche["total_interest_cents"] <= snowball["total_interest_cents"]
        assert avalanche["months_to_debt_free"] > 0

    def test_zero_debts_returns_zero_months(self):
        res = simulate_payoff([], extra_monthly_cents=5_000_000, strategy="avalanche")
        assert res["months_to_debt_free"] == 0
        assert res["total_interest_cents"] == 0
        assert res["payoff_order"] == []
