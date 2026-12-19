import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LogoutConfirmModal } from './LogoutConfirmModal';
import { clearLocalSessionData, enqueueOutbox, readCache, writeCache } from '../lib/offline';

vi.mock('../lib/api', () => ({
  syncOfflineOutbox: vi.fn(),
}));

import { syncOfflineOutbox } from '../lib/api';

describe('LogoutConfirmModal', () => {
  beforeEach(() => {
    localStorage.clear();
    clearLocalSessionData();
    vi.clearAllMocks();
  });

  it('clears cache and redirects when Discard & Log Out is clicked', () => {
    writeCache('me', { id: 'u1' });
    enqueueOutbox({
      idempotencyKey: 'k1',
      path: '/api/transactions',
      method: 'POST',
      body: { title: 'Lunch' },
      label: 'Lunch',
    });

    const onRedirect = vi.fn();
    render(
      <LogoutConfirmModal pendingCount={1} onClose={vi.fn()} onLogoutRedirect={onRedirect} />,
    );

    expect(screen.getByText(/1 unsynced offline entry/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Discard & Log Out/i }));

    expect(readCache('me')).toBeNull();
    expect(onRedirect).toHaveBeenCalledWith('/cdn-cgi/access/logout');
  });

  it('syncs outbox before logging out when Sync & Log Out succeeds', async () => {
    vi.mocked(syncOfflineOutbox).mockResolvedValueOnce({ synced: 1, remaining: 0 });
    const onRedirect = vi.fn();

    render(
      <LogoutConfirmModal pendingCount={1} onClose={vi.fn()} onLogoutRedirect={onRedirect} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Sync & Log Out/i }));

    await waitFor(() => {
      expect(syncOfflineOutbox).toHaveBeenCalledTimes(1);
      expect(onRedirect).toHaveBeenCalledWith('/cdn-cgi/access/logout');
    });
  });
});
