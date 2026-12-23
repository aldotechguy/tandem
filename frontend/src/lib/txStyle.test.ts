import { describe, expect, it } from 'vitest';
import { getTxDirection, getTxDirectionMeta } from './txStyle';

describe('txStyle credit/debit/transfer helpers', () => {
  it('classifies inflows as credit, transfers as transfer, and outflows as debit', () => {
    expect(getTxDirection('pool_deposit')).toBe('credit');
    expect(getTxDirection('venture_return')).toBe('credit');
    expect(getTxDirection('transfer')).toBe('transfer');
    expect(getTxDirection('expense')).toBe('debit');
    expect(getTxDirection('debt_payment')).toBe('debit');
  });

  it('returns matching signs and labels for each direction', () => {
    expect(getTxDirectionMeta('pool_deposit').sign).toBe('+');
    expect(getTxDirectionMeta('pool_deposit').label).toBe('Credit');
    expect(getTxDirectionMeta('expense').sign).toBe('-');
    expect(getTxDirectionMeta('expense').label).toBe('Debit');
    expect(getTxDirectionMeta('transfer').sign).toBe('');
    expect(getTxDirectionMeta('transfer').label).toBe('Transfer');
  });
});
