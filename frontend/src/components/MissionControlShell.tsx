import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Receipt,
  PieChart,
  Wallet,
  Target,
  TrendingUp,
  Trophy,
  CalendarCheck,
  Plus,
} from 'lucide-react';
import {
  api,
  type Account,
  type BillItem,
  type CloseoutData,
  type DebtItem,
  type GamificationData,
  type GoalItem,
  type KudosItem,
  type OverviewData,
  type PortfolioSummary,
  type SpaceBundle,
  type TransactionItem,
  type VentureItem,
} from '../lib/api';
import { OverviewView } from './OverviewView';
import { LedgerView } from './LedgerView';
import { BudgetsView } from './BudgetsView';
import { BillsView } from './BillsView';
import { GoalsDebtsView } from './GoalsDebtsView';
import { VenturesView } from './VenturesView';
import { QuestsView } from './QuestsView';
import { MoneyDateView } from './MoneyDateView';
import { AddEntryModal } from './AddEntryModal';

type TabId = 'overview' | 'ledger' | 'budgets' | 'bills' | 'goals' | 'ventures' | 'quests' | 'money-date';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof LayoutDashboard; sprint?: string }> = [
  { id: 'overview', label: 'Mission Control', icon: LayoutDashboard },
  { id: 'ledger', label: 'Ledger & CSV', icon: Receipt },
  { id: 'budgets', label: 'Budgets & Cash Flow', icon: PieChart },
  { id: 'bills', label: 'Pool & Bills', icon: Wallet },
  { id: 'goals', label: 'Goals & Debts', icon: Target },
  { id: 'ventures', label: 'Ventures & ROI', icon: TrendingUp },
  { id: 'quests', label: 'Quests & Mastery', icon: Trophy },
  { id: 'money-date', label: 'Money Date', icon: CalendarCheck },
];

export function MissionControlShell({ bundle }: { bundle: SpaceBundle }) {
  const { space } = bundle;
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [monthKey, setMonthKey] = useState(() => new Date().toISOString().slice(0, 7));
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [bills, setBills] = useState<BillItem[]>([]);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [debts, setDebts] = useState<DebtItem[]>([]);
  const [ventures, setVentures] = useState<VentureItem[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioSummary | null>(null);
  const [gamification, setGamification] = useState<GamificationData | null>(null);
  const [kudos, setKudos] = useState<KudosItem[]>([]);
  const [closeout, setCloseout] = useState<CloseoutData | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  const refreshData = useCallback(async () => {
    const [ov, accts, txs, bRes, gRes, dRes, vRes, gamRes, kRes, cRes] = await Promise.all([
      api.getOverview(monthKey),
      api.getAccounts(),
      api.getTransactions(monthKey),
      api.getBills(),
      api.getGoals(),
      api.getDebts(),
      api.getVentures(),
      api.getGamification(monthKey),
      api.getKudos(),
      api.getCloseout(monthKey),
    ]);
    setOverview(ov);
    setAccounts(accts.accounts);
    setTransactions(txs.transactions);
    setBills(bRes.bills);
    setGoals(gRes.goals);
    setDebts(dRes.debts);
    setVentures(vRes.ventures);
    setPortfolio(vRes.portfolio);
    setGamification(gamRes);
    setKudos(kRes.kudos);
    setCloseout(cRes.closeout);
  }, [monthKey]);

  useEffect(() => {
    refreshData().catch(() => undefined);
  }, [refreshData]);

  return (
    <div className="min-h-screen bg-[#090D12] text-[#F1F5F9] flex">
      <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-[#1F2A3A] bg-[#111722] p-5">
        <div className="mb-8">
          <div className="text-xs uppercase tracking-widest text-emerald-400 font-semibold">
            TanDem
          </div>
          <div className="text-lg font-bold tracking-tight mt-0.5">{space.name}</div>
          <div className="text-xs text-[#94A3B8] mt-0.5">
            {space.currency} · {space.member_count}/2 Partners · Code{' '}
            <span className="font-mono-num text-emerald-400">{space.invite_code}</span>
          </div>
        </div>

        <nav className="space-y-1 flex-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const disabled = Boolean(item.sprint);
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm transition ${
                  active
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium'
                    : disabled
                      ? 'text-[#64748B] cursor-not-allowed'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#17202E]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.sprint && (
                  <span className="text-[10px] font-mono-num text-[#64748B]">{item.sprint}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-[#1F2A3A] text-xs text-[#94A3B8]">
          Rank {gamification?.rank ?? 1} · {gamification?.title ?? 'First Alignment'} ·{' '}
          <span className="font-mono-num text-emerald-400">
            {gamification?.xp_total ?? space.xp_total} XP
          </span>
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-[#1F2A3A] bg-[#111722]/60 px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <input
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-1.5 text-xs font-mono-num"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090D12] text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Entry
          </button>
        </header>

        <div className="p-6 max-w-6xl w-full mx-auto">
          {!overview ? (
            <div className="py-16 text-center text-xs text-[#94A3B8]">
              Loading Mission Control telemetry...
            </div>
          ) : activeTab === 'overview' ? (
            <OverviewView currency={space.currency} overview={overview} />
          ) : activeTab === 'ledger' ? (
            <LedgerView
              currency={space.currency}
              monthKey={monthKey}
              transactions={transactions}
            />
          ) : activeTab === 'budgets' ? (
            <BudgetsView
              currency={space.currency}
              budgets={overview.budgets}
              onBudgetCreated={refreshData}
            />
          ) : activeTab === 'bills' ? (
            <BillsView
              currency={space.currency}
              monthKey={monthKey}
              bills={bills}
              accounts={accounts}
              onRefresh={refreshData}
            />
          ) : activeTab === 'goals' ? (
            <GoalsDebtsView
              currency={space.currency}
              monthKey={monthKey}
              goals={goals}
              debts={debts}
              accounts={accounts}
              onRefresh={refreshData}
            />
          ) : activeTab === 'ventures' && portfolio ? (
            <VenturesView
              monthKey={monthKey}
              ventures={ventures}
              portfolio={portfolio}
              accounts={accounts}
              onRefresh={refreshData}
            />
          ) : activeTab === 'quests' && gamification ? (
            <QuestsView
              monthKey={monthKey}
              gamification={gamification}
              kudos={kudos}
              onRefresh={refreshData}
            />
          ) : activeTab === 'money-date' && closeout ? (
            <MoneyDateView monthKey={monthKey} closeout={closeout} onRefresh={refreshData} />
          ) : null}
        </div>
      </main>

      {showAddModal && overview && (
        <AddEntryModal
          currency={space.currency}
          monthKey={monthKey}
          accounts={accounts}
          budgets={overview.budgets}
          onClose={() => setShowAddModal(false)}
          onSaved={refreshData}
        />
      )}
    </div>
  );
}
