import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SpaceLifecycleModal } from './SpaceLifecycleModal';

describe('SpaceLifecycleModal', () => {
  const baseSpace = {
    id: 's1',
    name: 'Lagos Basecamp',
    currency: 'NGN' as const,
    monthly_pool_target_cents: 100_000_00,
    xp_total: 120,
    active_streak_days: 3,
    invite_code: 'ABCD1234',
    member_count: 2,
    status: 'active' as const,
  };

  it('shows exit, close down, and typed-confirmation delete for contributors', () => {
    render(
      <SpaceLifecycleModal
        space={baseSpace}
        poolRole="contributor"
        onClose={vi.fn()}
        onSpaceUpdated={vi.fn()}
        onSpaceLeftOrDeleted={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /Save Settings/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Basecamp name')).toHaveValue('Lagos Basecamp');
    expect(screen.getByRole('button', { name: /Exit Basecamp/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Close Down Space/i })).toBeInTheDocument();

    const deleteBtn = screen.getByRole('button', { name: /Delete Permanently/i });
    expect(deleteBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Confirm space name'), {
      target: { value: 'Lagos Basecamp' },
    });
    expect(deleteBtn).toBeEnabled();
  });

  it('hides settings, close down, and delete controls for dependent partners', () => {
    render(
      <SpaceLifecycleModal
        space={baseSpace}
        poolRole="dependent"
        onClose={vi.fn()}
        onSpaceUpdated={vi.fn()}
        onSpaceLeftOrDeleted={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: /Save Settings/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exit Basecamp/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Close Down Space/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete Permanently/i })).not.toBeInTheDocument();
  });
});
