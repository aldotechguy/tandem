from __future__ import annotations

from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True)
class DebtInput:
    id: str
    name: str
    current_balance_cents: int
    apr_percent: float
    minimum_payment_cents: int


def simulate_payoff(
    debts: list[DebtInput],
    *,
    extra_monthly_cents: int = 0,
    strategy: Literal["avalanche", "snowball"] = "avalanche",
    max_months: int = 360,
) -> dict:
    """Simulate Avalanche (highest APR) vs Snowball (lowest balance) debt payoff."""
    active = [
        {
            "id": d.id,
            "name": d.name,
            "balance": d.current_balance_cents,
            "apr": max(0.0, d.apr_percent),
            "min_pay": max(0, d.minimum_payment_cents),
        }
        for d in debts
        if d.current_balance_cents > 0
    ]
    if not active:
        return {
            "strategy": strategy,
            "months_to_debt_free": 0,
            "total_interest_cents": 0,
            "payoff_order": [],
        }

    def sort_key(item: dict) -> tuple:
        if strategy == "avalanche":
            return (-item["apr"], item["balance"])
        return (item["balance"], -item["apr"])

    months = 0
    total_interest_cents = 0
    payoff_order: list[str] = []

    while active and months < max_months:
        months += 1
        # Accrue monthly interest
        for item in active:
            if item["apr"] > 0:
                interest = round(item["balance"] * (item["apr"] / 100.0 / 12.0))
                item["balance"] += interest
                total_interest_cents += interest

        # Pay minimums first
        snowball_pool = max(0, extra_monthly_cents)
        for item in active:
            payment = min(item["balance"], item["min_pay"])
            item["balance"] -= payment

        # Apply extra / snowball pool in priority order
        active.sort(key=sort_key)
        for item in active:
            if snowball_pool <= 0:
                break
            if item["balance"] > 0:
                extra = min(item["balance"], snowball_pool)
                item["balance"] -= extra
                snowball_pool -= extra

        still_active = []
        for item in active:
            if item["balance"] <= 0:
                payoff_order.append(item["id"])
            else:
                still_active.append(item)
        active = still_active

    return {
        "strategy": strategy,
        "months_to_debt_free": months,
        "total_interest_cents": total_interest_cents,
        "payoff_order": payoff_order,
    }
