import { useEffect, useMemo, useState } from 'react';
import { Bell, CheckCheck, Settings2, X } from 'lucide-react';
import {
  api,
  type NotificationItem,
  type NotificationPreferences,
} from '../lib/api';
import { formatLocalDateTime } from '../lib/datetime';

const COMMON_TIMEZONES = [
  'Africa/Lagos',
  'Africa/Accra',
  'Africa/Nairobi',
  'Africa/Johannesburg',
  'Africa/Cairo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'UTC',
];

function detectDeviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

interface Props {
  notifications: NotificationItem[];
  unreadCount: number;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onSelectNotification?: (notification: NotificationItem) => Promise<void> | void;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    view[i] = raw.charCodeAt(i);
  }
  return view;
}

export function NotificationDrawer({
  notifications,
  unreadCount,
  onClose,
  onRefresh,
  onSelectNotification,
}: Props) {
  const [tab, setTab] = useState<'feed' | 'settings'>('feed');
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const deviceTz = useMemo(() => detectDeviceTimezone(), []);
  const timezoneOptions = useMemo(() => {
    const set = new Set<string>(COMMON_TIMEZONES);
    if (deviceTz) set.add(deviceTz);
    if (prefs?.timezone) set.add(prefs.timezone);
    return Array.from(set).sort();
  }, [deviceTz, prefs?.timezone]);
  const [pushSupported] = useState(
    () => typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator,
  );

  useEffect(() => {
    api
      .getNotificationPreferences()
      .then((res) => {
        const loaded = res.preferences;
        // Auto-fill device timezone when the backend still holds the default UTC value
        if ((!loaded.timezone || loaded.timezone === 'UTC') && deviceTz !== 'UTC') {
          setPrefs({ ...loaded, timezone: deviceTz });
        } else {
          setPrefs(loaded);
        }
      })
      .catch(() => undefined);
  }, [deviceTz]);

  async function handleMarkAllRead() {
    await api.markNotificationsRead({ all: true });
    await onRefresh();
  }

  async function handleSavePrefs(e: React.FormEvent) {
    e.preventDefault();
    if (!prefs) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const detectedTz =
        Intl.DateTimeFormat().resolvedOptions().timeZone || prefs.timezone || 'UTC';
      const res = await api.updateNotificationPreferences({
        daily_reminder_enabled: Boolean(prefs.daily_reminder_enabled),
        reminder_time: prefs.reminder_time,
        timezone: prefs.timezone || detectedTz,
        bill_reminders_enabled: Boolean(prefs.bill_reminders_enabled),
        partner_alerts_enabled: Boolean(prefs.partner_alerts_enabled),
        money_date_enabled: Boolean(prefs.money_date_enabled),
      });
      setPrefs(res.preferences);
      setStatusMsg('Reminder preferences saved!');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save preferences');
    } finally {
      setSaving(false);
    }
  }

  async function handleEnablePush() {
    setStatusMsg(null);
    if (!pushSupported) {
      setStatusMsg('Push notifications are not supported on this browser.');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setStatusMsg('Notification permission denied. In-app alerts remain active.');
        return;
      }
      const vapid = await api.getVapidPublicKey();
      if (!vapid.configured || !vapid.public_key) {
        setStatusMsg('Browser notifications enabled! Add VAPID keys on Worker for background push.');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid.public_key),
      });
      const json = sub.toJSON();
      if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
        await api.subscribePush({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        });
        setStatusMsg('Push notifications enabled for this device!');
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not enable push notifications');
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-start sm:justify-end sm:p-4">
      <div className="w-full sm:max-w-md bg-[#1C1A17] border-t sm:border border-[#2E2A24] rounded-t-3xl sm:rounded-2xl p-5 max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#D49A56]" />
            <h3 className="font-semibold text-sm">Notifications</h3>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#D49A56]/15 text-[#D49A56] text-[10px] font-semibold">
                {unreadCount} new
              </span>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Close notifications" className="text-[#A39B8F]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#141311] border border-[#2E2A24] rounded-xl mb-3 text-xs">
          <button
            type="button"
            onClick={() => setTab('feed')}
            className={`py-1.5 rounded-lg font-medium ${
              tab === 'feed' ? 'bg-[#24211D] text-[#72B58F]' : 'text-[#A39B8F]'
            }`}
          >
            Alerts
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`py-1.5 rounded-lg font-medium inline-flex items-center justify-center gap-1 ${
              tab === 'settings' ? 'bg-[#24211D] text-[#72B58F]' : 'text-[#A39B8F]'
            }`}
          >
            <Settings2 className="h-3 w-3" />
            Preferences
          </button>
        </div>

        {tab === 'feed' ? (
          <div className="flex-1 overflow-y-auto space-y-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="w-full py-1.5 px-3 rounded-lg bg-[#24211D] border border-[#2E2A24] text-[11px] text-[#72B58F] font-medium flex items-center justify-center gap-1.5"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
            {notifications.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#A39B8F]">
                All caught up! Daily reminders, bill alerts, and partner nudges will appear here.
              </div>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={async () => {
                    if (!n.is_read) {
                      await api.markNotificationsRead({ id: n.id }).catch(() => undefined);
                      await onRefresh();
                    }
                    await onSelectNotification?.(n);
                  }}
                  className={`w-full text-left p-3 rounded-xl border text-xs transition hover:border-[#5E9E7A]/50 ${
                    n.is_read
                      ? 'bg-[#141311] border-[#2E2A24] text-[#A39B8F]'
                      : 'bg-[#24211D] border-[#D49A56]/30 text-[#F4EFE6]'
                  }`}
                >
                  <div className="font-semibold">{n.title}</div>
                  <div className="text-[#A39B8F] mt-0.5">{n.body}</div>
                  <div className="text-[10px] text-[#A39B8F]/80 mt-1 font-mono-num">
                    {formatLocalDateTime(n.created_at)}
                  </div>
                </button>
              ))
            )}
          </div>
        ) : (
          <form onSubmit={handleSavePrefs} className="space-y-3 text-xs overflow-y-auto">
            {statusMsg && (
              <div className="p-2.5 rounded-xl bg-[#5E9E7A]/10 border border-[#5E9E7A]/30 text-[#72B58F]">
                {statusMsg}
              </div>
            )}

            <button
              type="button"
              onClick={handleEnablePush}
              className="w-full py-2.5 px-3 rounded-xl bg-[#D49A56] text-[#141311] font-semibold"
            >
              Enable Browser Push Notifications
            </button>

            {prefs && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[#A39B8F] mb-1">Daily Reminder Time</label>
                    <input
                      type="time"
                      aria-label="Daily reminder time"
                      value={prefs.reminder_time}
                      onChange={(e) => setPrefs({ ...prefs, reminder_time: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-xl bg-[#141311] border border-[#2E2A24] font-mono-num"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="notif-timezone" className="text-[#A39B8F]">
                        Timezone
                      </label>
                      {prefs.timezone !== deviceTz && (
                        <button
                          type="button"
                          onClick={() => setPrefs({ ...prefs, timezone: deviceTz })}
                          className="text-[10px] text-[#72B58F] hover:underline"
                        >
                          Use device ({deviceTz})
                        </button>
                      )}
                    </div>
                    <select
                      id="notif-timezone"
                      aria-label="Notification timezone"
                      value={prefs.timezone}
                      onChange={(e) => setPrefs({ ...prefs, timezone: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-xl bg-[#141311] border border-[#2E2A24]"
                    >
                      {timezoneOptions.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                          {tz === deviceTz ? ' (Device)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {(
                  [
                    ['daily_reminder_enabled', 'Daily "Remember to Log" reminder'],
                    ['bill_reminders_enabled', 'Upcoming Bill due-date reminders'],
                    ['partner_alerts_enabled', 'Partner activity (High-Fives, funding, logs)'],
                    ['money_date_enabled', 'Monthly Money Date closeout reminder'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#141311] border border-[#2E2A24]"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(prefs[key])}
                      onChange={(e) => setPrefs({ ...prefs, [key]: e.target.checked ? 1 : 0 })}
                    />
                  </label>
                ))}

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-2.5 rounded-xl bg-[#5E9E7A] text-[#141311] font-semibold"
                >
                  {saving ? 'Saving...' : 'Save Preferences'}
                </button>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
