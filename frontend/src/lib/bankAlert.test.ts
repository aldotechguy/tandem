import { describe, expect, it } from 'vitest';
import { parseBankAlert } from './bankAlert';

describe('parseBankAlert', () => {
  it('parses an NGN debit alert with amount, narration, date, and category hint', () => {
    const alert =
      'Acct: XX1234 Debit: NGN 24,500.50 Desc: SHOPRITE LEKKI POS Date: 18-12-2026 Bal: NGN 150,000.00';
    const parsed = parseBankAlert(alert);
    expect(parsed).not.toBeNull();
    expect(parsed?.type).toBe('expense');
    expect(parsed?.amountMajor).toBe('24500.50');
    expect(parsed?.title).toMatch(/SHOPRITE LEKKI POS/i);
    expect(parsed?.date).toBe('2026-12-18');
    expect(parsed?.categoryHint).toBe('grocer');
  });

  it('parses an NGN credit alert as a pool deposit', () => {
    const alert = 'Credit Alert! Amt: ₦350,000.00 Remarks: Salary December Date: 2026-12-22';
    const parsed = parseBankAlert(alert);
    expect(parsed?.type).toBe('pool_deposit');
    expect(parsed?.amountMajor).toBe('350000.00');
    expect(parsed?.date).toBe('2026-12-22');
  });

  it('returns null when no monetary amount is found', () => {
    expect(parseBankAlert('Hello, your statement is ready.')).toBeNull();
  });
});
