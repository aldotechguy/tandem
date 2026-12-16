import { useEffect, useState } from 'react';
import { Gem, Swords, Trash2 } from 'lucide-react';
import { api, type Account, type DebtItem, type DebtSimulation, type GoalItem } from '../lib/api';
import { formatCurrency, parseMajorToCents, type CurrencyCode } from '../lib/currency';

interface Props {
  currency: CurrencyCode;
  monthKey: string;
  goals: GoalItem[];
  debts: DebtItem[];
  accounts: Account[];
  currentUserId?: string;
  onRefresh: (toast?: string) => void;
}

export function GoalsDebtsView({
  currency,
  monthKey,
  goals,
  debts,
  accounts,
  currentUserId,
  onRefresh,
}: Props) {
  const [strategy, setStrategy] = useState<'avalanche' | 'snowball'>('avalanche');
  const [extraPay, setExtraPay] = useState('0');
  const [sim, setSim] = useState<DebtSimulation | null>(null);

  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [debtName, setDebtName] = useState('');
  const [debtBal, setDebtBal] = useState('');
  const [debtApr, setDebtApr] = useState('18');
  const [debtMin, setDebtMin] = useState('50000');

  useEffect(() => {
    api
      .simulateDebts(strategy, parseMajorToCents(extraPay))
      .then(setSim)
      .catch(() => undefined);
  }, [strategy, extraPay, debts]);

  async function handleAddGoal(e: React.FormEvent) {
    e.preventDefault();
    const targetCents = parseMajorToCents(goalTarget);
    if (!goalTitle.trim() || targetCents <= 0) return;
    await api.createGoal({
      title: goalTitle.trim(),
      target_cents: targetCents,
      monthly_target_cents: Math.round(targetCents / 12),
    });
    setGoalTitle('');
    setGoalTarget('');
    onRefresh('Treasure Chest created!');
  }

  async function handleAddDebt(e: React.FormEvent) {
    e.preventDefault();
    const balCents = parseMajorToCents(debtBal);
    if (!debtName.trim() || balCents <= 0) return;
    await api.createDebt({
      name: debtName.trim(),
      lender: '',
      starting_balance_cents: balCents,
      current_balance_cents: balCents,
      apr_percent: Number.parseFloat(debtApr) || 0,
      minimum_payment_cents: parseMajorToCents(debtMin),
      due_day: 25,
      owner_type: 'shared',
    });
    setDebtName('');
    setDebtBal('');
    onRefresh('Debt Boss added to arena!');
  }

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Gem className="h-5 w-5 text-[#72B58F]" />
          <h2 className="text-base font-semibold">Treasure Chests &amp; Sinking Funds</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((g) => {
            const pct = g.target_cents > 0 ? Math.min(100, (g.current_cents / g.target_cents) * 100) : 0;
            return (
              <div key={g.id} className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5 space-y-3">
                <div className="flex justify-between items-center">
                  <div>
                    <div className="font-semibold text-sm">{g.title}</div>
                    <div className="text-[11px] text-[#72B58F] font-mono-num">
                      {Math.round(pct)}% filled
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.contributeGoal(g.id, {
                          amount_cents:
                            g.monthly_target_cents || Math.max(100, Math.round(g.target_cents / 12)),
                          account_id: accounts[0]?.id ?? null,
                          month_key: monthKey,
                        });
                        onRefresh('+50 XP · Treasure Chest funded!');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#5E9E7A]/15 text-[#72B58F] border border-[#5E9E7A]/30 text-xs font-semibold"
                    >
                      + Fill Chest
                    </button>
                    {(!g.created_by_uid || !currentUserId || g.created_by_uid === currentUserId) && (
                      <button
                        type="button"
                        aria-label={`Delete ${g.title}`}
                        onClick={async () => {
                          await api.deleteGoal(g.id);
                          onRefresh('Treasure Chest removed & Unassigned synced!');
                        }}
                        className="p-1.5 text-[#A39B8F] hover:text-[#D97575]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="h-2.5 rounded-full bg-[#141311] overflow-hidden">
                  <div
                    className="h-full bg-[#5E9E7A]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs font-mono-num text-[#A39B8F]">
                  <span>{formatCurrency(g.current_cents, currency)}</span>
                  <span>Target {formatCurrency(g.target_cents, currency)}</span>
                </div>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={handleAddGoal}
          className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-end"
        >
          <div className="flex-1 w-full">
            <label className="block text-xs text-[#A39B8F] mb-1">New Treasure Chest</label>
            <input
              type="text"
              placeholder="e.g. Annual Rent Reserve"
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">Target</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="2,500,000"
              value={goalTarget}
              onChange={(e) => setGoalTarget(e.target.value)}
              className="w-36 bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-xs font-mono-num"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-[#5E9E7A] text-[#141311] font-semibold text-xs"
          >
            Add Chest
          </button>
        </form>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Swords className="h-5 w-5 text-[#D49A56]" />
            <h2 className="text-base font-semibold">Debt Bosses &amp; Battle Plan</h2>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as 'avalanche' | 'snowball')}
              className="bg-[#1C1A17] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs"
            >
              <option value="avalanche">Avalanche (Highest APR)</option>
              <option value="snowball">Snowball (Smallest Boss)</option>
            </select>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Extra monthly debt payment"
              value={extraPay}
              onChange={(e) => setExtraPay(e.target.value)}
              className="w-28 bg-[#1C1A17] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs font-mono-num"
            />
          </div>
        </div>

        {sim && (
          <div className="bg-[#24211D] border border-[#38332C] rounded-2xl p-4 flex flex-wrap gap-6 text-xs">
            <div>
              <span className="text-[#A39B8F]">Victory Timeline: </span>
              <span className="font-mono-num font-bold text-[#72B58F]">
                {sim.months_to_debt_free} months
              </span>
            </div>
            <div>
              <span className="text-[#A39B8F]">Projected Interest: </span>
              <span className="font-mono-num font-bold">
                {formatCurrency(sim.total_interest_cents, currency)}
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {debts.map((d) => {
            const hpPct =
              d.starting_balance_cents > 0
                ? Math.min(100, Math.round((d.current_balance_cents / d.starting_balance_cents) * 100))
                : 0;
            return (
              <div key={d.id} className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5 space-y-3">
                <div className="flex justify-between items-center">
                  <div>
                    <div className="font-semibold text-sm">{d.name}</div>
                    <div className="text-xs text-[#A39B8F] font-mono-num">
                      {d.apr_percent}% APR · {hpPct}% Boss HP left
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.payDebt(d.id, {
                          amount_cents: d.minimum_payment_cents || 1_000_000,
                          account_id: accounts[0]?.id ?? null,
                          month_key: monthKey,
                        });
                        onRefresh('+50 XP · Boss hit landed!');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#D49A56]/15 text-[#D49A56] border border-[#D49A56]/30 text-xs font-semibold"
                    >
                      Strike Boss
                    </button>
                    {(!d.created_by_uid || !currentUserId || d.created_by_uid === currentUserId) && (
                      <button
                        type="button"
                        aria-label={`Delete ${d.name}`}
                        onClick={async () => {
                          await api.deleteDebt(d.id);
                          onRefresh('Debt Boss removed & Safe-to-Spend synced!');
                        }}
                        className="p-1.5 text-[#A39B8F] hover:text-[#D97575]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="h-2.5 rounded-full bg-[#141311] overflow-hidden">
                  <div className="h-full bg-[#D49A56]" style={{ width: `${hpPct}%` }} />
                </div>
                <div className="text-base font-bold font-mono-num">
                  {formatCurrency(d.current_balance_cents, currency)} remaining
                </div>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={handleAddDebt}
          className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-end"
        >
          <div className="flex-1 w-full">
            <label className="block text-xs text-[#A39B8F] mb-1">Boss Name</label>
            <input
              type="text"
              placeholder="e.g. Car Loan"
              value={debtName}
              onChange={(e) => setDebtName(e.target.value)}
              className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">HP (Balance)</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="1,000,000"
              value={debtBal}
              onChange={(e) => setDebtBal(e.target.value)}
              className="w-32 bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-xs font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">APR %</label>
            <input
              type="text"
              inputMode="decimal"
              value={debtApr}
              onChange={(e) => setDebtApr(e.target.value)}
              className="w-20 bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-xs font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">Min Strike</label>
            <input
              type="text"
              inputMode="decimal"
              value={debtMin}
              onChange={(e) => setDebtMin(e.target.value)}
              className="w-28 bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-xs font-mono-num"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-[#5E9E7A] text-[#141311] font-semibold text-xs"
          >
            Add Boss
          </button>
        </form>
      </section>
    </div>
  );
}
