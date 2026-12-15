from __future__ import annotations

from datetime import date

ACTION_XP: dict[str, int] = {
    "expense": 10,
    "pool_deposit": 10,
    "transfer": 10,
    "bill_paid": 25,
    "under_cap_category": 40,
    "venture_capital": 40,
    "venture_return": 40,
    "debt_payment": 50,
    "goal_contribution": 50,
    "money_date_closeout": 100,
}

MASTERY_RANKS: list[tuple[int, int, str]] = [
    (1, 0, "First Alignment"),
    (2, 150, "Pool Builders"),
    (3, 400, "Burn-Rate Navigators"),
    (4, 750, "Bill & Reserve Keepers"),
    (5, 1200, "Zero-Based Tacticians"),
    (6, 1750, "Debt-Slaying Duo"),
    (7, 2400, "Sinking Fund Strategists"),
    (8, 3200, "Venture Capitalists"),
    (9, 4100, "Cash-Flow Commanders"),
    (10, 5000, "Wealth & Cash-Flow Architects"),
]


def xp_for_action(action_type: str) -> int:
    """Return Effort-Equal XP for a financial action."""
    return ACTION_XP.get(action_type, 10)


def compute_mastery_rank(xp_total: int) -> dict[str, int | float | str]:
    """Compute Couple Mastery Rank (1-10) and progress toward the next rank."""
    safe_xp = max(0, xp_total)
    current_rank = MASTERY_RANKS[0]
    next_rank: tuple[int, int, str] | None = MASTERY_RANKS[1]

    for idx, entry in enumerate(MASTERY_RANKS):
        if safe_xp >= entry[1]:
            current_rank = entry
            next_rank = MASTERY_RANKS[idx + 1] if idx + 1 < len(MASTERY_RANKS) else None

    if next_rank is None:
        return {
            "rank": current_rank[0],
            "title": current_rank[2],
            "xp_total": safe_xp,
            "next_rank_xp": current_rank[1],
            "progress_pct": 100.0,
        }

    span = max(1, next_rank[1] - current_rank[1])
    progress = round(((safe_xp - current_rank[1]) / span) * 100.0, 1)
    return {
        "rank": current_rank[0],
        "title": current_rank[2],
        "xp_total": safe_xp,
        "next_rank_xp": next_rank[1],
        "progress_pct": min(100.0, max(0.0, progress)),
    }


def update_streak(
    last_activity_date_iso: str | None,
    current_streak_days: int,
    activity_date: date,
) -> tuple[int, str]:
    """Update shared discipline streak based on calendar-day continuity."""
    today_str = activity_date.isoformat()
    if not last_activity_date_iso:
        return 1, today_str

    last_date = date.fromisoformat(last_activity_date_iso[:10])
    delta = (activity_date - last_date).days
    if delta <= 0:
        return max(1, current_streak_days), last_date.isoformat()
    if delta == 1:
        return max(1, current_streak_days) + 1, today_str
    return 1, today_str


def evaluate_challenge(
    rule_type: str,
    target_value: float,
    ledger_stats: dict[str, int | float],
) -> bool:
    """Evaluate a Co-Op Challenge against live ledger statistics."""
    actual = ledger_stats.get(rule_type, 0)
    return actual >= target_value
