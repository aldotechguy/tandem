import type { CurrencyCode } from './currency';

export type PoolRole = 'contributor' | 'dependent';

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
};
