import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TransactionEngageModal } from './TransactionEngageModal';

vi.mock('../lib/api', () => ({
  api: {
    getTransactionEngagement: vi.fn().mockResolvedValue({
      reactions: [{ tx_id: 'tx1', user_id: 'u2', emoji: '👍', created_at: '2026-12-22T08:00:00Z' }],
      comments: [
        {
          id: 'c1',
          tx_id: 'tx1',
          user_id: 'u2',
          author_name: 'Tunde',
          body: 'Was this from Shoprite?',
          created_at: '2026-12-22T08:05:00Z',
        },
      ],
    }),
    toggleTransactionReaction: vi.fn().mockResolvedValue({
      toggled: 'added',
      reactions: [
        { tx_id: 'tx1', user_id: 'u2', emoji: '👍', created_at: '2026-12-22T08:00:00Z' },
        { tx_id: 'tx1', user_id: 'u2', emoji: '❤️', created_at: '2026-12-22T08:06:00Z' },
      ],
    }),
    addTransactionComment: vi.fn().mockResolvedValue({
      comment: {
        id: 'c2',
        tx_id: 'tx1',
        user_id: 'u2',
        author_name: 'Tunde',
        body: 'Looks good!',
        created_at: '2026-12-22T08:07:00Z',
      },
    }),
    sendKudos: vi.fn().mockResolvedValue({ queued: false }),
    getReceipt: vi.fn(),
  },
}));

describe('TransactionEngageModal', () => {
  it('renders read-only details, reactions, comments, and High-Five shortcut', async () => {
    const onRefresh = vi.fn();
    render(
      <TransactionEngageModal
        currency="NGN"
        tx={{
          id: 'tx1',
          type: 'expense',
          amount_cents: 15_000_00,
          currency: 'NGN',
          title: 'Market Run',
          category_id: null,
          account_id: null,
          actor_uid: 'u1',
          month_key: '2026-12',
          occurred_at: '2026-12-22T07:00:00Z',
          notes: 'Vegetables and fruit',
        }}
        currentUserId="u2"
        members={[
          {
            space_id: 's1',
            user_id: 'u1',
            email: 'ada@tandem.app',
            display_name: 'Ada',
            pool_role: 'contributor',
            monthly_contribution_target_cents: 0,
            monthly_allowance_cents: 0,
            xp_contributed: 0,
          },
        ]}
        onClose={vi.fn()}
        onRefresh={onRefresh}
      />,
    );

    expect(screen.getByText(/Read-Only Log · Created by Ada/i)).toBeInTheDocument();
    expect(screen.getByText('Vegetables and fruit')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Was this from Shoprite?')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Send High-Five to Ada/i }));
    await waitFor(() => {
      expect(onRefresh).toHaveBeenCalledWith('Sent a High-Five to Ada!');
    });
  });
});
