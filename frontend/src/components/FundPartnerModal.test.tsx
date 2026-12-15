import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FundPartnerModal } from './FundPartnerModal';

describe('FundPartnerModal', () => {
  it('switches between From Shared Pool and External Transfer sources', () => {
    render(
      <FundPartnerModal
        currency="NGN"
        monthKey="2026-12"
        targetUserId="u2"
        targetName="Amaka"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.getByText(/Moves cash from your Shared Pool/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /External Transfer/i }));
    expect(screen.getByText(/Adds outside income directly/i)).toBeInTheDocument();
  });
});
