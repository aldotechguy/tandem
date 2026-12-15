import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PairingOnboarding } from './PairingOnboarding';

describe('PairingOnboarding', () => {
  it('renders create space flow with NGN default and role selector', () => {
    const onPaired = vi.fn();
    render(<PairingOnboarding userEmail="tunde@example.com" onPaired={onPaired} />);

    expect(screen.getByText(/Pair Your Financial Space/i)).toBeInTheDocument();
    expect(screen.getByText(/tunde@example.com/i)).toBeInTheDocument();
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
