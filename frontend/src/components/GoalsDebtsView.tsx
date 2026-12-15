import { useEffect, useState } from 'react';
import { api, type Account, type DebtItem, type DebtSimulation, type GoalItem } from '../lib/api';
import { formatCurrency, parseMajorToCents, type CurrencyCode } from '../lib/currency';

interface Props {
  currency: CurrencyCode;
  monthKey: string;
  goals: GoalItem[];
  debts: DebtItem[];
  accounts: Account[];
  onRefresh: () => void;
}

export function GoalsDebtsView({ currency, monthKey, goals, debts, accounts, onRefresh }: Props) {
  const [strategy, setStrategy] = useState<'avalanche' | 'snowball'>('avalanche');
  const [extraPay, setExtraPay] = useState('50000');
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
    onRefresh();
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
    onRefresh();
  }

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h2 className="text-base font-semibold">Savings Goals &amp; Annual Sinking Funds</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((g) => {
            const pct = g.target_cents > 0 ? Math.min(100, (g.current_cents / g.target_cents) * 100) : 0;
            return (
              <div key={g.id} className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5 space-y-3">
                <div className="flex justify-between items-center">
                  <div className="font-semibold text-sm">{g.title}</div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.contributeGoal(g.id, {
                        amount_cents: g.monthly_target_cents || 1_000_000,
                        account_id: accounts[0]?.id ?? null,
                        month_key: monthKey,
                      });
                      onRefresh();
                    }}
                    className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-xs font-medium"
                  >
                    + Fund
                  </button>
                </div>
                <div className="h-2 rounded-full bg-[#090D12] overflow-hidden">
                  <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                </div>
                <div className="flex justify-between text-xs font-mono-num text-[#94A3B8]">
                  <span>{formatCurrency(g.current_cents, currency)}</span>
                  <span>Target {formatCurrency(g.target_cents, currency)}</span>
                </div>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={handleAddGoal}
          className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-end"
        >
          <div className="flex-1 w-full">
            <label className="block text-xs text-[#94A3B8] mb-1">New Goal / Sinking Fund</label>
            <input
              type="text"
              placeholder="e.g. Annual Rent Reserve"
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Target</label>
            <input
              type="text"
              placeholder="2,500,000"
              value={goalTarget}
              onChange={(e) => setGoalTarget(e.target.value)}
              className="w-36 bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs font-mono-num"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-emerald-500 text-[#090D12] font-semibold text-xs"
          >
            Add Goal
          </button>
        </form>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Outstanding Debts &amp; Payoff Strategist</h2>
          <div className="flex items-center gap-2">
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as 'avalanche' | 'snowball')}
              className="bg-[#111722] border border-[#1F2A3A] rounded-xl px-3 py-1.5 text-xs"
            >
              <option value="avalanche">Avalanche (Highest APR)</option>
              <option value="snowball">Snowball (Lowest Balance)</option>
            </select>
            <input
              type="text"
              aria-label="Extra monthly debt payment"
              value={extraPay}
              onChange={(e) => setExtraPay(e.target.value)}
              className="w-28 bg-[#111722] border border-[#1F2A3A] rounded-xl px-3 py-1.5 text-xs font-mono-num"
            />
          </div>
        </div>

        {sim && (
          <div className="bg-[#17202E] border border-[#1F2A3A] rounded-2xl p-4 flex flex-wrap gap-6 text-xs">
            <div>
              <span className="text-[#94A3B8]">Debt-Free Timeline: </span>
              <span className="font-mono-num font-bold text-emerald-400">
                {sim.months_to_debt_free} months
              </span>
            </div>
            <div>
              <span className="text-[#94A3B8]">Projected Interest: </span>
              <span className="font-mono-num font-bold">
                {formatCurrency(sim.total_interest_cents, currency)}
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {debts.map((d) => (
            <div key={d.id} className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5 space-y-2">
              <div className="flex justify-between items-center">
                <div>
                  <div className="font-semibold text-sm">{d.name}</div>
                  <div className="text-xs text-[#94A3B8] font-mono-num">
                    {d.apr_percent}% APR · Min {formatCurrency(d.minimum_payment_cents, currency)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.payDebt(d.id, {
                      amount_cents: d.minimum_payment_cents || 1_000_000,
                      account_id: accounts[0]?.id ?? null,
                      month_key: monthKey,
                    });
                    onRefresh();
                  }}
                  className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-xs font-medium"
                >
                  Log Payment
                </button>
              </div>
              <div className="text-lg font-bold font-mono-num">
                {formatCurrency(d.current_balance_cents, currency)}
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={handleAddDebt}
          className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-end"
        >
          <div className="flex-1 w-full">
            <label className="block text-xs text-[#94A3B8] mb-1">Debt Name</label>
            <input
              type="text"
              placeholder="e.g. Car Loan"
              value={debtName}
              onChange={(e) => setDebtName(e.target.value)}
              className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Balance</label>
            <input
              type="text"
              placeholder="1,000,000"
              value={debtBal}
              onChange={(e) => setDebtBal(e.target.value)}
              className="w-32 bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">APR %</label>
            <input
              type="text"
              value={debtApr}
              onChange={(e) => setDebtApr(e.target.value)}
              className="w-20 bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Min Pay</label>
            <input
              type="text"
              value={debtMin}
              onChange={(e) => setDebtMin(e.target.value)}
              className="w-28 bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs font-mono-num"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-emerald-500 text-[#090D12] font-semibold text-xs"
          >
            Add Debt
          </button>
        </form>
      </section>
    </div>
  );
}
