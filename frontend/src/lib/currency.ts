export type CurrencyCode = 'NGN' | 'USD' | 'GBP' | 'EUR';

const SYMBOLS: Record<CurrencyCode, string> = {
  NGN: '₦',
  USD: '$',
  GBP: '£',
  EUR: '€',
};

export function formatCurrency(amountCents: number, currency: CurrencyCode = 'NGN'): string {
  const symbol = SYMBOLS[currency] ?? '₦';
  const sign = amountCents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(amountCents));
  const major = Math.floor(abs / 100);
  const minor = abs % 100;
  return `${sign}${symbol}${major.toLocaleString('en-US')}.${String(minor).padStart(2, '0')}`;
}

export function parseMajorToCents(input: string): number {
  const cleaned = input.replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const parsed = Number.parseFloat(cleaned);
  if (Number.isNaN(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}
