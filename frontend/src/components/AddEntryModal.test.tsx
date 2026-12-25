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

  it('auto-fills fields when pasting a bank alert', () => {
    render(
      <AddEntryModal
        currency="NGN"
        monthKey="2026-12"
        accounts={[{ id: 'a1', name: 'Shared Pool', type: 'checking', currency: 'NGN', is_shared: 1, balance_cents: 0 }]}
        budgets={[{ id: 'b2', name: 'Groceries & Food', bucket: 'needs', monthly_cap_cents: 200_000 }]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Paste Alert/i }));
    fireEvent.change(screen.getByLabelText('Bank alert text'), {
      target: { value: 'Debit: NGN 15,000.00 Desc: SHOPRITE LEKKI Date: 2026-12-20' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Auto-Fill from Alert/i }));

    expect(screen.getByDisplayValue('15000.00')).toBeInTheDocument();
    expect(screen.getByDisplayValue('SHOPRITE LEKKI')).toBeInTheDocument();
    expect(screen.getByLabelText('Entry date')).toHaveValue('2026-12-20');
  });

  it('shows From My Wallet funding source when Fuel Camp Pool is selected', () => {
    render(
      <AddEntryModal
        currency="NGN"
        monthKey="2026-12"
        currentUserId="u1"
        accounts={[
          { id: 'a1', name: 'Shared Pool', type: 'checking', currency: 'NGN', is_shared: 1, balance_cents: 0 },
          { id: 'w1', name: "Ada's Wallet", type: 'checking', currency: 'NGN', owner_uid: 'u1', is_shared: 0, balance_cents: 20_000_00 },
        ]}
        budgets={[{ id: 'b2', name: 'Groceries & Food', bucket: 'needs', monthly_cap_cents: 200_000 }]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Fuel Camp Pool/i }));
    fireEvent.click(screen.getByRole('button', { name: /From My Wallet/i }));
    fireEvent.change(screen.getByPlaceholderText('45,000'), { target: { value: '50000' } });
    expect(screen.getByText(/balance negative/i)).toBeInTheDocument();
  });

  it('defaults Account to User Wallet when affordable, falls back to Shared Pool with warning, and respects manual choice', () => {
    render(
      <AddEntryModal
        currency="NGN"
        monthKey="2026-12"
        currentUserId="u1"
        accounts={[
          { id: 'a1', name: 'Shared Pool', type: 'checking', currency: 'NGN', is_shared: 1, balance_cents: 10_000_00 },
          { id: 'w1', name: "Ada's Wallet", type: 'checking', currency: 'NGN', owner_uid: 'u1', is_shared: 0, balance_cents: 20_000_00 },
        ]}
        budgets={[{ id: 'b2', name: 'Groceries & Food', bucket: 'needs', monthly_cap_cents: 200_000 }]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    const amountInput = screen.getByPlaceholderText('45,000');
    const accountSelect = screen.getByLabelText('Account') as HTMLSelectElement;

    // Empty amount -> Shared Pool
    expect(accountSelect.value).toBe('a1');

    // Affordable by wallet (15,000 <= 20,000) -> auto-selects User's Wallet
    fireEvent.change(amountInput, { target: { value: '15000' } });
    expect(accountSelect.value).toBe('w1');

    // Exceeds wallet (30,000 > 20,000) -> falls back to Shared Pool & shows low-balance warning
    fireEvent.change(amountInput, { target: { value: '30000' } });
    expect(accountSelect.value).toBe('a1');
    expect(screen.getByText(/Shared Pool only has/i)).toBeInTheDocument();

    // Manual override is respected on subsequent amount changes
    fireEvent.change(accountSelect, { target: { value: 'w1' } });
    fireEvent.change(amountInput, { target: { value: '35000' } });
    expect(accountSelect.value).toBe('w1');
  });
});
