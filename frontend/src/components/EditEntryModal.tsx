import { useState } from 'react';
import { Paperclip, Trash2, X } from 'lucide-react';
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
  const [hasReceipt, setHasReceipt] = useState(Boolean(tx.receipt_key));
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleReceiptUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Receipt file must be 5 MB or smaller');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.includes(',') ? dataUrl.split(',', 2)[1] : dataUrl;
      await api.uploadReceipt(tx.id, file.type || 'image/png', base64);
      setHasReceipt(true);
      setReceiptUrl(dataUrl);
      onSaved('Receipt attached!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload receipt');
    } finally {
      setBusy(false);
    }
  }

  async function handleViewReceipt() {
    setError(null);
    setBusy(true);
    try {
      const res = await api.getReceipt(tx.id);
      setReceiptUrl(`data:${res.content_type};base64,${res.data_base64}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load receipt');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveReceipt() {
    setError(null);
    setBusy(true);
    try {
      await api.deleteReceipt(tx.id);
      setHasReceipt(false);
      setReceiptUrl(null);
      onSaved('Receipt removed');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove receipt');
    } finally {
      setBusy(false);
    }
  }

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

          <div className="p-3 rounded-xl bg-[#141311] border border-[#2E2A24] space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#A39B8F] font-medium">
                <Paperclip className="h-3.5 w-3.5 text-[#D49A56]" />
                Receipt Photo (R2)
              </span>
              {hasReceipt && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleViewReceipt}
                    className="text-[#72B58F] hover:underline"
                  >
                    View
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRemoveReceipt}
                    className="text-[#D97575] hover:underline"
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
            <input
              type="file"
              aria-label="Attach receipt"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              onChange={handleReceiptUpload}
              className="block w-full text-[11px] text-[#A39B8F] file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-[#24211D] file:text-[#F4EFE6]"
            />
            {receiptUrl && receiptUrl.startsWith('data:image/') && (
              <img
                src={receiptUrl}
                alt="Attached receipt"
                className="max-h-40 rounded-lg border border-[#2E2A24] object-contain"
              />
            )}
          </div>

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
