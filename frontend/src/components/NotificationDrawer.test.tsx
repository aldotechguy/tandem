import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NotificationDrawer } from './NotificationDrawer';

vi.mock('../lib/api', () => ({
  api: {
    getNotificationPreferences: vi.fn().mockResolvedValue({
      preferences: {
        user_id: 'u1',
        daily_reminder_enabled: 1,
        reminder_time: '20:00',
        timezone: 'Africa/Lagos',
        bill_reminders_enabled: 1,
        partner_alerts_enabled: 1,
        money_date_enabled: 1,
      },
    }),
    updateNotificationPreferences: vi.fn().mockResolvedValue({
      preferences: {
        user_id: 'u1',
        daily_reminder_enabled: 1,
        reminder_time: '21:00',
        timezone: 'Africa/Lagos',
        bill_reminders_enabled: 1,
        partner_alerts_enabled: 1,
        money_date_enabled: 1,
      },
    }),
    markNotificationsRead: vi.fn().mockResolvedValue({ ok: true }),
    getVapidPublicKey: vi.fn().mockResolvedValue({ public_key: '', configured: false }),
    subscribePush: vi.fn().mockResolvedValue({ subscribed: true, id: 's1' }),
  },
}));

describe('NotificationDrawer', () => {
  it('renders notifications feed, handles click deep-link, and switches to Preferences tab', async () => {
    const onSelect = vi.fn();
    const sampleNotif = {
      id: 'n1',
      user_id: 'u1',
      space_id: 's1',
      type: 'daily_reminder' as const,
      title: 'Time for your daily Campfire Log',
      body: 'Keep your streak alive!',
      is_read: 0,
      target_url: '/?tab=ledger&action=quick-log',
      created_at: '2026-12-22T19:00:00+00:00',
    };
    render(
      <NotificationDrawer
        notifications={[sampleNotif]}
        unreadCount={1}
        onClose={vi.fn()}
        onRefresh={vi.fn().mockResolvedValue(undefined)}
        onSelectNotification={onSelect}
      />,
    );

    fireEvent.click(screen.getByText(/Time for your daily Campfire Log/i));
    await waitFor(() => {
      expect(onSelect).toHaveBeenCalledWith(sampleNotif);
    });

    fireEvent.click(screen.getByRole('button', { name: /Preferences/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('Daily reminder time')).toHaveValue('20:00');
      expect(screen.getByLabelText('Notification timezone')).toHaveValue('Africa/Lagos');
    });
  });
});
