import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QuestsView } from './QuestsView';
import type { GamificationData } from '../lib/api';

describe('QuestsView', () => {
  it('renders Couple Mastery Rank, Streak, and completed Co-Op Challenge', () => {
    const gam: GamificationData = {
      rank: 2,
      title: 'Pool Builders',
      xp_total: 200,
      next_rank_xp: 400,
      progress_pct: 20.0,
      active_streak_days: 7,
      challenges: [
        {
          id: 'c1',
          title: 'Log 5 Shared Entries',
          description: 'Stay aligned',
          rule_type: 'tx_count',
          target_value: 5,
          xp_reward: 50,
          completed: true,
        },
      ],
    };

    render(<QuestsView monthKey="2026-12" gamification={gam} kudos={[]} onRefresh={vi.fn()} />);
    expect(screen.getByText('Pool Builders')).toBeInTheDocument();
    expect(screen.getByText(/7 days/i)).toBeInTheDocument();
    expect(screen.getByText('Log 5 Shared Entries')).toBeInTheDocument();
  });
});
