-- TanDem (Mission Control) D1 SQLite Schema
-- All monetary values stored in integer minor units (kobo / cents).

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    active_space_id TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS spaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'NGN',
    fx_rates_json TEXT NOT NULL DEFAULT '{}',
    monthly_pool_target_cents INTEGER NOT NULL DEFAULT 0,
    needs_target_pct INTEGER NOT NULL DEFAULT 50,
    wants_target_pct INTEGER NOT NULL DEFAULT 30,
    future_target_pct INTEGER NOT NULL DEFAULT 20,
    xp_total INTEGER NOT NULL DEFAULT 0,
    active_streak_days INTEGER NOT NULL DEFAULT 0,
    last_activity_date TEXT,
    unlocked_milestones_json TEXT NOT NULL DEFAULT '[]',
    invite_code TEXT NOT NULL UNIQUE,
    member_count INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invites (
    code TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    space_name TEXT NOT NULL,
    created_by TEXT NOT NULL REFERENCES users(id),
    expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    display_name TEXT NOT NULL,
    pool_role TEXT NOT NULL CHECK (pool_role IN ('contributor', 'dependent')),
    monthly_contribution_target_cents INTEGER NOT NULL DEFAULT 0,
    monthly_allowance_cents INTEGER NOT NULL DEFAULT 0,
    xp_contributed INTEGER NOT NULL DEFAULT 0,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (space_id, user_id)
);

CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'NGN',
    owner_uid TEXT REFERENCES users(id),
    is_shared INTEGER NOT NULL DEFAULT 1,
    balance_cents INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS budgets (
    id TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    bucket TEXT NOT NULL CHECK (bucket IN ('needs', 'wants', 'future')),
    monthly_cap_cents INTEGER NOT NULL DEFAULT 0,
    is_allowance INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_archived INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS bills (
    id TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
    category_id TEXT REFERENCES budgets(id),
    autopay INTEGER NOT NULL DEFAULT 0,
    last_paid_month_key TEXT,
    account_id TEXT REFERENCES accounts(id)
);

CREATE TABLE IF NOT EXISTS goals (
    id TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    target_cents INTEGER NOT NULL,
    current_cents INTEGER NOT NULL DEFAULT 0,
    target_date TEXT,
    monthly_target_cents INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS debts (
    id TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    lender TEXT NOT NULL DEFAULT '',
    debt_type TEXT NOT NULL DEFAULT 'personal',
    starting_balance_cents INTEGER NOT NULL,
    current_balance_cents INTEGER NOT NULL,
    apr_percent REAL NOT NULL DEFAULT 0.0,
    minimum_payment_cents INTEGER NOT NULL DEFAULT 0,
    due_day INTEGER NOT NULL DEFAULT 1 CHECK (due_day BETWEEN 1 AND 31),
    owner_type TEXT NOT NULL DEFAULT 'shared' CHECK (owner_type IN ('shared', 'partner_a', 'partner_b')),
    last_paid_month_key TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ventures (
    id TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    venture_type TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'NGN',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'exited', 'paused')),
    invested_cents INTEGER NOT NULL DEFAULT 0,
    realized_return_cents INTEGER NOT NULL DEFAULT 0,
    current_valuation_cents INTEGER NOT NULL DEFAULT 0,
    start_date TEXT NOT NULL,
    target_exit_date TEXT,
    notes TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN (
        'expense', 'pool_deposit', 'transfer', 'debt_payment',
        'goal_contribution', 'venture_capital', 'venture_return'
    )),
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'NGN',
    title TEXT NOT NULL,
    category_id TEXT REFERENCES budgets(id),
    actor_uid TEXT NOT NULL REFERENCES users(id),
    account_id TEXT REFERENCES accounts(id),
    linked_debt_id TEXT REFERENCES debts(id),
    linked_goal_id TEXT REFERENCES goals(id),
    linked_venture_id TEXT REFERENCES ventures(id),
    paid_out_of_pocket INTEGER NOT NULL DEFAULT 0,
    month_key TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS challenges (
    id TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    rule_type TEXT NOT NULL,
    target_value REAL NOT NULL DEFAULT 0,
    xp_reward INTEGER NOT NULL DEFAULT 50,
    month_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_by_uid TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS kudos (
    id TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    from_uid TEXT NOT NULL REFERENCES users(id),
    to_uid TEXT NOT NULL REFERENCES users(id),
    message TEXT NOT NULL,
    context_label TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS closeouts (
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    month_key TEXT NOT NULL,
    completed_steps_json TEXT NOT NULL DEFAULT '[]',
    surplus_cents INTEGER NOT NULL DEFAULT 0,
    surplus_allocation_note TEXT NOT NULL DEFAULT '',
    closed_by_uid TEXT REFERENCES users(id),
    updated_at TEXT NOT NULL,
    PRIMARY KEY (space_id, month_key)
);

CREATE INDEX IF NOT EXISTS idx_transactions_space_month ON transactions(space_id, month_key);
CREATE INDEX IF NOT EXISTS idx_members_user ON members(user_id);
