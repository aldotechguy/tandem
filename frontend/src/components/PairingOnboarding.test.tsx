import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PairingOnboarding } from './PairingOnboarding';

describe('PairingOnboarding', () => {
  it('renders create space flow with empty pool target, profile editor, and theme choices', () => {
    const onPaired = vi.fn();
    render(
      <PairingOnboarding
        userEmail="tunde@example.com"
        user={{
          id: 'u1',
          email: 'tunde@example.com',
          display_name: 'Tunde',
          active_space_id: null,
          gender_theme: 'neutral',
        }}
        onPaired={onPaired}
      />,
    );

    expect(screen.getByText(/Pair Your Financial Space/i)).toBeInTheDocument();
    expect(screen.getByText(/tunde@example.com/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Monthly Pool Target/i)).toHaveValue('');
    expect(screen.getByLabelText(/Display Name/i)).toHaveValue('Tunde');
    expect(screen.getByRole('button', { name: /Masculine/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Feminine/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Launch TanDem Space/i })).toBeInTheDocument();
  });

  it('shows zero-guilt discretionary allowance field when Dependent Partner is selected', () => {
    const onPaired = vi.fn();
    render(<PairingOnboarding userEmail="amaka@example.com" onPaired={onPaired} />);

    fireEvent.click(screen.getByText(/Dependent Partner/i));
    expect(screen.getByLabelText(/Monthly Discretionary Allowance/i)).toBeInTheDocument();
  });

  it('switches to Join with Invite Code mode', () => {
    const onPaired = vi.fn();
    render(<PairingOnboarding userEmail="amaka@example.com" onPaired={onPaired} />);

    fireEvent.click(screen.getByRole('button', { name: /Join with Invite Code/i }));
    expect(screen.getByPlaceholderText(/AB23CD45/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pair with Partner/i })).toBeInTheDocument();
  });
});
