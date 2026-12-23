import { useCallback, useEffect, useState } from 'react';
import {
  Tent,
  ScrollText,
  Backpack,
  Receipt,
  Gem,
  Compass,
  Trophy,
  Flame,
  Plus,
  MoreHorizontal,
  Wifi,
  WifiOff,
  RefreshCw,
  UserCog,
  Settings2,
  Archive,
  Bell,
  LogOut,
  Sun,
  Moon,
  X,
} from 'lucide-react';
import {
  api,
  syncOfflineOutbox,
  type Account,
  type AuditLogItem,
  type BillItem,
  type CloseoutData,
  type DebtItem,
  type GamificationData,
  type GoalItem,
  type KudosItem,
  type NotificationItem,
  type OverviewData,
  type PortfolioSummary,
  type SpaceBundle,
  type TransactionItem,
  type TrendsData,
  type UserProfile,
  type UserSpaceItem,
  type VentureItem,
} from '../lib/api';
import { ACCESS_LOGOUT_PATH, clearLocalSessionData, getOutbox } from '../lib/offline';
import { OverviewView } from './OverviewView';
import { LedgerView } from './LedgerView';
import { BudgetsView } from './BudgetsView';
import { BillsView } from './BillsView';
import { GoalsDebtsView } from './GoalsDebtsView';
import { VenturesView } from './VenturesView';
import { QuestsView } from './QuestsView';
import { MoneyDateView } from './MoneyDateView';
import { AddEntryModal } from './AddEntryModal';
import { ProfileModal } from './ProfileModal';
import { FundPartnerModal } from './FundPartnerModal';
import { SpaceLifecycleModal } from './SpaceLifecycleModal';
import { LogoutConfirmModal } from './LogoutConfirmModal';
import { NotificationDrawer } from './NotificationDrawer';
import { InstallPromptBanner } from './InstallPromptBanner';
import { getLocalMonthKey } from '../lib/datetime';
import { getSavedColorMode, toggleColorMode, type ColorMode } from '../lib/appearance';

type TabId = 'overview' | 'ledger' | 'budgets' | 'bills' | 'goals' | 'ventures' | 'quests' | 'money-date';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof Tent }> = [
  { id: 'overview', label: 'Basecamp', icon: Tent },
  { id: 'ledger', label: 'Campfire Log', icon: ScrollText },
  { id: 'budgets', label: 'Supply Packs', icon: Backpack },
  { id: 'bills', label: 'Camp Upkeep', icon: Receipt },
  { id: 'goals', label: 'Chests & Bosses', icon: Gem },
  { id: 'ventures', label: 'Expeditions', icon: Compass },
  { id: 'quests', label: 'Quests & High-Fives', icon: Trophy },
  { id: 'money-date', label: 'Campfire Date', icon: Flame },
];

export function MissionControlShell({
  user,
  bundle,
  spaces,
  onUserUpdated,
  onSwitchSpace,
  onOpenNewSpace,
  onSpaceUpdated,
  onSpaceLeftOrDeleted,
}: {
  user: UserProfile;
  bundle: SpaceBundle;
  spaces: UserSpaceItem[];
  onUserUpdated: (u: UserProfile) => void;
  onSwitchSpace: (spaceId: string) => Promise<void>;
  onOpenNewSpace: () => void;
  onSpaceUpdated: (bundle: SpaceBundle) => void;
  onSpaceLeftOrDeleted: (nextActiveSpaceId: string | null) => void;
}) {
  const { space, members } = bundle;
  const currentMember = members.find((m) => m.user_id === user.id);
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [monthKey, setMonthKey] = useState(() => getLocalMonthKey());
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [trends, setTrends] = useState<TrendsData | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [bills, setBills] = useState<BillItem[]>([]);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [debts, setDebts] = useState<DebtItem[]>([]);
  const [ventures, setVentures] = useState<VentureItem[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioSummary | null>(null);
  const [gamification, setGamification] = useState<GamificationData | null>(null);
  const [kudos, setKudos] = useState<KudosItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [closeout, setCloseout] = useState<CloseoutData | null>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [addModalDate, setAddModalDate] = useState<string | undefined>(undefined);
  const [focusedTxId, setFocusedTxId] = useState<string | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showSpaceModal, setShowSpaceModal] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [colorMode, setColorMode] = useState<ColorMode>(() => getSavedColorMode());
  const [fundTarget, setFundTarget] = useState<{ userId: string; name: string } | null>(null);
  const [showMoreDrawer, setShowMoreDrawer] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [queuedCount, setQueuedCount] = useState(() => getOutbox().length);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }, []);

  const refreshData = useCallback(
    async (toastMsg?: string) => {
      setQueuedCount(getOutbox().length);
      if (toastMsg) showToast(toastMsg);
      const [ov, tr, accts, txs, aLogs, bRes, gRes, dRes, vRes, gamRes, kRes, cRes, nRes] =
        await Promise.all([
          api.getOverview(monthKey),
          api.getOverviewTrends(monthKey).catch(() => null),
          api.getAccounts(),
          api.getTransactions(monthKey),
          api.getAuditLogs(),
          api.getBills(),
          api.getGoals(),
          api.getDebts(),
          api.getVentures(),
          api.getGamification(monthKey),
          api.getKudos(),
          api.getCloseout(monthKey),
          api.getNotifications().catch(() => ({ notifications: [], unread_count: 0 })),
        ]);
      setOverview(ov);
      setTrends(tr);
      setAccounts(accts.accounts);
      setTransactions(txs.transactions);
      setAuditLogs(aLogs.audit_logs);
      setBills(bRes.bills);
      setGoals(gRes.goals);
      setDebts(dRes.debts);
      setVentures(vRes.ventures);
      setPortfolio(vRes.portfolio);
      setGamification(gamRes);
      setKudos(kRes.kudos);
      setCloseout(cRes.closeout);
      setNotifications(nRes.notifications);
      setUnreadNotifications(nRes.unread_count);
    },
    [monthKey, space.id, showToast],
  );

  const handleSyncNow = useCallback(async (manual = false) => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await syncOfflineOutbox();
      setQueuedCount(res.remaining);
      if (res.synced > 0) {
        showToast(`Synced ${res.synced} offline ${res.synced === 1 ? 'entry' : 'entries'}!`);
        await refreshData();
      } else if (manual) {
        await refreshData('Data refreshed!');
      }
    } finally {
      setSyncing(false);
    }
  }, [syncing, refreshData, showToast]);

  const handleLogoutClick = useCallback(() => {
    const pending = getOutbox().length;
    setQueuedCount(pending);
    if (pending > 0) {
      setShowLogoutModal(true);
      return;
    }
    clearLocalSessionData();
    if (typeof window !== 'undefined') {
      window.location.assign(ACCESS_LOGOUT_PATH);
    }
  }, []);

  const applyDeepLinkUrl = useCallback(
    async (rawUrl: string) => {
      if (!rawUrl || typeof window === 'undefined') return;
      let parsed: URL;
      try {
        parsed = new URL(rawUrl, window.location.origin);
      } catch {
        return;
      }
      const targetSpace = parsed.searchParams.get('space');
      const targetMonth = parsed.searchParams.get('month');
      const targetTab = parsed.searchParams.get('tab') as TabId | null;
      const targetTx = parsed.searchParams.get('tx');
      const action = parsed.searchParams.get('action');

      if (targetSpace && targetSpace !== space.id) {
        await onSwitchSpace(targetSpace).catch(() => undefined);
      }
      if (targetMonth && /^\d{4}-\d{2}$/.test(targetMonth)) {
        setMonthKey(targetMonth);
      }
      if (targetTab && NAV_ITEMS.some((i) => i.id === targetTab)) {
        setActiveTab(targetTab);
      }
      if (action === 'quick-log') {
        setShowAddModal(true);
      }
      if (targetTx) {
        setActiveTab('ledger');
        setFocusedTxId(targetTx);
      }
    },
    [space.id, onSwitchSpace],
  );

  const handleOpenNotification = useCallback(
    async (n: NotificationItem) => {
      setShowNotifications(false);
      if (n.target_url) {
        await applyDeepLinkUrl(n.target_url);
        if (n.entity_type === 'transaction' && n.entity_id) {
          const exists =
            transactions.some((tx) => tx.id === n.entity_id) ||
            (n.month_key && n.month_key !== monthKey);
          if (!exists) {
            showToast('Item no longer exists');
          }
        }
        return;
      }

      // Smart fallback for older notifications created before deep-link metadata
      if (n.space_id && n.space_id !== space.id) {
        await onSwitchSpace(n.space_id).catch(() => undefined);
      }
      if (n.type === 'daily_reminder') {
        setShowAddModal(true);
      } else if (n.type === 'money_date') {
        setActiveTab('money-date');
      } else if (n.type === 'bill_due') {
        setActiveTab('bills');
      } else if (n.type === 'partner_activity') {
        if (n.title.toLowerCase().includes('high-five')) {
          setActiveTab('quests');
        } else {
          setActiveTab('ledger');
          const match = transactions.find(
            (tx) =>
              n.body.toLowerCase().includes(tx.title.toLowerCase()) ||
              n.title.toLowerCase().includes(tx.title.toLowerCase()),
          );
          if (match) {
            setFocusedTxId(match.id);
          } else {
            showToast('Opened Campfire Log');
          }
        }
      }
    },
    [applyDeepLinkUrl, transactions, monthKey, space.id, onSwitchSpace, showToast],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.search) {
      applyDeepLinkUrl(window.location.href).catch(() => undefined);
      window.history.replaceState({}, '', window.location.pathname);
    }
    if ('serviceWorker' in navigator) {
      const onSwMessage = (event: MessageEvent) => {
        if (event.data?.type === 'NOTIFICATION_CLICK' && event.data?.url) {
          applyDeepLinkUrl(String(event.data.url)).catch(() => undefined);
        }
      };
      navigator.serviceWorker.addEventListener('message', onSwMessage);
      return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
    }
    return undefined;
  }, [applyDeepLinkUrl]);

  useEffect(() => {
    refreshData().catch(() => undefined);
    handleSyncNow().catch(() => undefined);
  }, [refreshData, handleSyncNow]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      handleSyncNow().catch(() => undefined);
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleSyncNow]);

  return (
    <div className="min-h-screen bg-[#141311] text-[#F4EFE6] flex pb-20 md:pb-0">
      <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-[#2E2A24] bg-[#1C1A17] p-5">
        <div className="mb-6">
          <div className="text-xs uppercase tracking-widest text-[#D49A56] font-semibold">
            TanDem · Adventure
          </div>
          <div className="mt-1.5 space-y-1.5">
            <select
              aria-label="Switch Basecamp"
              value={space.id}
              onChange={(e) => {
                if (e.target.value === '__new__') {
                  onOpenNewSpace();
                } else if (e.target.value !== space.id) {
                  onSwitchSpace(e.target.value);
                }
              }}
              className="w-full px-2.5 py-2 rounded-xl bg-[#141311] border border-[#2E2A24] text-sm font-bold tracking-tight text-[#F4EFE6] focus:outline-none focus:border-[#72B58F]"
            >
              {(spaces.length > 0
                ? spaces
                : [{ id: space.id, name: space.name, status: space.status ?? 'active' }]
              ).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.status === 'closed' ? ' (Closed)' : ''}
                </option>
              ))}
              <option value="__new__">+ New / Join Basecamp</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5 mt-2">
            {members.map((m) => (
              <span
                key={m.user_id}
                title={m.display_name}
                className="h-7 w-7 rounded-full bg-[#5E9E7A]/15 border border-[#5E9E7A]/30 text-[#72B58F] text-xs font-bold flex items-center justify-center"
              >
                {m.display_name.slice(0, 1).toUpperCase()}
              </span>
            ))}
          </div>
        </div>

        <nav className="space-y-1 flex-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm transition ${
                  active
                    ? 'bg-[#5E9E7A]/12 text-[#72B58F] border border-[#5E9E7A]/25 font-medium'
                    : 'text-[#A39B8F] hover:text-[#F4EFE6] hover:bg-[#24211D]'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-[#2E2A24] space-y-2.5 text-xs text-[#A39B8F]">
          <div>
            Rank {gamification?.rank ?? 1} · {gamification?.title ?? 'First Alignment'} ·{' '}
            <span className="font-mono-num text-[#D49A56]">
              {gamification?.xp_total ?? space.xp_total} XP
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="w-full py-2 px-3 rounded-xl bg-[#24211D] border border-[#2E2A24] text-[#F4EFE6] text-xs font-medium flex items-center gap-2"
          >
            <UserCog className="h-3.5 w-3.5 text-[#D49A56]" />
            Edit Profile &amp; Look
          </button>
          <button
            type="button"
            onClick={() => setShowSpaceModal(true)}
            className="w-full py-2 px-3 rounded-xl bg-[#24211D] border border-[#2E2A24] text-[#F4EFE6] text-xs font-medium flex items-center gap-2"
          >
            <Settings2 className="h-3.5 w-3.5 text-[#72B58F]" />
            Manage Basecamp
          </button>
          <button
            type="button"
            onClick={handleLogoutClick}
            className="w-full py-2 px-3 rounded-xl bg-[#24211D] border border-[#2E2A24] hover:border-[#C95D5D]/50 text-[#D97575] text-xs font-medium flex items-center gap-2"
          >
            <LogOut className="h-3.5 w-3.5" />
            Log Out
          </button>
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-[#2E2A24] bg-[#1C1A17]/80 backdrop-blur-sm px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-2.5">
            <span className="md:hidden text-sm font-bold text-[#72B58F]">TanDem</span>
            <input
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="bg-[#141311] border border-[#2E2A24] rounded-xl px-2.5 py-1.5 text-xs font-mono-num"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSyncNow(true)}
              className={`px-2.5 py-1.5 rounded-full text-[11px] font-medium flex items-center gap-1.5 border ${
                !isOnline
                  ? 'bg-[#D49A56]/10 border-[#D49A56]/30 text-[#E0AD6E]'
                  : queuedCount > 0
                    ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                    : 'bg-[#141311] border-[#2E2A24] text-[#A39B8F]'
              }`}
            >
              {syncing ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : isOnline ? (
                <Wifi className="h-3 w-3 text-[#72B58F]" />
              ) : (
                <WifiOff className="h-3 w-3 text-[#D49A56]" />
              )}
              <span>
                {!isOnline
                  ? `Offline${queuedCount > 0 ? ` · ${queuedCount} queued` : ''}`
                  : queuedCount > 0
                    ? `Sync ${queuedCount}`
                    : 'Online'}
              </span>
            </button>

            <button
              type="button"
              aria-label={colorMode === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              onClick={() => setColorMode((prev) => toggleColorMode(prev))}
              className="p-2 rounded-xl bg-[#141311] border border-[#2E2A24] text-[#A39B8F] hover:text-[#F4EFE6] transition"
            >
              {colorMode === 'light' ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              aria-label="Notifications"
              onClick={() => setShowNotifications(true)}
              className="relative p-2 rounded-xl bg-[#141311] border border-[#2E2A24] text-[#A39B8F] hover:text-[#F4EFE6]"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-[#D49A56] text-[#141311] text-[10px] font-bold flex items-center justify-center">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={space.status === 'closed'}
              onClick={() => setShowAddModal(true)}
              className="hidden md:flex px-4 py-2 rounded-xl bg-[#5E9E7A] hover:bg-[#6FB08B] disabled:opacity-40 text-[#141311] text-xs font-semibold items-center gap-1.5 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              Quick Log
            </button>
          </div>
        </header>

        <div className="p-4 sm:p-6 max-w-6xl w-full mx-auto">
          <InstallPromptBanner />
          {space.status === 'closed' && (
            <div className="mb-4 p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/30 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-sky-200">
                <Archive className="h-4 w-4 shrink-0" />
                <span>
                  This Basecamp is closed (read-only). You can export CSV, switch Basecamps, or
                  permanently delete it.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="/api/transactions/export.csv"
                  className="px-3 py-1.5 rounded-lg bg-[#1C1A17] border border-[#2E2A24] text-[#F4EFE6] font-medium"
                >
                  Export CSV
                </a>
                <button
                  type="button"
                  onClick={() => setShowSpaceModal(true)}
                  className="px-3 py-1.5 rounded-lg bg-sky-500 text-[#141311] font-semibold"
                >
                  Manage
                </button>
              </div>
            </div>
          )}
          {!overview ? (
            <div className="py-16 text-center text-xs text-[#A39B8F]">
              Lighting the campfire...
            </div>
          ) : activeTab === 'overview' ? (
            <OverviewView
              currency={space.currency}
              overview={overview}
              gamification={gamification}
              trends={trends}
              inviteCode={space.invite_code}
              monthKey={monthKey}
              transactions={transactions}
              bills={bills}
              goals={goals}
              debts={debts}
              ventures={ventures}
              onFundPartner={(userId, name) => setFundTarget({ userId, name })}
              onLogForDate={(dateStr) => {
                setAddModalDate(dateStr);
                setShowAddModal(true);
              }}
            />
          ) : activeTab === 'ledger' ? (
            <LedgerView
              currency={space.currency}
              monthKey={monthKey}
              transactions={transactions}
              auditLogs={auditLogs}
              accounts={accounts}
              budgets={overview.budgets}
              members={members}
              currentUserId={user.id}
              focusedTxId={focusedTxId}
              onClearFocusedTx={() => setFocusedTxId(null)}
              onRefresh={refreshData}
            />
          ) : activeTab === 'budgets' ? (
            <BudgetsView
              currency={space.currency}
              budgets={overview.budgets}
              currentUserId={user.id}
              onBudgetCreated={(msg) => refreshData(msg ?? 'Supply Pack updated!')}
            />
          ) : activeTab === 'bills' ? (
            <BillsView
              currency={space.currency}
              monthKey={monthKey}
              bills={bills}
              accounts={accounts}
              currentUserId={user.id}
              onRefresh={(msg) => refreshData(msg ?? '+25 XP · Camp Upkeep paid!')}
            />
          ) : activeTab === 'goals' ? (
            <GoalsDebtsView
              currency={space.currency}
              monthKey={monthKey}
              goals={goals}
              debts={debts}
              accounts={accounts}
              currentUserId={user.id}
              onRefresh={refreshData}
            />
          ) : activeTab === 'ventures' && portfolio ? (
            <VenturesView
              monthKey={monthKey}
              ventures={ventures}
              portfolio={portfolio}
              accounts={accounts}
              currentUserId={user.id}
              onRefresh={() => refreshData('+40 XP · Expedition updated!')}
            />
          ) : activeTab === 'quests' && gamification ? (
            <QuestsView
              monthKey={monthKey}
              gamification={gamification}
              kudos={kudos}
              onRefresh={refreshData}
            />
          ) : activeTab === 'money-date' && closeout ? (
            <MoneyDateView
              monthKey={monthKey}
              closeout={closeout}
              onRefresh={() => refreshData('+100 XP · Campfire Date saved!')}
            />
          ) : null}
        </div>
      </main>

      {/* Mobile Sticky Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#1C1A17]/95 backdrop-blur-md border-t border-[#2E2A24] px-2 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))] grid grid-cols-5 items-center"
      >
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`flex flex-col items-center py-1 text-[10px] ${
            activeTab === 'overview' ? 'text-[#72B58F] font-semibold' : 'text-[#A39B8F]'
          }`}
        >
          <Tent className="h-5 w-5 mb-0.5" />
          Basecamp
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className={`flex flex-col items-center py-1 text-[10px] ${
            activeTab === 'ledger' ? 'text-[#72B58F] font-semibold' : 'text-[#A39B8F]'
          }`}
        >
          <ScrollText className="h-5 w-5 mb-0.5" />
          Log
        </button>

        <div className="flex justify-center">
          <button
            type="button"
            aria-label="Quick Log"
            disabled={space.status === 'closed'}
            onClick={() => setShowAddModal(true)}
            className="-mt-5 h-12 w-12 rounded-full bg-[#5E9E7A] disabled:opacity-40 text-[#141311] shadow-md flex items-center justify-center"
          >
            <Plus className="h-6 w-6" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('budgets')}
          className={`flex flex-col items-center py-1 text-[10px] ${
            activeTab === 'budgets' ? 'text-[#72B58F] font-semibold' : 'text-[#A39B8F]'
          }`}
        >
          <Backpack className="h-5 w-5 mb-0.5" />
          Packs
        </button>
        <button
          type="button"
          onClick={() => setShowMoreDrawer(true)}
          className="flex flex-col items-center py-1 text-[10px] text-[#A39B8F]"
        >
          <MoreHorizontal className="h-5 w-5 mb-0.5" />
          More
        </button>
      </nav>

      {/* Mobile "More" Sheet */}
      {showMoreDrawer && (
        <div className="md:hidden fixed inset-0 z-50 bg-black/70 flex items-end">
          <div className="w-full bg-[#1C1A17] border-t border-[#2E2A24] rounded-t-3xl p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-bold">More Campgrounds</span>
              <button
                type="button"
                onClick={() => setShowMoreDrawer(false)}
                className="p-1.5 text-[#A39B8F]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {NAV_ITEMS.slice(3).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setShowMoreDrawer(false);
                    }}
                    className="p-3.5 rounded-xl bg-[#24211D] border border-[#38332C] flex items-center gap-2.5 text-xs font-medium text-left"
                  >
                    <Icon className="h-4 w-4 text-[#72B58F] shrink-0" />
                    {item.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setShowMoreDrawer(false);
                  setShowProfileModal(true);
                }}
                className="p-3.5 rounded-xl bg-[#24211D] border border-[#38332C] flex items-center gap-2.5 text-xs font-medium text-left"
              >
                <UserCog className="h-4 w-4 text-[#D49A56] shrink-0" />
                Profile &amp; Look
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMoreDrawer(false);
                  setShowSpaceModal(true);
                }}
                className="p-3.5 rounded-xl bg-[#24211D] border border-[#38332C] flex items-center gap-2.5 text-xs font-medium text-left"
              >
                <Settings2 className="h-4 w-4 text-[#72B58F] shrink-0" />
                Manage Basecamp
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMoreDrawer(false);
                  handleLogoutClick();
                }}
                className="p-3.5 rounded-xl bg-[#24211D] border border-[#C95D5D]/30 flex items-center gap-2.5 text-xs font-medium text-left text-[#D97575] col-span-2"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                Log Out
              </button>
            </div>
            <div className="pt-2 border-t border-[#2E2A24]">
              <label className="block text-[11px] text-[#A39B8F] mb-1">Switch Basecamp</label>
              <select
                value={space.id}
                onChange={(e) => {
                  setShowMoreDrawer(false);
                  if (e.target.value === '__new__') {
                    onOpenNewSpace();
                  } else if (e.target.value !== space.id) {
                    onSwitchSpace(e.target.value);
                  }
                }}
                className="w-full px-3 py-2.5 rounded-xl bg-[#141311] border border-[#2E2A24] text-xs font-semibold text-[#F4EFE6]"
              >
                {(spaces.length > 0
                  ? spaces
                  : [{ id: space.id, name: space.name, status: space.status ?? 'active' }]
                ).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.status === 'closed' ? ' (Closed)' : ''}
                  </option>
                ))}
                <option value="__new__">+ New / Join Basecamp</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Celebratory +XP / Offline Toast */}
      {toast && (
        <div
          role="status"
          className="fixed top-20 right-4 z-50 px-4 py-2.5 rounded-xl bg-[#24211D] border border-[#D49A56]/40 text-[#E0AD6E] text-xs font-semibold shadow-xl"
        >
          {toast}
        </div>
      )}

      {showAddModal && overview && (
        <AddEntryModal
          currency={space.currency}
          monthKey={monthKey}
          initialDate={addModalDate}
          currentUserId={user.id}
          accounts={accounts}
          budgets={overview.budgets}
          onClose={() => {
            setShowAddModal(false);
            setAddModalDate(undefined);
          }}
          onSaved={(msg) => refreshData(msg)}
        />
      )}

      {showProfileModal && (
        <ProfileModal
          user={user}
          member={currentMember}
          currency={space.currency}
          onClose={() => setShowProfileModal(false)}
          onSaved={(updated) => {
            onUserUpdated(updated);
            refreshData('Profile & Look updated!');
          }}
        />
      )}

      {fundTarget && (
        <FundPartnerModal
          currency={space.currency}
          monthKey={monthKey}
          targetUserId={fundTarget.userId}
          targetName={fundTarget.name}
          currentUserId={user.id}
          myWalletBalanceCents={
            accounts.find((a) => a.owner_uid === user.id)?.balance_cents ?? 0
          }
          onClose={() => setFundTarget(null)}
          onSaved={(msg) => refreshData(msg)}
        />
      )}

      {showSpaceModal && (
        <SpaceLifecycleModal
          space={space}
          poolRole={currentMember?.pool_role ?? 'contributor'}
          onClose={() => setShowSpaceModal(false)}
          onSpaceUpdated={onSpaceUpdated}
          onSpaceLeftOrDeleted={onSpaceLeftOrDeleted}
        />
      )}

      {showLogoutModal && (
        <LogoutConfirmModal
          pendingCount={queuedCount}
          onClose={() => setShowLogoutModal(false)}
        />
      )}

      {showNotifications && (
        <NotificationDrawer
          notifications={notifications}
          unreadCount={unreadNotifications}
          onClose={() => setShowNotifications(false)}
          onSelectNotification={handleOpenNotification}
          onRefresh={async () => {
            await refreshData();
          }}
        />
      )}
    </div>
  );
}
