import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FundPartnerModal } from './FundPartnerModal';

describe('FundPartnerModal', () => {
  it('switches between From Shared Pool, From My Wallet, and External Transfer sources', () => {
    render(
      <FundPartnerModal
        currency="NGN"
        monthKey="2026-12"
        targetUserId="u2"
        targetName="Amaka"
        currentUserId="u1"
        myWalletBalanceCents={25_000_00}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.getByText(/Moves cash from your Shared Pool/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /From My Wallet/i }));
    expect(screen.getByText(/Moves cash from your Personal Wallet/i)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('50,000'), { target: { value: '30000' } });
    expect(screen.getByText(/balance negative/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /External Transfer/i }));
    expect(screen.getByText(/Adds outside income directly/i)).toBeInTheDocument();
  });
});
