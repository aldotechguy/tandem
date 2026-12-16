import { useState } from 'react';
import { CheckCircle2, Clock, Pencil, Trash2 } from 'lucide-react';
import { api, type Account, type BillItem } from '../lib/api';
import { formatCurrency, parseMajorToCents, type CurrencyCode } from '../lib/currency';

interface Props {
  currency: CurrencyCode;
  monthKey: string;
  bills: BillItem[];
  accounts: Account[];
  currentUserId?: string;
  onRefresh: (toast?: string) => void;
}

export function BillsView({
  currency,
  monthKey,
  bills,
  accounts,
  currentUserId,
  onRefresh,
}: Props) {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDay, setDueDay] = useState('15');
  const [createAccountId, setCreateAccountId] = useState(accounts[0]?.id ?? '');
  const [payAccounts, setPayAccounts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editDueDay, setEditDueDay] = useState('15');

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const amountCents = parseMajorToCents(amount);
    if (!title.trim() || amountCents <= 0) return;
    await api.createBill({
      title: title.trim(),
      amount_cents: amountCents,
      due_day: Math.min(31, Math.max(1, Number(dueDay) || 1)),
      account_id: createAccountId || accounts[0]?.id || null,
    });
    setTitle('');
    setAmount('');
    onRefresh();
  }

  async function handlePay(b: BillItem) {
    setBusyId(b.id);
    try {
      const selectedAcct = payAccounts[b.id] ?? b.account_id ?? accounts[0]?.id ?? null;
      await api.payBill(b.id, monthKey, selectedAcct);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-semibold">Camp Upkeep &amp; Bills ({monthKey})</h2>
        {bills.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#A39B8F]">
            No recurring bills yet. Add rent, power, internet, or personal bills below.
          </div>
        ) : (
          <div className="divide-y divide-[#2E2A24]">
            {bills.map((b) => {
              const paid = b.last_paid_month_key === monthKey;
              const selectedAcct = payAccounts[b.id] ?? b.account_id ?? accounts[0]?.id ?? '';
              return (
                <div
                  key={b.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    {paid ? (
                      <CheckCircle2 className="h-4 w-4 text-[#72B58F] shrink-0" />
                    ) : (
                      <Clock className="h-4 w-4 text-[#D49A56] shrink-0" />
                    )}
                    <div>
                      <div className="text-sm font-medium">{b.title}</div>
                      <div className="text-xs text-[#A39B8F]">
                        Due Day {b.due_day} · {paid ? 'Paid' : 'Due Soon'}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono-num text-sm font-semibold">
                      {formatCurrency(b.amount_cents, currency)}
                    </span>
                    {!paid && accounts.length > 0 && (
                      <select
                        aria-label={`Pay ${b.title} from`}
                        value={selectedAcct}
                        onChange={(e) =>
                          setPayAccounts((prev) => ({ ...prev, [b.id]: e.target.value }))
                        }
                        className="bg-[#141311] border border-[#2E2A24] rounded-xl px-2.5 py-1.5 text-xs"
                      >
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {!paid && (
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => handlePay(b)}
                        className="px-3 py-1.5 rounded-xl bg-[#5E9E7A] hover:bg-[#6FB08B] text-[#141311] text-xs font-semibold"
                      >
                        {busyId === b.id ? 'Paying...' : 'Mark Paid'}
                      </button>
                    )}
                    {(!b.created_by_uid || !currentUserId || b.created_by_uid === currentUserId) && (
                      <>
                        <button
                          type="button"
                          aria-label={`Edit ${b.title}`}
                          onClick={() => {
                            setEditingId(b.id);
                            setEditTitle(b.title);
                            setEditAmount(String(Math.round(b.amount_cents / 100)));
                            setEditDueDay(String(b.due_day));
                          }}
                          className="p-1.5 text-[#A39B8F] hover:text-[#F4EFE6]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${b.title}`}
                          onClick={async () => {
                            await api.deleteBill(b.id);
                            onRefresh('Bill deleted & Safe-to-Spend updated!');
                          }}
                          className="p-1.5 text-[#A39B8F] hover:text-[#D97575]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                  {editingId === b.id && (
                    <div className="w-full flex flex-wrap gap-2 pt-2">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="flex-1 bg-[#141311] border border-[#2E2A24] rounded-lg px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        value={editAmount}
                        onChange={(e) => setEditAmount(e.target.value)}
                        className="w-28 bg-[#141311] border border-[#2E2A24] rounded-lg px-2.5 py-1.5 text-xs font-mono-num"
                      />
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={editDueDay}
                        onChange={(e) => setEditDueDay(e.target.value)}
                        className="w-16 bg-[#141311] border border-[#2E2A24] rounded-lg px-2 py-1.5 text-xs font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await api.updateBill(b.id, {
                            title: editTitle.trim(),
                            amount_cents: parseMajorToCents(editAmount),
                            due_day: Math.min(31, Math.max(1, Number(editDueDay) || 1)),
                          });
                          setEditingId(null);
                          onRefresh('Bill updated & Safe-to-Spend synced!');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#5E9E7A] text-[#141311] text-xs font-semibold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#24211D] text-xs text-[#A39B8F]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <form
        onSubmit={handleCreate}
        className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5 flex flex-col sm:flex-row flex-wrap gap-3 items-end"
      >
        <div className="flex-1 min-w-[160px] w-full">
          <label className="block text-xs text-[#A39B8F] mb-1">Bill Title</label>
          <input
            type="text"
            required
            placeholder="e.g. Starlink Internet"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-xs text-[#A39B8F] mb-1">Amount</label>
          <input
            type="text"
            inputMode="decimal"
            required
            placeholder="45,000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-32 bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs text-[#A39B8F] mb-1">Due Day</label>
          <input
            type="number"
            min={1}
            max={31}
            value={dueDay}
            onChange={(e) => setDueDay(e.target.value)}
            className="w-20 bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs font-mono-num"
          />
        </div>
        {accounts.length > 0 && (
          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">Pay From</label>
            <select
              value={createAccountId || accounts[0]?.id || ''}
              onChange={(e) => setCreateAccountId(e.target.value)}
              className="bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-[#5E9E7A] hover:bg-[#6FB08B] text-[#141311] font-semibold text-xs"
        >
          Add Bill
        </button>
      </form>
    </div>
  );
}
