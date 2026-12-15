import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VenturesView } from './VenturesView';
import type { PortfolioSummary, VentureItem } from '../lib/api';

describe('VenturesView', () => {
  it('renders portfolio ROI, payback progress, and venture metrics', () => {
    const portfolio: PortfolioSummary = {
      base_currency: 'NGN',
      total_invested_cents: 60_000_000,
      total_realized_cents: 45_000_000,
      total_valuation_cents: 30_000_000,
      net_profit_cents: 15_000_000,
      payback_pct: 75.0,
      cash_yield_pct: 75.0,
      total_roi_pct: 25.0,
    };
    const ventures: VentureItem[] = [
      {
        id: 'v1',
        name: 'Agro-Processing Co-op',
        venture_type: 'Agribusiness',
        currency: 'NGN',
        status: 'active',
        invested_cents: 60_000_000,
        realized_return_cents: 45_000_000,
        current_valuation_cents: 30_000_000,
        start_date: '2026-12-01',
        metrics: {
          payback_pct: 75.0,
          cash_yield_pct: 75.0,
          net_profit_cents: 15_000_000,
          total_roi_pct: 25.0,
        },
      },
    ];

    render(
      <VenturesView
        monthKey="2026-12"
        ventures={ventures}
        portfolio={portfolio}
        accounts={[]}
        onRefresh={vi.fn()}
      />,
    );

    expect(screen.getByText('Agro-Processing Co-op')).toBeInTheDocument();
    expect(screen.getByText(/75% payback/i)).toBeInTheDocument();
    expect(screen.getByText(/25% · 75% cash/i)).toBeInTheDocument();
  });
});
