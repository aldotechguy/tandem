export interface OutboxItem {
  idempotencyKey: string;
  path: string;
  method: 'POST' | 'PUT' | 'DELETE';
  body: unknown;
  label: string;
  queuedAt: string;
}

const OUTBOX_KEY = 'tandem:outbox:v1';
const CACHE_PREFIX = 'tandem:cache:v1:';

export function writeCache<T>(key: string, value: T): void {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function getOutbox(): OutboxItem[] {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    return raw ? (JSON.parse(raw) as OutboxItem[]) : [];
  } catch {
    return [];
  }
}

function saveOutbox(items: OutboxItem[]): void {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearOutbox(): void {
  saveOutbox([]);
}

export function enqueueOutbox(
  item: Omit<OutboxItem, 'queuedAt'>,
): OutboxItem[] {
  const current = getOutbox();
  if (current.some((x) => x.idempotencyKey === item.idempotencyKey)) {
    return current;
  }
  const next = [...current, { ...item, queuedAt: new Date().toISOString() }];
  saveOutbox(next);
  return next;
}

export async function flushOutbox(
  sender: (item: OutboxItem) => Promise<void>,
): Promise<{ synced: number; remaining: number }> {
  const queue = getOutbox();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  const remaining: OutboxItem[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      await sender(item);
      synced += 1;
    } catch {
      remaining.push(item);
    }
  }

  saveOutbox(remaining);
  return { synced, remaining: remaining.length };
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const ACCESS_LOGOUT_PATH = '/cdn-cgi/access/logout';

/** Remove cached TanDem API payloads and queued offline mutations from localStorage. */
export function clearLocalSessionData(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && (k === OUTBOX_KEY || k.startsWith(CACHE_PREFIX))) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors
  }
}
