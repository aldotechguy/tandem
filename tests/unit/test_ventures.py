import pytest

from tandem.domain.ventures import (
    VentureSnapshot,
    compute_portfolio_summary,
    compute_venture_metrics,
)


@pytest.mark.unit
@pytest.mark.regression
class TestVentureMetrics:
    def test_computes_payback_net_profit_and_total_roi(self):
        # Invested ₦600,000, Realized ₦450,000, Current Valuation ₦300,000
        m = compute_venture_metrics(
            invested_cents=60_000_000,
            realized_return_cents=45_000_000,
            current_valuation_cents=30_000_000,
        )
        assert m["payback_pct"] == 75.0
        assert m["cash_yield_pct"] == 75.0
        assert m["net_profit_cents"] == 15_000_000
        assert m["total_roi_pct"] == 25.0

    def test_handles_zero_invested_without_division_error(self):
        m = compute_venture_metrics(0, 0, 0)
        assert m["payback_pct"] == 0.0
        assert m["total_roi_pct"] == 0.0

    def test_multi_currency_portfolio_summary(self):
        ventures = [
            VentureSnapshot(
                currency="NGN",
                invested_cents=50_000_000,
                realized_return_cents=25_000_000,
                current_valuation_cents=40_000_000,
            ),
            VentureSnapshot(
                currency="USD",
                invested_cents=100_000,  # $1,000 -> ₦1,600,000
                realized_return_cents=20_000,  # $200 -> ₦320,000
                current_valuation_cents=100_000,  # $1,000 -> ₦1,600,000
            ),
        ]
        summary = compute_portfolio_summary(
            ventures,
            base_currency="NGN",
            fx_rates_to_base={"USD": 1600.0},
        )
        assert summary["total_invested_cents"] == 210_000_000
        assert summary["total_realized_cents"] == 57_000_000
        assert summary["total_valuation_cents"] == 200_000_000
        assert summary["net_profit_cents"] == 47_000_000
