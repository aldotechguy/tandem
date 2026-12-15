import pytest

from tandem.domain.cashflow import (
    budget_status,
    compute_bucket_ratio,
    compute_burn_rate,
    compute_safe_to_spend,
    compute_zero_based_unallocated,
)


@pytest.mark.unit
@pytest.mark.regression
class TestSafeToSpend:
    def test_calculates_true_safe_to_spend(self):
        # ₦850,000 pool cash - ₦120,000 unpaid bills - ₦50,000 debt mins - ₦150,000 rent reserve
        safe = compute_safe_to_spend(
            pool_cash_cents=85_000_000,
            unpaid_bills_cents=12_000_000,
            debt_minimums_cents=5_000_000,
            reserved_sinking_cents=15_000_000,
        )
        assert safe == 53_000_000

    def test_returns_negative_when_obligations_exceed_cash(self):
        safe = compute_safe_to_spend(
            pool_cash_cents=10_000_000,
            unpaid_bills_cents=12_000_000,
            debt_minimums_cents=3_000_000,
            reserved_sinking_cents=0,
        )
        assert safe == -5_000_000


@pytest.mark.unit
@pytest.mark.regression
class TestBurnRateAndForecast:
    def test_on_track_burn_rate_mid_month(self):
        # Day 15 of 30 (50% elapsed), spent ₦250,000 of ₦500,000 budget (50% spent)
        res = compute_burn_rate(
            spent_cents=25_000_000,
            total_budget_cents=50_000_000,
            planned_pool_cents=60_000_000,
            day_of_month=15,
            days_in_month=30,
        )
        assert res["month_elapsed_pct"] == 50.0
        assert res["budget_spent_pct"] == 50.0
        assert res["projected_spend_cents"] == 50_000_000
        assert res["projected_surplus_cents"] == 10_000_000
        assert res["pace_status"] == "on_track"

    def test_over_pace_burn_rate(self):
        # Day 10 of 30 (33.3% elapsed), spent ₦400,000 of ₦500,000 (80% spent)
        res = compute_burn_rate(
            spent_cents=40_000_000,
            total_budget_cents=50_000_000,
            planned_pool_cents=50_000_000,
            day_of_month=10,
            days_in_month=30,
        )
        assert res["pace_status"] == "over_pace"
        assert res["projected_spend_cents"] == 120_000_000
        assert res["projected_surplus_cents"] == -70_000_000


@pytest.mark.unit
@pytest.mark.regression
class TestBucketsAndZeroBased:
    def test_50_30_20_bucket_aggregation(self):
        ratio = compute_bucket_ratio(
            needs_cents=50_000_000,
            wants_cents=30_000_000,
            future_cents=20_000_000,
        )
        assert ratio == {"needs_pct": 50.0, "wants_pct": 30.0, "future_pct": 20.0}

    def test_bucket_ratio_handles_zero_total(self):
        assert compute_bucket_ratio(0, 0, 0) == {
            "needs_pct": 0.0,
            "wants_pct": 0.0,
            "future_pct": 0.0,
        }

    def test_zero_based_unallocated_math(self):
        unallocated = compute_zero_based_unallocated(
            planned_pool_cents=85_000_000,
            allocated_caps_cents=50_000_000,
            bills_cents=15_000_000,
            sinking_funds_cents=10_000_000,
            debt_minimums_cents=5_000_000,
            venture_allocations_cents=5_000_000,
        )
        assert unallocated == 0

    def test_budget_cap_status_thresholds(self):
        assert budget_status(5_000_000, 10_000_000) == "under_cap"
        assert budget_status(8_500_000, 10_000_000) == "approaching_cap"
        assert budget_status(10_500_000, 10_000_000) == "over_cap"
