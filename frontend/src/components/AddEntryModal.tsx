import { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { api, type Account, type BudgetItem, type TransactionType } from '../lib/api';
import { parseMajorToCents, type CurrencyCode } from '../lib/currency';

interface Props {
  currency: CurrencyCode;
  monthKey: string;
  accounts: Account[];
  budgets: BudgetItem[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

const QUICK_CHIPS: Array<{
  label: string;
  emoji: string;
  type: TransactionType;
  categoryHint?: string;
}> = [
  { label: 'Groceries', emoji: '🛒', type: 'expense', categoryHint: 'grocer' },
  { label: 'Power & Fuel', emoji: '⚡', type: 'expense', categoryHint: 'power' },
  { label: 'Date Night', emoji: '🌙', type: 'expense', categoryHint: 'dining' },
  { label: 'Data & Airtime', emoji: '📶', type: 'expense', categoryHint: 'data' },
  { label: 'Pool Fuel-Up', emoji: '🏕️', type: 'pool_deposit' },
];

export function AddEntryModal({
  currency,
  monthKey,
  accounts,
  budgets,
  onClose,
  onSaved,
}: Props) {
  const [type, setType] = useState<TransactionType>('expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState(budgets[0]?.id ?? '');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function applyChip(chip: (typeof QUICK_CHIPS)[number]) {
    setType(chip.type);
    setTitle(chip.label);
    if (chip.categoryHint) {
      const match = budgets.find((b) =>
        b.name.toLowerCase().includes(chip.categoryHint!.toLowerCase()),
      );
      if (match) setCategoryId(match.id);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const amountCents = parseMajorToCents(amount);
    if (amountCents <= 0) {
      setError('Enter an amount greater than 0');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.createTransaction({
        type,
        amount_cents: amountCents,
        currency,
        title: title.trim(),
        category_id: type === 'expense' ? categoryId || null : null,
        account_id: accountId || null,
        month_key: monthKey,
      });
      onSaved(res.queued ? 'Saved offline · will auto-sync!' : '+10 XP · Entry logged!');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save entry');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
      <div className="w-full sm:max-w-md bg-[#121A26] border-t sm:border border-[#1F2A3A] rounded-t-3xl sm:rounded-2xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <h2 className="text-lg font-bold">Quick Trail Log</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-[#94A3B8] hover:text-[#F1F5F9]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 mb-4">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => applyChip(chip)}
              className="px-3 py-1.5 rounded-full bg-[#192334] hover:bg-emerald-500/15 border border-[#243247] hover:border-emerald-500/40 text-xs font-medium transition"
            >
              {chip.emoji} {chip.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#0B1017] border border-[#1F2A3A] rounded-xl">
            <button
              type="button"
              onClick={() => setType('expense')}
              className={`py-2.5 text-xs font-semibold rounded-lg ${
                type === 'expense'
                  ? 'bg-[#192334] text-emerald-400 border border-[#243247]'
                  : 'text-[#94A3B8]'
              }`}
            >
              Shared Spend
            </button>
            <button
              type="button"
              onClick={() => setType('pool_deposit')}
              className={`py-2.5 text-xs font-semibold rounded-lg ${
                type === 'pool_deposit'
                  ? 'bg-[#192334] text-amber-400 border border-[#243247]'
                  : 'text-[#94A3B8]'
              }`}
            >
              Fuel Camp Pool
            </button>
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">What happened?</label>
            <input
              type="text"
              required
              placeholder={type === 'expense' ? 'e.g. Shoprite Groceries' : 'e.g. Monthly Pool Fuel'}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#0B1017] border border-[#1F2A3A] rounded-xl px-3.5 py-3 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Amount ({currency})</label>
            <input
              type="text"
              inputMode="decimal"
              required
              placeholder="45,000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full bg-[#0B1017] border border-[#1F2A3A] rounded-xl px-3.5 py-3 text-base font-mono-num focus:outline-none focus:border-emerald-500"
            />
          </div>

          {type === 'expense' && budgets.length > 0 && (
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Supply Pack</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full bg-[#0B1017] border border-[#1F2A3A] rounded-xl px-3 py-3 text-sm focus:outline-none focus:border-emerald-500"
              >
                {budgets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.bucket})
                  </option>
                ))}
              </select>
            </div>
          )}

          {accounts.length > 0 && (
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Account</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full bg-[#0B1017] border border-[#1F2A3A] rounded-xl px-3 py-3 text-sm focus:outline-none focus:border-emerald-500"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0B1017] font-bold text-sm transition"
          >
            {submitting ? 'Saving...' : 'Save to Campfire Log'}
          </button>
        </form>
      </div>
    </div>
  );
}
