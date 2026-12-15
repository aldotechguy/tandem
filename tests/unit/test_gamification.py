from datetime import date

import pytest

from tandem.domain.gamification import (
    compute_mastery_rank,
    evaluate_challenge,
    update_streak,
    xp_for_action,
)


@pytest.mark.unit
@pytest.mark.regression
class TestGamificationEngine:
    def test_effort_equal_xp_values(self):
        assert xp_for_action("expense") == 10
        assert xp_for_action("pool_deposit") == 10
        assert xp_for_action("bill_paid") == 25
        assert xp_for_action("venture_capital") == 40
        assert xp_for_action("venture_return") == 40
        assert xp_for_action("debt_payment") == 50
        assert xp_for_action("goal_contribution") == 50
        assert xp_for_action("money_date_closeout") == 100

    def test_mastery_ranks_1_to_10(self):
        r1 = compute_mastery_rank(0)
        assert r1["rank"] == 1
        assert r1["title"] == "First Alignment"

        r10 = compute_mastery_rank(5000)
        assert r10["rank"] == 10
        assert r10["title"] == "Wealth & Cash-Flow Architects"
        assert r10["progress_pct"] == 100.0

    def test_streak_continuity(self):
        # First activity
        assert update_streak(None, 0, date(2026, 12, 10)) == (1, "2026-12-10")
        # Same day
        assert update_streak("2026-12-10", 3, date(2026, 12, 10)) == (3, "2026-12-10")
        # Next consecutive day
        assert update_streak("2026-12-10", 3, date(2026, 12, 11)) == (4, "2026-12-11")
        # Missed a day -> resets to 1
        assert update_streak("2026-12-10", 3, date(2026, 12, 12)) == (1, "2026-12-12")

    def test_live_challenge_evaluation(self):
        stats = {"tx_count": 12, "bills_paid_count": 3, "venture_payouts": 1}
        assert evaluate_challenge("tx_count", 10, stats) is True
        assert evaluate_challenge("bills_paid_count", 5, stats) is False
        assert evaluate_challenge("venture_payouts", 1, stats) is True
