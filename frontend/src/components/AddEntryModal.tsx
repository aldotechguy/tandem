import { useState } from 'react';
import { X } from 'lucide-react';
import { api, type Account, type BudgetItem, type TransactionType } from '../lib/api';
import { parseMajorToCents, type CurrencyCode } from '../lib/currency';

interface Props {
  currency: CurrencyCode;
  monthKey: string;
  accounts: Account[];
  budgets: BudgetItem[];
  onClose: () => void;
  onSaved: () => void;
}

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
      await api.createTransaction({
        type,
        amount_cents: amountCents,
        currency,
        title: title.trim(),
        category_id: type === 'expense' ? categoryId || null : null,
        account_id: accountId || null,
        month_key: monthKey,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save entry');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#111722] border border-[#1F2A3A] rounded-2xl p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold">Add Ledger Entry</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-[#94A3B8] hover:text-[#F1F5F9]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#090D12] border border-[#1F2A3A] rounded-xl">
            <button
              type="button"
              onClick={() => setType('expense')}
              className={`py-2 text-xs font-semibold rounded-lg ${
                type === 'expense'
                  ? 'bg-[#17202E] text-emerald-400 border border-[#1F2A3A]'
                  : 'text-[#94A3B8]'
              }`}
            >
              Shared Expense
            </button>
            <button
              type="button"
              onClick={() => setType('pool_deposit')}
              className={`py-2 text-xs font-semibold rounded-lg ${
                type === 'pool_deposit'
                  ? 'bg-[#17202E] text-emerald-400 border border-[#1F2A3A]'
                  : 'text-[#94A3B8]'
              }`}
            >
              Pool Deposit
            </button>
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Title</label>
            <input
              type="text"
              required
              placeholder={type === 'expense' ? 'e.g. Shoprite Groceries' : 'e.g. Monthly Pool Transfer'}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Amount ({currency})</label>
            <input
              type="text"
              required
              placeholder="45,000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3.5 py-2.5 text-sm font-mono-num focus:outline-none focus:border-emerald-500"
            />
          </div>

          {type === 'expense' && budgets.length > 0 && (
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Category</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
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
                className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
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
            className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090D12] font-semibold text-sm transition"
          >
            {submitting ? 'Saving...' : 'Save Entry'}
          </button>
        </form>
      </div>
    </div>
  );
}
