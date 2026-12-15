import { useState } from 'react';
import { api, type BudgetItem, type BucketType } from '../lib/api';
import { formatCurrency, parseMajorToCents, type CurrencyCode } from '../lib/currency';

interface Props {
  currency: CurrencyCode;
  budgets: BudgetItem[];
  onBudgetCreated: () => void;
}

export function BudgetsView({ currency, budgets, onBudgetCreated }: Props) {
  const [name, setName] = useState('');
  const [bucket, setBucket] = useState<BucketType>('needs');
  const [cap, setCap] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await api.createBudget({
        name: name.trim(),
        bucket,
        monthly_cap_cents: parseMajorToCents(cap),
      });
      setName('');
      setCap('');
      onBudgetCreated();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {budgets.map((b) => {
          const spent = b.spent_cents ?? 0;
          const pct = b.monthly_cap_cents > 0 ? Math.min(100, (spent / b.monthly_cap_cents) * 100) : 0;
          const barColor =
            b.status === 'over_cap'
              ? 'bg-red-500'
              : b.status === 'approaching_cap'
                ? 'bg-amber-500'
                : 'bg-emerald-500';
          const badge =
            b.status === 'over_cap'
              ? 'Over Pack'
              : b.status === 'approaching_cap'
                ? 'Watch the Trail'
                : 'Cozy Buffer';

          return (
            <div key={b.id} className="bg-[#121A26] border border-[#1F2A3A] rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold text-sm">{b.name}</div>
                  <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
                    {b.bucket}
                  </div>
                </div>
                <span
                  className={`text-xs font-medium ${
                    b.status === 'over_cap'
                      ? 'text-red-400'
                      : b.status === 'approaching_cap'
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                  }`}
                >
                  {badge}
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#0B1017] overflow-hidden">
                <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
              </div>
              <div className="flex justify-between text-xs font-mono-num text-[#94A3B8]">
                <span>{formatCurrency(spent, currency)} used</span>
                <span>Pack {formatCurrency(b.monthly_cap_cents, currency)}</span>
              </div>
            </div>
          );
        })}
      </div>

      <form
        onSubmit={handleAdd}
        className="bg-[#121A26] border border-[#1F2A3A] rounded-2xl p-5 flex flex-col sm:flex-row gap-3 items-end"
      >
        <div className="flex-1 w-full">
          <label className="block text-xs text-[#94A3B8] mb-1">New Supply Pack</label>
          <input
            type="text"
            required
            placeholder="e.g. Medical & Pharmacy"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-[#0B1017] border border-[#1F2A3A] rounded-xl px-3 py-2.5 text-xs"
          />
        </div>
        <div>
          <label className="block text-xs text-[#94A3B8] mb-1">Bucket</label>
          <select
            value={bucket}
            onChange={(e) => setBucket(e.target.value as BucketType)}
            className="bg-[#0B1017] border border-[#1F2A3A] rounded-xl px-3 py-2.5 text-xs"
          >
            <option value="needs">Needs</option>
            <option value="wants">Wants</option>
            <option value="future">Future</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-[#94A3B8] mb-1">Monthly Cap</label>
          <input
            type="text"
            inputMode="decimal"
            required
            placeholder="50,000"
            value={cap}
            onChange={(e) => setCap(e.target.value)}
            className="w-32 bg-[#0B1017] border border-[#1F2A3A] rounded-xl px-3 py-2.5 text-xs font-mono-num"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0B1017] font-semibold text-xs"
        >
          {saving ? 'Adding...' : 'Add Pack'}
        </button>
      </form>
    </div>
  );
}
