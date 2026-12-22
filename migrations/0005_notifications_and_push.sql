-- Sprint 11: Push Subscriptions, Notification Preferences & In-App Notification Feed
CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    daily_reminder_enabled INTEGER NOT NULL DEFAULT 1,
    reminder_time TEXT NOT NULL DEFAULT '20:00',
    timezone TEXT NOT NULL DEFAULT 'UTC',
    bill_reminders_enabled INTEGER NOT NULL DEFAULT 1,
    partner_alerts_enabled INTEGER NOT NULL DEFAULT 1,
    money_date_enabled INTEGER NOT NULL DEFAULT 1,
    last_daily_sent_date TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    space_id TEXT,
    type TEXT NOT NULL CHECK (type IN ('daily_reminder', 'bill_due', 'partner_activity', 'money_date')),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id);
