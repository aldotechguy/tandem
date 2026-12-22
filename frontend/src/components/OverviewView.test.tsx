import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OverviewView } from './OverviewView';
import type { OverviewData } from '../lib/api';

describe('OverviewView', () => {
  it('renders Basecamp Safe-to-Spend, Trail Pace, and Dependent partner with zero obligation', () => {
    const mockOverview: OverviewData = {
      month_key: '2026-12',
      pool_cash_cents: 80_500_000,
      safe_to_spend_cents: 65_500_000,
      pool_funded_cents: 85_000_000,
      pool_target_cents: 85_000_000,
      spent_cents: 4_500_000,
      total_budget_cents: 72_500_000,
      unallocated_cents: 12_500_000,
      burn_rate: {
        month_elapsed_pct: 50.0,
        budget_spent_pct: 6.2,
        projected_spend_cents: 9_000_000,
        projected_surplus_cents: 76_000_000,
        pace_status: 'on_track',
      },
      bucket_ratio: {
        needs_pct: 100.0,
        wants_pct: 0.0,
        future_pct: 0.0,
      },
      budgets: [],
      partner_funding: [
        {
          user_id: 'u1',
          display_name: 'Tunde',
          pool_role: 'contributor',
          target_cents: 85_000_000,
          contributed_cents: 85_000_000,
          shortfall_cents: 0,
          monthly_allowance_cents: 0,
        },
        {
          user_id: 'u2',
          display_name: 'Amaka',
          pool_role: 'dependent',
          target_cents: 0,
          contributed_cents: 0,
          shortfall_cents: 0,
          monthly_allowance_cents: 10_000_000,
        },
      ],
    };

    render(
      <OverviewView
        currency="NGN"
        overview={mockOverview}
        inviteCode="TD24XY89"
        trends={{
          month_key: '2026-12',
          series: [
            { month_key: '2026-11', inflows_cents: 500_000_00, expenses_cents: 200_000_00, net_cents: 300_000_00 },
            { month_key: '2026-12', inflows_cents: 850_000_00, expenses_cents: 45_000_00, net_cents: 805_000_00 },
          ],
          categories: [{ name: 'Groceries & Food', bucket: 'needs', total_cents: 45_000_00 }],
        }}
      />,
    );
    expect(screen.getByText('₦655,000.00')).toBeInTheDocument();
    expect(screen.getByText(/Steady Camp Pace/i)).toBeInTheDocument();
    expect(screen.getByText(/Dependent · ₦0\.00 target/i)).toBeInTheDocument();
    expect(screen.getByText('Invite Code')).toBeInTheDocument();
    expect(screen.getByText('TD24XY89')).toBeInTheDocument();
    expect(screen.getByText(/6-Month Cashflow Trend/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Category spending donut chart')).toBeInTheDocument();
    expect(screen.getByText('Groceries & Food')).toBeInTheDocument();
  });
});
