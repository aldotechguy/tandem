import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EditEntryModal } from './EditEntryModal';

describe('EditEntryModal', () => {
  it('renders pre-filled entry and asks confirmation before deleting', () => {
    render(
      <EditEntryModal
        currency="NGN"
        tx={{
          id: 'tx1',
          type: 'expense',
          amount_cents: 4_500_000,
          currency: 'NGN',
          title: 'Shoprite Groceries',
          category_id: null,
          account_id: null,
          month_key: '2026-12',
          occurred_at: '2026-12-15T10:00:00Z',
          notes: '',
        }}
        accounts={[]}
        budgets={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.getByDisplayValue('Shoprite Groceries')).toBeInTheDocument();
    expect(screen.getByDisplayValue('45000.00')).toBeInTheDocument();
    expect(screen.getByLabelText('Edit entry date')).toHaveValue('2026-12-15');
    fireEvent.click(screen.getByRole('button', { name: /Delete entry/i }));
    expect(screen.getByRole('button', { name: /Confirm Delete/i })).toBeInTheDocument();
  });
});
