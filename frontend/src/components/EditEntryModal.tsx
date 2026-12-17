import { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { api, type Account, type BudgetItem, type TransactionItem } from '../lib/api';
import { parseMajorToCents, type CurrencyCode } from '../lib/currency';
import { localDateToUtcIso, toLocalDateInputValue } from '../lib/datetime';

interface Props {
  currency: CurrencyCode;
  tx: TransactionItem;
  accounts: Account[];
  budgets: BudgetItem[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function EditEntryModal({ currency, tx, accounts, budgets, onClose, onSaved }: Props) {
  const [title, setTitle] = useState(tx.title);
  const [amount, setAmount] = useState(() => String((tx.amount_cents / 100).toFixed(2)));
  const [occurredDate, setOccurredDate] = useState(() => toLocalDateInputValue(tx.occurred_at));
  const [categoryId, setCategoryId] = useState(tx.category_id ?? '');
  const [accountId, setAccountId] = useState(tx.account_id ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const amountCents = parseMajorToCents(amount);
    if (amountCents <= 0) {
      setError('Amount must be greater than 0');
      return;
    }
    setBusy(true);
    try {
      await api.updateTransaction(tx.id, {
        title: title.trim(),
        amount_cents: amountCents,
        category_id: tx.type === 'expense' ? categoryId || null : tx.category_id,
        account_id: accountId || null,
        occurred_at: localDateToUtcIso(occurredDate),
      });
      onSaved('Entry updated & balances synced!');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update entry');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    try {
      await api.deleteTransaction(tx.id);
      onSaved('Entry deleted & balances reversed!');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete entry');
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center sm:p-4">
      <div className="w-full sm:max-w-md bg-[#1C1A17] border-t sm:border border-[#2E2A24] rounded-t-3xl sm:rounded-2xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">Edit Ledger Entry</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-[#A39B8F] hover:text-[#F4EFE6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">Amount ({currency})</label>
            <input
              type="text"
              inputMode="decimal"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3.5 py-2.5 text-base font-mono-num"
            />
          </div>

          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">Date</label>
            <input
              type="date"
              aria-label="Edit entry date"
              value={occurredDate}
              onChange={(e) => setOccurredDate(e.target.value)}
              className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3.5 py-2.5 text-sm font-mono-num"
            />
          </div>

          {tx.type === 'expense' && budgets.length > 0 && (
            <div>
              <label className="block text-xs text-[#A39B8F] mb-1">Supply Pack</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-sm"
              >
                <option value="">Uncategorized</option>
                {budgets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {accounts.length > 0 && (
            <div>
              <label className="block text-xs text-[#A39B8F] mb-1">Account</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-sm"
              >
                <option value="">Out of pocket</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-[#C95D5D]/10 border border-[#C95D5D]/30 text-xs text-[#D97575]">
              {error}
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="flex-1 py-3 rounded-xl bg-[#5E9E7A] text-[#141311] font-bold text-sm"
            >
              {busy ? 'Saving...' : 'Save Changes'}
            </button>

            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete entry"
                className="px-4 py-3 rounded-xl bg-[#24211D] border border-[#C95D5D]/40 text-[#D97575] text-xs font-semibold flex items-center gap-1.5"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleDelete}
                className="px-4 py-3 rounded-xl bg-[#C95D5D] text-[#141311] text-xs font-bold"
              >
                Confirm Delete
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
