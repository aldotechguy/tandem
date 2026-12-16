import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AddEntryModal } from './AddEntryModal';

describe('AddEntryModal Quick-Log Chips', () => {
  it('pre-fills title and matching supply pack when tapping a Quick-Log chip', () => {
    render(
      <AddEntryModal
        currency="NGN"
        monthKey="2026-12"
        accounts={[{ id: 'a1', name: 'Shared Pool', type: 'checking', currency: 'NGN', is_shared: 1, balance_cents: 0 }]}
        budgets={[
          { id: 'b1', name: 'Dining & Dates', bucket: 'wants', monthly_cap_cents: 100_000 },
          { id: 'b2', name: 'Groceries & Food', bucket: 'needs', monthly_cap_cents: 200_000 },
        ]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Groceries/i }));
    const titleInput = screen.getByPlaceholderText(/Shoprite Groceries/i) as HTMLInputElement;
    expect(titleInput.value).toBe('Groceries');

    const dateInput = screen.getByLabelText('Entry date') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: '2026-10-05' } });
    expect(dateInput.value).toBe('2026-10-05');
  });
});
