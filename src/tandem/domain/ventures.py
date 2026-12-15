from __future__ import annotations

from dataclasses import dataclass

from tandem.domain.currency import convert_to_base_cents


@dataclass(frozen=True)
class VentureSnapshot:
    currency: str
    invested_cents: int
    realized_return_cents: int
    current_valuation_cents: int


def compute_venture_metrics(
    invested_cents: int,
    realized_return_cents: int,
    current_valuation_cents: int,
) -> dict[str, int | float]:
    """Compute per-venture Payback %, Cash-on-Cash Yield %, Net Profit, and Total ROI %."""
    if invested_cents <= 0:
        return {
            "payback_pct": 0.0,
            "cash_yield_pct": 0.0,
            "net_profit_cents": realized_return_cents + current_valuation_cents,
            "total_roi_pct": 0.0,
        }

    payback_pct = round((realized_return_cents / invested_cents) * 100.0, 1)
    net_profit_cents = realized_return_cents + current_valuation_cents - invested_cents
    total_roi_pct = round((net_profit_cents / invested_cents) * 100.0, 1)
    return {
        "payback_pct": payback_pct,
        "cash_yield_pct": payback_pct,
        "net_profit_cents": net_profit_cents,
        "total_roi_pct": total_roi_pct,
    }


def compute_portfolio_summary(
    ventures: list[VentureSnapshot],
    *,
    base_currency: str,
    fx_rates_to_base: dict[str, float],
) -> dict[str, int | float]:
    """Aggregate multi-currency ventures into base currency portfolio analytics."""
    total_invested = 0
    total_realized = 0
    total_valuation = 0

    for v in ventures:
        total_invested += convert_to_base_cents(
            v.invested_cents, v.currency, base_currency, fx_rates_to_base
        )
        total_realized += convert_to_base_cents(
            v.realized_return_cents, v.currency, base_currency, fx_rates_to_base
        )
        total_valuation += convert_to_base_cents(
            v.current_valuation_cents, v.currency, base_currency, fx_rates_to_base
        )

    metrics = compute_venture_metrics(total_invested, total_realized, total_valuation)
    return {
        "base_currency": base_currency,
        "total_invested_cents": total_invested,
        "total_realized_cents": total_realized,
        "total_valuation_cents": total_valuation,
        **metrics,
    }
