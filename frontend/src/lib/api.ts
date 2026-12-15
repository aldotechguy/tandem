import type { CurrencyCode } from './currency';

export type PoolRole = 'contributor' | 'dependent';
export type BucketType = 'needs' | 'wants' | 'future';
export type TransactionType =
  | 'expense'
  | 'pool_deposit'
  | 'transfer'
  | 'debt_payment'
  | 'goal_contribution'
  | 'venture_capital'
  | 'venture_return';

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  active_space_id: string | null;
}

export interface Space {
  id: string;
  name: string;
  currency: CurrencyCode;
  monthly_pool_target_cents: number;
  xp_total: number;
  active_streak_days: number;
  invite_code: string;
  member_count: number;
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
}

export interface TransactionItem {
  id: string;
  type: TransactionType;
  amount_cents: number;
  currency: CurrencyCode;
  title: string;
  category_id: string | null;
  account_id: string | null;
  month_key: string;
  occurred_at: string;
  notes: string;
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
  }>;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getMe: () => apiFetch<UserProfile>('/api/me'),
  getCurrentSpace: () => apiFetch<SpaceBundle>('/api/spaces/current'),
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
    apiFetch<OverviewData>(`/api/overview?month=${encodeURIComponent(month)}`),
  getAccounts: () => apiFetch<{ accounts: Account[] }>('/api/accounts'),
  getBudgets: () => apiFetch<{ budgets: BudgetItem[] }>('/api/budgets'),
  createBudget: (body: { name: string; bucket: BucketType; monthly_cap_cents: number }) =>
    apiFetch<{ budget: BudgetItem }>('/api/budgets', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getTransactions: (month: string, type?: string, q?: string) => {
    const params = new URLSearchParams({ month });
    if (type) params.set('type', type);
    if (q) params.set('q', q);
    return apiFetch<{ transactions: TransactionItem[] }>(`/api/transactions?${params.toString()}`);
  },
  createTransaction: (body: {
    type: TransactionType;
    amount_cents: number;
    currency: CurrencyCode;
    title: string;
    category_id?: string | null;
    account_id?: string | null;
    month_key: string;
    notes?: string;
  }) =>
    apiFetch<{ transaction: TransactionItem }>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  exportCsvUrl: (month: string) =>
    `/api/transactions/export.csv?month=${encodeURIComponent(month)}`,
};
