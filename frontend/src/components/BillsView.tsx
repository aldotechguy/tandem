import { useState } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import { api, type Account, type BillItem } from '../lib/api';
import { formatCurrency, parseMajorToCents, type CurrencyCode } from '../lib/currency';

interface Props {
  currency: CurrencyCode;
  monthKey: string;
  bills: BillItem[];
  accounts: Account[];
  onRefresh: () => void;
}

export function BillsView({ currency, monthKey, bills, accounts, onRefresh }: Props) {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDay, setDueDay] = useState('15');
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const amountCents = parseMajorToCents(amount);
    if (!title.trim() || amountCents <= 0) return;
    await api.createBill({
      title: title.trim(),
      amount_cents: amountCents,
      due_day: Math.min(31, Math.max(1, Number(dueDay) || 1)),
      account_id: accounts[0]?.id ?? null,
    });
    setTitle('');
    setAmount('');
    onRefresh();
  }

  async function handlePay(billId: string) {
    setBusyId(billId);
    try {
      await api.payBill(billId, monthKey);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-semibold">Recurring Bills ({monthKey})</h2>
        {bills.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#94A3B8]">
            No recurring bills yet. Add rent, power, internet, or subscriptions below.
          </div>
        ) : (
          <div className="divide-y divide-[#1F2A3A]">
            {bills.map((b) => {
              const paid = b.last_paid_month_key === monthKey;
              return (
                <div key={b.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {paid ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    ) : (
                      <Clock className="h-4 w-4 text-amber-400 shrink-0" />
                    )}
                    <div>
                      <div className="text-sm font-medium">{b.title}</div>
                      <div className="text-xs text-[#94A3B8]">
                        Due Day {b.due_day} · {paid ? 'Paid' : 'Due Soon'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num text-sm font-semibold">
                      {formatCurrency(b.amount_cents, currency)}
                    </span>
                    {!paid && (
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => handlePay(b.id)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090D12] text-xs font-semibold"
                      >
                        {busyId === b.id ? 'Paying...' : 'Mark Paid'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <form
        onSubmit={handleCreate}
        className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5 flex flex-col sm:flex-row gap-3 items-end"
      >
        <div className="flex-1 w-full">
          <label className="block text-xs text-[#94A3B8] mb-1">Bill Title</label>
          <input
            type="text"
            required
            placeholder="e.g. Starlink Internet"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-xs text-[#94A3B8] mb-1">Amount</label>
          <input
            type="text"
            required
            placeholder="45,000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-32 bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs text-[#94A3B8] mb-1">Due Day</label>
          <input
            type="number"
            min={1}
            max={31}
            value={dueDay}
            onChange={(e) => setDueDay(e.target.value)}
            className="w-20 bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs font-mono-num"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090D12] font-semibold text-xs"
        >
          Add Bill
        </button>
      </form>
    </div>
  );
}
