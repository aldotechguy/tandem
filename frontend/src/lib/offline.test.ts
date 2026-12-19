import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLocalSessionData,
  clearOutbox,
  enqueueOutbox,
  flushOutbox,
  getOutbox,
  readCache,
  writeCache,
} from './offline';

describe('Offline Read Cache & Outbox', () => {
  beforeEach(() => {
    localStorage.clear();
    clearOutbox();
  });

  it('caches and retrieves JSON payloads by key', () => {
    writeCache('overview:2026-12', { safe_to_spend_cents: 50_000_00 });
    expect(readCache<{ safe_to_spend_cents: number }>('overview:2026-12')).toEqual({
      safe_to_spend_cents: 50_000_00,
    });
    expect(readCache('missing')).toBeNull();
  });

  it('enqueues offline mutations and deduplicates by idempotencyKey', () => {
    enqueueOutbox({
      idempotencyKey: 'k1',
      path: '/api/transactions',
      method: 'POST',
      body: { title: 'Groceries', amount_cents: 100_00 },
      label: 'Groceries',
    });
    enqueueOutbox({
      idempotencyKey: 'k1',
      path: '/api/transactions',
      method: 'POST',
      body: { title: 'Groceries', amount_cents: 100_00 },
      label: 'Groceries',
    });

    expect(getOutbox()).toHaveLength(1);
  });

  it('flushes queued items when online and keeps failed items when offline', async () => {
    enqueueOutbox({
      idempotencyKey: 'k1',
      path: '/api/transactions',
      method: 'POST',
      body: { title: 'Item 1' },
      label: 'Item 1',
    });
    enqueueOutbox({
      idempotencyKey: 'k2',
      path: '/api/kudos',
      method: 'POST',
      body: { message: 'Teamwork!' },
      label: 'Kudos',
    });

    const sender = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Network offline'));

    const res = await flushOutbox(sender);
    expect(res.synced).toBe(1);
    expect(res.remaining).toBe(1);
    expect(getOutbox()[0].idempotencyKey).toBe('k2');
  });

  it('clears TanDem cache and outbox on logout while preserving unrelated keys', () => {
    writeCache('me', { id: 'u1' });
    enqueueOutbox({
      idempotencyKey: 'k3',
      path: '/api/transactions',
      method: 'POST',
      body: { title: 'Fuel' },
      label: 'Fuel',
    });
    localStorage.setItem('unrelated:key', 'keep-me');

    clearLocalSessionData();

    expect(readCache('me')).toBeNull();
    expect(getOutbox()).toHaveLength(0);
    expect(localStorage.getItem('unrelated:key')).toBe('keep-me');
  });
});
