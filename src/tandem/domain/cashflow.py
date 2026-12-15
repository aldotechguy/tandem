from __future__ import annotations


def compute_safe_to_spend(
    *,
    pool_cash_cents: int,
    unpaid_bills_cents: int,
    debt_minimums_cents: int,
    reserved_sinking_cents: int,
) -> int:
    """Compute true Safe-to-Spend after unpaid bills, debt minimums, and sinking reserves."""
    return (
        pool_cash_cents
        - unpaid_bills_cents
        - debt_minimums_cents
        - reserved_sinking_cents
    )


def compute_burn_rate(
    *,
    spent_cents: int,
    total_budget_cents: int,
    planned_pool_cents: int,
    day_of_month: int,
    days_in_month: int,
) -> dict[str, float | int | str]:
    """Compute monthly burn-rate pacing and projected end-of-month surplus/deficit."""
    safe_days = max(1, days_in_month)
    safe_day = max(1, min(day_of_month, safe_days))
    month_elapsed_pct = round((safe_day / safe_days) * 100.0, 1)

    if total_budget_cents > 0:
        budget_spent_pct = round((spent_cents / total_budget_cents) * 100.0, 1)
    else:
        budget_spent_pct = 0.0

    projected_spend_cents = round((spent_cents / safe_day) * safe_days)
    projected_surplus_cents = planned_pool_cents - projected_spend_cents

    delta = budget_spent_pct - month_elapsed_pct
    if delta <= 5.0:
        pace_status = "on_track"
    elif delta <= 15.0:
        pace_status = "caution"
    else:
        pace_status = "over_pace"

    return {
        "month_elapsed_pct": month_elapsed_pct,
        "budget_spent_pct": budget_spent_pct,
        "projected_spend_cents": projected_spend_cents,
        "projected_surplus_cents": projected_surplus_cents,
        "pace_status": pace_status,
    }


def compute_bucket_ratio(
    needs_cents: int,
    wants_cents: int,
    future_cents: int,
) -> dict[str, float]:
    """Compute 50/30/20 Needs / Wants / Future percentage split."""
    total = needs_cents + wants_cents + future_cents
    if total <= 0:
        return {"needs_pct": 0.0, "wants_pct": 0.0, "future_pct": 0.0}
    return {
        "needs_pct": round((needs_cents / total) * 100.0, 1),
        "wants_pct": round((wants_cents / total) * 100.0, 1),
        "future_pct": round((future_cents / total) * 100.0, 1),
    }


def compute_zero_based_unallocated(
    *,
    planned_pool_cents: int,
    allocated_caps_cents: int,
    bills_cents: int,
    sinking_funds_cents: int,
    debt_minimums_cents: int,
    venture_allocations_cents: int,
) -> int:
    """Compute remaining unallocated Naira/cents in a Zero-Based Pool plan."""
    assigned = (
        allocated_caps_cents
        + bills_cents
        + sinking_funds_cents
        + debt_minimums_cents
        + venture_allocations_cents
    )
    return planned_pool_cents - assigned


def budget_status(spent_cents: int, cap_cents: int) -> str:
    """Return semantic cap status: under_cap, approaching_cap, or over_cap."""
    if cap_cents <= 0:
        return "over_cap" if spent_cents > 0 else "under_cap"
    ratio = spent_cents / cap_cents
    if ratio > 1.0:
        return "over_cap"
    if ratio >= 0.8:
        return "approaching_cap"
    return "under_cap"
