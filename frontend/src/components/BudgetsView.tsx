import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { api, type BudgetItem, type BucketType } from '../lib/api';
import { formatCurrency, parseMajorToCents, type CurrencyCode } from '../lib/currency';

interface Props {
  currency: CurrencyCode;
  budgets: BudgetItem[];
  currentUserId?: string;
  onBudgetCreated: (toast?: string) => void;
}

export function BudgetsView({ currency, budgets, currentUserId, onBudgetCreated }: Props) {
  const [name, setName] = useState('');
  const [bucket, setBucket] = useState<BucketType>('needs');
  const [cap, setCap] = useState('');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editBucket, setEditBucket] = useState<BucketType>('needs');
  const [editCap, setEditCap] = useState('');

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
      onBudgetCreated('Supply Pack added!');
    } finally {
      setSaving(false);
    }
  }

  function startEdit(b: BudgetItem) {
    setEditingId(b.id);
    setEditName(b.name);
    setEditBucket(b.bucket);
    setEditCap(String(Math.round(b.monthly_cap_cents / 100)));
  }

  async function saveEdit(budgetId: string) {
    await api.updateBudget(budgetId, {
      name: editName.trim(),
      bucket: editBucket,
      monthly_cap_cents: parseMajorToCents(editCap),
    });
    setEditingId(null);
    onBudgetCreated('Supply Pack updated & Unassigned synced!');
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {budgets.map((b) => {
          const spent = b.spent_cents ?? 0;
          const pct = b.monthly_cap_cents > 0 ? Math.min(100, (spent / b.monthly_cap_cents) * 100) : 0;
          const barColor =
            b.status === 'over_cap'
              ? 'bg-[#C95D5D]'
              : b.status === 'approaching_cap'
                ? 'bg-[#D49A56]'
                : 'bg-[#5E9E7A]';
          const badge =
            b.status === 'over_cap'
              ? 'Over Pack'
              : b.status === 'approaching_cap'
                ? 'Watch the Trail'
                : 'Cozy Buffer';

          if (editingId === b.id) {
            return (
              <div
                key={b.id}
                className="bg-[#1C1A17] border border-[#5E9E7A] rounded-2xl p-5 space-y-3"
              >
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs"
                />
                <div className="flex gap-2">
                  <select
                    value={editBucket}
                    onChange={(e) => setEditBucket(e.target.value as BucketType)}
                    className="bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs"
                  >
                    <option value="needs">Needs</option>
                    <option value="wants">Wants</option>
                    <option value="future">Future</option>
                  </select>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={editCap}
                    onChange={(e) => setEditCap(e.target.value)}
                    className="flex-1 bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs font-mono-num"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => saveEdit(b.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#5E9E7A] text-[#141311] text-xs font-semibold"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="px-3 py-1.5 rounded-lg bg-[#24211D] text-xs text-[#A39B8F]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            );
          }

          return (
            <div key={b.id} className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm">{b.name}</div>
                  <div className="text-[11px] uppercase tracking-wider text-[#A39B8F]">
                    {b.bucket}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-medium ${
                      b.status === 'over_cap'
                        ? 'text-[#D97575]'
                        : b.status === 'approaching_cap'
                          ? 'text-[#D49A56]'
                          : 'text-[#72B58F]'
                    }`}
                  >
                    {badge}
                  </span>
                  {(!b.created_by_uid || !currentUserId || b.created_by_uid === currentUserId) && (
                    <>
                      <button
                        type="button"
                        aria-label={`Edit ${b.name}`}
                        onClick={() => startEdit(b)}
                        className="p-1 text-[#A39B8F] hover:text-[#F4EFE6]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Archive ${b.name}`}
                        onClick={async () => {
                          await api.deleteBudget(b.id);
                          onBudgetCreated('Supply Pack archived & Unassigned updated!');
                        }}
                        className="p-1 text-[#A39B8F] hover:text-[#D97575]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="h-2 rounded-full bg-[#141311] overflow-hidden">
                <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
              </div>
              <div className="flex justify-between text-xs font-mono-num text-[#A39B8F]">
                <span>{formatCurrency(spent, currency)} used</span>
                <span>Pack {formatCurrency(b.monthly_cap_cents, currency)}</span>
              </div>
            </div>
          );
        })}
      </div>

      <form
        onSubmit={handleAdd}
        className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5 flex flex-col sm:flex-row gap-3 items-end"
      >
        <div className="flex-1 w-full">
          <label className="block text-xs text-[#A39B8F] mb-1">New Supply Pack</label>
          <input
            type="text"
            required
            placeholder="e.g. Medical & Pharmacy"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-xs"
          />
        </div>
        <div>
          <label className="block text-xs text-[#A39B8F] mb-1">Bucket</label>
          <select
            value={bucket}
            onChange={(e) => setBucket(e.target.value as BucketType)}
            className="bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-xs"
          >
            <option value="needs">Needs</option>
            <option value="wants">Wants</option>
            <option value="future">Future</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-[#A39B8F] mb-1">Monthly Cap</label>
          <input
            type="text"
            inputMode="decimal"
            required
            placeholder="50,000"
            value={cap}
            onChange={(e) => setCap(e.target.value)}
            className="w-32 bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-xs font-mono-num"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2.5 rounded-xl bg-[#5E9E7A] hover:bg-[#6FB08B] text-[#141311] font-semibold text-xs"
        >
          {saving ? 'Adding...' : 'Add Pack'}
        </button>
      </form>
    </div>
  );
}
