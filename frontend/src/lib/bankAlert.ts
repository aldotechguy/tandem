import type { TransactionType } from './api';

export interface ParsedBankAlert {
  type: TransactionType;
  amountMajor: string;
  title: string;
  date?: string;
  categoryHint?: string;
}

const AMOUNT_RE =
  /(?:amt|amount|debit|credit|ngn|₦|n|usd|\$|gbp|£|eur|€)[:\s]*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i;
const CURRENCY_FIRST_RE =
  /(?:ngn|₦|usd|\$|gbp|£|eur|€)\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i;
const DATE_ISO_RE = /(\d{4})-(\d{2})-(\d{2})/;
const DATE_DMY_RE = /(\d{1,2})[/-](\d{1,2})[/-](\d{4})/;
const DESC_RE =
  /(?:desc|description|narration|remark|remarks|details|from|to)[:\s-]+([^|\n\r;]{3,60})/i;

function detectCategoryHint(text: string): string | undefined {
  const lower = text.toLowerCase();
  if (/shoprite|spar|justrite|market|grocer|supermarket|ebeano/.test(lower)) return 'grocer';
  if (/ikedc|ekedc|phcn|aedc|power|fuel|petrol|diesel|total|mobil|nnpc|filling/.test(lower))
    return 'power';
  if (/mtn|airtel|glo|9mobile|data|airtime|spectranet|fiber/.test(lower)) return 'data';
  if (/restaurant|cafe|chicken|pizza|suya|uber eats|chowdeck|glovo|dining/.test(lower))
    return 'dining';
  return undefined;
}

/**
 * Parse common Nigerian / general bank debit or credit SMS/email alerts into
 * structured transaction fields for quick logging.
 */
export function parseBankAlert(rawText: string): ParsedBankAlert | null {
  const text = rawText.replace(/\s+/g, ' ').trim();
  if (!text) return null;

  const isCredit = /\b(credit|cr\b|credited|received|inflow|deposit)\b/i.test(text);
  const isDebit = /\b(debit|dr\b|debited|paid|purchase|pos|transfer to|withdrawal)\b/i.test(text);
  const type: TransactionType = isCredit && !isDebit ? 'pool_deposit' : 'expense';

  const amtMatch = text.match(CURRENCY_FIRST_RE) || text.match(AMOUNT_RE);
  if (!amtMatch) return null;
  const cleanedAmount = amtMatch[1].replace(/,/g, '');
  const numericAmount = Number(cleanedAmount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) return null;

  let date: string | undefined;
  const isoMatch = text.match(DATE_ISO_RE);
  if (isoMatch) {
    date = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  } else {
    const dmyMatch = text.match(DATE_DMY_RE);
    if (dmyMatch) {
      const dd = dmyMatch[1].padStart(2, '0');
      const mm = dmyMatch[2].padStart(2, '0');
      const yyyy = dmyMatch[3];
      date = `${yyyy}-${mm}-${dd}`;
    }
  }

  let title = isCredit && !isDebit ? 'Bank Credit Alert' : 'Bank Debit Alert';
  const descMatch = text.match(DESC_RE);
  if (descMatch && descMatch[1]) {
    title = descMatch[1]
      .replace(/\s+\b(?:date|bal|avail|available|ref|time|value date)\b[:\s].*$/i, '')
      .trim()
      .replace(/[.,;:]+$/, '');
  }

  return {
    type,
    amountMajor: numericAmount.toFixed(2),
    title,
    date,
    categoryHint: type === 'expense' ? detectCategoryHint(text) : undefined,
  };
}
