import { describe, expect, it } from 'vitest';
import { formatCurrency, parseMajorToCents } from './currency';

describe('formatCurrency', () => {
  it('formats NGN kobo as tabular Naira', () => {
    expect(formatCurrency(125_000_000, 'NGN')).toBe('₦1,250,000.00');
    expect(formatCurrency(0, 'NGN')).toBe('₦0.00');
    expect(formatCurrency(-5_000_000, 'NGN')).toBe('-₦50,000.00');
  });

  it('formats secondary currencies', () => {
    expect(formatCurrency(120_050, 'USD')).toBe('$1,200.50');
    expect(formatCurrency(50_000, 'GBP')).toBe('£500.00');
    expect(formatCurrency(25_000, 'EUR')).toBe('€250.00');
  });
});

describe('parseMajorToCents', () => {
  it('parses major units with commas into integer cents', () => {
    expect(parseMajorToCents('850,000')).toBe(85_000_000);
    expect(parseMajorToCents('1250.50')).toBe(125_050);
    expect(parseMajorToCents('')).toBe(0);
  });
});
