import type { CurrencyCode } from './currency';
import {
  enqueueOutbox,
  flushOutbox,
  newIdempotencyKey,
  readCache,
  writeCache,
} from './offline';

export type PoolRole = 'contributor' | 'dependent';
export type GenderTheme = 'masculine' | 'feminine' | 'neutral';
export type BucketType = 'needs' | 'wants' | 'future';
export type TransactionType =
  | 'expense'
  | 'pool_deposit'
  | 'transfer'
  | 'debt_payment'
  | 'goal_contribution'
  | 'venture_capital'
  | 'venture_return';

export interface UserSpaceItem {
  id: string;
  name: string;
  currency: CurrencyCode;
  status: 'active' | 'closed';
  member_count: number;
  pool_role: PoolRole;
}

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  active_space_id: string | null;
  gender_theme?: GenderTheme;
  spaces?: UserSpaceItem[];
}

export interface Space {
  id: string;
  name: string;
  currency: CurrencyCode;
  monthly_pool_target_cents: number;
  needs_target_pct?: number;
  wants_target_pct?: number;
  future_target_pct?: number;
  fx_rates_json?: string;
  xp_total: number;
  active_streak_days: number;
  invite_code: string;
  member_count: number;
  status?: 'active' | 'closed';
  closed_at?: string | null;
}

export interface Member {
  space_id: string;
  user_id: string;
  email: string;
  display_name: string;
  pool_role: PoolRole;
  monthly_contribution_target_cents: number;
  monthly_allowance_cents: number;
  xp_contributed: number;
}

export interface SpaceBundle {
  space: Space;
  members: Member[];
}

export interface Account {
  id: string;
  name: string;
  type: string;
  currency: CurrencyCode;
  owner_uid?: string | null;
  is_shared: number;
  balance_cents: number;
}

export interface BudgetItem {
  id: string;
  name: string;
  bucket: BucketType;
  monthly_cap_cents: number;
  spent_cents?: number;
  status?: 'under_cap' | 'approaching_cap' | 'over_cap';
  created_by_uid?: string | null;
}

export interface TransactionItem {
  id: string;
  type: TransactionType;
  amount_cents: number;
  currency: CurrencyCode;
  title: string;
  category_id: string | null;
  account_id: string | null;
  actor_uid?: string;
  month_key: string;
  occurred_at: string;
  notes: string;
  receipt_key?: string | null;
  receipt_content_type?: string | null;
}

export interface TrendPoint {
  month_key: string;
  inflows_cents: number;
  expenses_cents: number;
  net_cents: number;
}

export interface CategoryBreakdownItem {
  name: string;
  bucket: BucketType;
  total_cents: number;
}

export interface TransactionReaction {
  tx_id: string;
  user_id: string;
  emoji: '👍' | '❤️' | '👏' | '🤔';
  created_at: string;
}

export interface TransactionComment {
  id: string;
  tx_id: string;
  user_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

export interface TrendsData {
  month_key: string;
  series: TrendPoint[];
  categories: CategoryBreakdownItem[];
}

export interface OverviewData {
  month_key: string;
  pool_cash_cents: number;
  safe_to_spend_cents: number;
  pool_funded_cents: number;
  pool_target_cents: number;
  spent_cents: number;
  total_budget_cents: number;
  unallocated_cents: number;
  burn_rate: {
    month_elapsed_pct: number;
    budget_spent_pct: number;
    projected_spend_cents: number;
    projected_surplus_cents: number;
    pace_status: 'on_track' | 'caution' | 'over_pace';
  };
  bucket_ratio: {
    needs_pct: number;
    wants_pct: number;
    future_pct: number;
  };
  budgets: BudgetItem[];
  partner_funding: Array<{
    user_id: string;
    display_name: string;
    pool_role: PoolRole;
    target_cents: number;
    contributed_cents: number;
    shortfall_cents: number;
    monthly_allowance_cents: number;
    wallet_balance_cents?: number;
  }>;
}

export interface BillItem {
  id: string;
  title: string;
  amount_cents: number;
  due_day: number;
  autopay: number;
  last_paid_month_key: string | null;
  account_id: string | null;
  created_by_uid?: string | null;
}

export interface GoalItem {
  id: string;
  title: string;
  target_cents: number;
  current_cents: number;
  target_date?: string | null;
  monthly_target_cents: number;
  status: string;
  created_by_uid?: string | null;
}

export interface DebtItem {
  id: string;
  name: string;
  lender: string;
  starting_balance_cents: number;
  current_balance_cents: number;
  apr_percent: number;
  minimum_payment_cents: number;
  due_day: number;
  owner_type: 'shared' | 'partner_a' | 'partner_b';
  created_by_uid?: string | null;
}

export interface DebtSimulation {
  strategy: 'avalanche' | 'snowball';
  months_to_debt_free: number;
  total_interest_cents: number;
  payoff_order: string[];
}

export interface VentureMetrics {
  payback_pct: number;
  cash_yield_pct: number;
  net_profit_cents: number;
  total_roi_pct: number;
}

export interface VentureItem {
  id: string;
  name: string;
  venture_type: string;
  currency: CurrencyCode;
  status: string;
  invested_cents: number;
  realized_return_cents: number;
  current_valuation_cents: number;
  start_date: string;
  target_exit_date?: string | null;
  metrics: VentureMetrics;
  created_by_uid?: string | null;
}

export interface AuditLogItem {
  id: string;
  actor_uid: string;
  actor_name: string;
  entity_type: string;
  entity_id: string;
  action: 'create' | 'update' | 'delete';
  summary: string;
  created_at: string;
}

export interface PortfolioSummary {
  base_currency: CurrencyCode;
  total_invested_cents: number;
  total_realized_cents: number;
  total_valuation_cents: number;
  net_profit_cents: number;
  payback_pct: number;
  cash_yield_pct: number;
  total_roi_pct: number;
}

export interface ChallengeItem {
  id: string;
  title: string;
  description: string;
  rule_type: string;
  target_value: number;
  xp_reward: number;
  completed: boolean;
}

export interface GamificationData {
  rank: number;
  title: string;
  xp_total: number;
  next_rank_xp: number;
  progress_pct: number;
  active_streak_days: number;
  challenges: ChallengeItem[];
}

export interface KudosItem {
  id: string;
  from_uid: string;
  to_uid: string;
  message: string;
  context_label: string;
  created_at: string;
}

export interface CloseoutData {
  month_key: string;
  completed_steps: string[];
  surplus_cents: number;
  surplus_allocation_note: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  space_id: string | null;
  type: 'daily_reminder' | 'bill_due' | 'partner_activity' | 'money_date';
  title: string;
  body: string;
  is_read: number;
  entity_type?: string | null;
  entity_id?: string | null;
  month_key?: string | null;
  target_url?: string | null;
  created_at: string;
}

export interface NotificationPreferences {
  user_id: string;
  daily_reminder_enabled: number;
  reminder_time: string;
  timezone: string;
  bill_reminders_enabled: number;
  partner_alerts_enabled: number;
  money_date_enabled: number;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (res.type === 'opaqueredirect') {
    // Cloudflare Access session expired and redirected to login; reload top-level page to re-auth
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
    throw new Error('Session expired. Reloading to sign in...');
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

async function cachedGet<T>(cacheKey: string, path: string): Promise<T> {
  try {
    const data = await apiFetch<T>(path);
    writeCache(cacheKey, data);
    return data;
  } catch (err) {
    const cached = readCache<T>(cacheKey);
    if (cached !== null) return cached;
    throw err;
  }
}

async function queuedPost<T>(
  path: string,
  body: unknown,
  label: string,
): Promise<{ queued: boolean; data?: T }> {
  const idempotencyKey = newIdempotencyKey();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueueOutbox({ idempotencyKey, path, method: 'POST', body, label });
    return { queued: true };
  }
  try {
    const data = await apiFetch<T>(path, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': idempotencyKey },
      body: JSON.stringify(body),
    });
    return { queued: false, data };
  } catch (err) {
    // Only queue on network/offline errors, not 4xx validation errors
    if (err instanceof TypeError) {
      enqueueOutbox({ idempotencyKey, path, method: 'POST', body, label });
      return { queued: true };
    }
    throw err;
  }
}

export async function syncOfflineOutbox(): Promise<{ synced: number; remaining: number }> {
  return flushOutbox(async (item) => {
    await apiFetch(item.path, {
      method: item.method,
      headers: { 'X-Idempotency-Key': item.idempotencyKey },
      body: JSON.stringify(item.body),
    });
  });
}

export const api = {
  getMe: () => cachedGet<UserProfile>('me', '/api/me'),
  updateProfile: (body: {
    display_name?: string;
    gender_theme?: GenderTheme;
    pool_role?: PoolRole;
    monthly_contribution_target_cents?: number;
    monthly_allowance_cents?: number;
  }) =>
    apiFetch<{ user: UserProfile }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getCurrentSpace: () => cachedGet<SpaceBundle>('space:current', '/api/spaces/current'),
  createSpace: (body: {
    name: string;
    currency: CurrencyCode;
    monthly_pool_target_cents: number;
    pool_role: PoolRole;
    monthly_contribution_target_cents: number;
    monthly_allowance_cents: number;
  }) =>
    apiFetch<SpaceBundle>('/api/spaces', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  joinSpace: (body: {
    invite_code: string;
    pool_role: PoolRole;
    monthly_contribution_target_cents: number;
    monthly_allowance_cents: number;
  }) =>
    apiFetch<SpaceBundle>('/api/spaces/join', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getOverview: (month: string) =>
    cachedGet<OverviewData>(`overview:${month}`, `/api/overview?month=${encodeURIComponent(month)}`),
  getOverviewTrends: (month: string, months = 6) =>
    cachedGet<TrendsData>(
      `trends:${month}:${months}`,
      `/api/overview/trends?month=${encodeURIComponent(month)}&months=${months}`,
    ),
  uploadReceipt: (txId: string, contentType: string, dataBase64: string) =>
    apiFetch<{ transaction: TransactionItem }>(`/api/transactions/${txId}/receipt`, {
      method: 'POST',
      body: JSON.stringify({ content_type: contentType, data_base64: dataBase64 }),
    }),
  getReceipt: (txId: string) =>
    apiFetch<{ content_type: string; data_base64: string }>(`/api/transactions/${txId}/receipt`),
  deleteReceipt: (txId: string) =>
    apiFetch<{ transaction: TransactionItem }>(`/api/transactions/${txId}/receipt`, {
      method: 'DELETE',
    }),
  getTransactionEngagement: (txId: string) =>
    apiFetch<{ reactions: TransactionReaction[]; comments: TransactionComment[] }>(
      `/api/transactions/${txId}/engagement`,
    ),
  toggleTransactionReaction: (txId: string, emoji: '👍' | '❤️' | '👏' | '🤔') =>
    apiFetch<{ toggled: 'added' | 'removed'; reactions: TransactionReaction[] }>(
      `/api/transactions/${txId}/reactions`,
      {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      },
    ),
  addTransactionComment: (txId: string, body: string) =>
    apiFetch<{ comment: TransactionComment }>(`/api/transactions/${txId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),
  getAccounts: () => cachedGet<{ accounts: Account[] }>('accounts', '/api/accounts'),
  getBudgets: () => cachedGet<{ budgets: BudgetItem[] }>('budgets', '/api/budgets'),
  createBudget: (body: { name: string; bucket: BucketType; monthly_cap_cents: number }) =>
    apiFetch<{ budget: BudgetItem }>('/api/budgets', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateBudget: (
    budgetId: string,
    body: { name?: string; bucket?: BucketType; monthly_cap_cents?: number },
  ) =>
    apiFetch<{ budget: BudgetItem }>(`/api/budgets/${budgetId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteBudget: (budgetId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/budgets/${budgetId}`, { method: 'DELETE' }),
  getTransactions: (month: string, type?: string, q?: string) => {
    const params = new URLSearchParams({ month });
    if (type) params.set('type', type);
    if (q) params.set('q', q);
    return cachedGet<{ transactions: TransactionItem[] }>(
      `txs:${params.toString()}`,
      `/api/transactions?${params.toString()}`,
    );
  },
  createTransaction: (body: {
    type: TransactionType;
    amount_cents: number;
    currency: CurrencyCode;
    title: string;
    category_id?: string | null;
    account_id?: string | null;
    source_account_id?: string | null;
    month_key: string;
    occurred_at?: string;
    notes?: string;
  }) => queuedPost<{ transaction: TransactionItem }>('/api/transactions', body, body.title),
  updateTransaction: (
    txId: string,
    body: {
      title?: string;
      amount_cents?: number;
      category_id?: string | null;
      account_id?: string | null;
      month_key?: string;
      occurred_at?: string;
    },
  ) =>
    apiFetch<{ transaction: TransactionItem }>(`/api/transactions/${txId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteTransaction: (txId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/transactions/${txId}`, { method: 'DELETE' }),
  exportCsvUrl: (month: string) =>
    `/api/transactions/export.csv?month=${encodeURIComponent(month)}`,

  getBills: () => apiFetch<{ bills: BillItem[] }>('/api/bills'),
  createBill: (body: { title: string; amount_cents: number; due_day: number; account_id?: string | null }) =>
    apiFetch<{ bill: BillItem }>('/api/bills', { method: 'POST', body: JSON.stringify(body) }),
  updateBill: (
    billId: string,
    body: { title?: string; amount_cents?: number; due_day?: number; account_id?: string | null },
  ) =>
    apiFetch<{ bill: BillItem }>(`/api/bills/${billId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteBill: (billId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/bills/${billId}`, { method: 'DELETE' }),
  payBill: (billId: string, month_key: string, account_id?: string | null) =>
    apiFetch<{ bill: BillItem }>(`/api/bills/${billId}/pay`, {
      method: 'POST',
      body: JSON.stringify({ month_key, account_id }),
    }),
  fundPartner: (
    userId: string,
    body: {
      amount_cents: number;
      source: 'pool' | 'external' | 'my_wallet';
      month_key: string;
      note?: string;
    },
  ) => queuedPost<{ wallet: Account }>(`/api/partners/${userId}/fund`, body, 'Wallet Fund'),

  getGoals: () => apiFetch<{ goals: GoalItem[] }>('/api/goals'),
  createGoal: (body: { title: string; target_cents: number; monthly_target_cents: number }) =>
    apiFetch<{ goal: GoalItem }>('/api/goals', { method: 'POST', body: JSON.stringify(body) }),
  updateGoal: (
    goalId: string,
    body: { title?: string; target_cents?: number; monthly_target_cents?: number },
  ) =>
    apiFetch<{ goal: GoalItem }>(`/api/goals/${goalId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteGoal: (goalId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/goals/${goalId}`, { method: 'DELETE' }),
  contributeGoal: (goalId: string, body: { amount_cents: number; account_id?: string | null; month_key: string }) =>
    apiFetch<{ goal: GoalItem }>(`/api/goals/${goalId}/contribute`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getDebts: () => apiFetch<{ debts: DebtItem[] }>('/api/debts'),
  createDebt: (body: {
    name: string;
    lender: string;
    starting_balance_cents: number;
    current_balance_cents: number;
    apr_percent: number;
    minimum_payment_cents: number;
    due_day: number;
    owner_type: 'shared' | 'partner_a' | 'partner_b';
  }) => apiFetch<{ debt: DebtItem }>('/api/debts', { method: 'POST', body: JSON.stringify(body) }),
  updateDebt: (
    debtId: string,
    body: {
      name?: string;
      current_balance_cents?: number;
      apr_percent?: number;
      minimum_payment_cents?: number;
    },
  ) =>
    apiFetch<{ debt: DebtItem }>(`/api/debts/${debtId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteDebt: (debtId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/debts/${debtId}`, { method: 'DELETE' }),
  payDebt: (debtId: string, body: { amount_cents: number; account_id?: string | null; month_key: string }) =>
    apiFetch<{ debt: DebtItem }>(`/api/debts/${debtId}/pay`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  simulateDebts: (strategy: 'avalanche' | 'snowball', extraCents: number) =>
    apiFetch<DebtSimulation>(`/api/debts/simulate?strategy=${strategy}&extra_cents=${extraCents}`),

  getVentures: () => apiFetch<{ ventures: VentureItem[]; portfolio: PortfolioSummary }>('/api/ventures'),
  createVenture: (body: { name: string; venture_type: string; currency: CurrencyCode; start_date: string }) =>
    apiFetch<{ venture: VentureItem }>('/api/ventures', { method: 'POST', body: JSON.stringify(body) }),
  updateVenture: (
    ventureId: string,
    body: { name?: string; status?: 'active' | 'exited' | 'paused'; current_valuation_cents?: number },
  ) =>
    apiFetch<{ venture: VentureItem }>(`/api/ventures/${ventureId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteVenture: (ventureId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/ventures/${ventureId}`, { method: 'DELETE' }),
  deployCapital: (ventureId: string, body: { amount_cents: number; account_id?: string | null; month_key: string }) =>
    apiFetch<{ venture: VentureItem }>(`/api/ventures/${ventureId}/capital`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  logVentureReturn: (
    ventureId: string,
    body: { amount_cents: number; account_id?: string | null; month_key: string; sweep_target: 'pool' | 'savings' | 'reinvest' },
  ) =>
    apiFetch<{ venture: VentureItem }>(`/api/ventures/${ventureId}/return`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getGamification: (month: string) =>
    apiFetch<GamificationData>(`/api/gamification?month=${encodeURIComponent(month)}`),
  createChallenge: (body: {
    title: string;
    description: string;
    rule_type: string;
    target_value: number;
    xp_reward: number;
    month_key: string;
  }) => apiFetch<{ challenge: ChallengeItem }>('/api/challenges', { method: 'POST', body: JSON.stringify(body) }),

  getKudos: () => cachedGet<{ kudos: KudosItem[] }>('kudos', '/api/kudos'),
  sendKudos: (body: { message: string; context_label?: string }) =>
    queuedPost<{ kudos: KudosItem }>('/api/kudos', body, 'Partner High-Five'),

  getCloseout: (month: string) =>
    apiFetch<{ closeout: CloseoutData }>(`/api/closeouts?month=${encodeURIComponent(month)}`),
  saveCloseout: (body: CloseoutData) =>
    apiFetch<{ closeout: CloseoutData }>('/api/closeouts', { method: 'POST', body: JSON.stringify(body) }),
  getAuditLogs: (limit = 50) =>
    cachedGet<{ audit_logs: AuditLogItem[] }>('audit_logs', `/api/audit-logs?limit=${limit}`),
  getSpaces: () => apiFetch<{ spaces: UserSpaceItem[] }>('/api/spaces'),
  activateSpace: (spaceId: string) =>
    apiFetch<SpaceBundle>(`/api/spaces/${encodeURIComponent(spaceId)}/activate`, {
      method: 'POST',
    }),
  exitSpace: () =>
    apiFetch<{ exited_space_id: string; active_space_id: string | null }>(
      '/api/spaces/current/exit',
      { method: 'POST' },
    ),
  closeSpace: () => apiFetch<SpaceBundle>('/api/spaces/current/close', { method: 'POST' }),
  updateSpaceSettings: (body: {
    name?: string;
    monthly_pool_target_cents?: number;
    needs_target_pct?: number;
    wants_target_pct?: number;
    future_target_pct?: number;
    fx_rates?: Record<string, number>;
  }) =>
    apiFetch<SpaceBundle>('/api/spaces/current', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteSpace: (confirmName: string) =>
    apiFetch<{ deleted_space_id: string; active_space_id: string | null }>(
      '/api/spaces/current',
      {
        method: 'DELETE',
        body: JSON.stringify({ confirm_name: confirmName }),
      },
    ),
  getNotifications: () =>
    apiFetch<{ notifications: NotificationItem[]; unread_count: number }>('/api/notifications'),
  markNotificationsRead: (body: { all?: boolean; id?: string }) =>
    apiFetch<{ ok: boolean }>('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getNotificationPreferences: () =>
    apiFetch<{ preferences: NotificationPreferences }>('/api/notifications/preferences'),
  updateNotificationPreferences: (body: Partial<Record<
    'daily_reminder_enabled' | 'bill_reminders_enabled' | 'partner_alerts_enabled' | 'money_date_enabled',
    boolean
  >> & { reminder_time?: string; timezone?: string }) =>
    apiFetch<{ preferences: NotificationPreferences }>('/api/notifications/preferences', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getVapidPublicKey: () =>
    apiFetch<{ public_key: string; configured: boolean }>('/api/push/vapid-public-key'),
  subscribePush: (body: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    apiFetch<{ subscribed: boolean; id: string }>('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};
