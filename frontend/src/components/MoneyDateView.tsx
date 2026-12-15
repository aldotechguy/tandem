import { useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { api, type CloseoutData } from '../lib/api';

const MONEY_DATE_STEPS = [
  { id: 'reconcile_pool', label: 'Reconcile Shared Pool & Account Balances' },
  { id: 'review_bills', label: 'Verify All Recurring Bills Paid for the Month' },
  { id: 'review_caps', label: 'Review Category Caps & Daily Burn-Rate Pacing' },
  { id: 'allocate_surplus', label: 'Sweep Surplus to Sinking Funds, Debt, or Ventures' },
  { id: 'send_kudos', label: 'Celebrate Wins & Send Partner Kudos' },
];

interface Props {
  monthKey: string;
  closeout: CloseoutData;
  onRefresh: () => void;
}

export function MoneyDateView({ monthKey, closeout, onRefresh }: Props) {
  const [steps, setSteps] = useState<string[]>(closeout.completed_steps);
  const [note, setNote] = useState(closeout.surplus_allocation_note);
  const [saved, setSaved] = useState(false);

  function toggleStep(id: string) {
    setSteps((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await api.saveCloseout({
      month_key: monthKey,
      completed_steps: steps,
      surplus_cents: closeout.surplus_cents,
      surplus_allocation_note: note,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    onRefresh();
  }

  return (
    <form
      onSubmit={handleSave}
      className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-6 max-w-2xl space-y-5"
    >
      <div className="flex items-center gap-2.5">
        <CalendarCheck className="h-5 w-5 text-emerald-400" />
        <div>
          <h2 className="text-base font-semibold">Monthly Money Date ({monthKey})</h2>
          <p className="text-xs text-[#94A3B8]">Complete your guided closeout for +100 Co-Op XP</p>
        </div>
      </div>

      <div className="space-y-2.5">
        {MONEY_DATE_STEPS.map((s) => {
          const checked = steps.includes(s.id);
          return (
            <label
              key={s.id}
              className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer text-sm ${
                checked
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-[#F1F5F9]'
                  : 'bg-[#17202E] border-[#1F2A3A] text-[#94A3B8]'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleStep(s.id)}
                className="accent-emerald-500"
              />
              <span>{s.label}</span>
            </label>
          );
        })}
      </div>

      <div>
        <label className="block text-xs text-[#94A3B8] mb-1">Surplus Allocation Note</label>
        <input
          type="text"
          placeholder="e.g. Swept ₦150,000 surplus into Annual Rent Sinking Fund"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3.5 py-2.5 text-xs"
        />
      </div>

      <button
        type="submit"
        className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090D12] font-semibold text-xs"
      >
        {saved ? 'Closeout Saved (+100 XP)!' : 'Save Monthly Closeout'}
      </button>
    </form>
  );
}
