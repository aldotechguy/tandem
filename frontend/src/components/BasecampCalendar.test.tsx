import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BasecampCalendar } from './BasecampCalendar';

describe('BasecampCalendar', () => {
  it('filters calendar layers and opens inline day detail with Log button', () => {
    const onLogForDate = vi.fn();
    render(
      <BasecampCalendar
        currency="NGN"
        monthKey="2026-12"
        transactions={[
          {
            id: 't1',
            type: 'expense',
            amount_cents: 15_000_00,
            currency: 'NGN',
            title: 'Groceries Run',
            category_id: null,
            account_id: null,
            month_key: '2026-12',
            occurred_at: '2026-12-15T12:00:00Z',
            notes: '',
          },
        ]}
        bills={[
          {
            id: 'b1',
            title: 'Internet',
            amount_cents: 25_000_00,
            due_day: 15,
            autopay: 0,
            last_paid_month_key: null,
            account_id: null,
          },
        ]}
        goals={[]}
        debts={[]}
        ventures={[]}
        onLogForDate={onLogForDate}
      />,
    );

    fireEvent.click(screen.getByLabelText('Select 2026-12-15'));
    expect(screen.getByText('Groceries Run')).toBeInTheDocument();
    expect(screen.getByText(/Bill · Internet/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Bills' }));
    expect(screen.queryByText('Groceries Run')).not.toBeInTheDocument();
    expect(screen.getByText(/Bill · Internet/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Log for this date/i }));
    expect(onLogForDate).toHaveBeenCalledWith('2026-12-15');
  });
});
