import { useState } from 'react';
import { BarChart3, CalendarDays, Check, Copy, Flame, LayoutDashboard, Trophy } from 'lucide-react';
import { formatCurrency, type CurrencyCode } from '../lib/currency';
import type {
  BillItem,
  DebtItem,
  GamificationData,
  GoalItem,
  OverviewData,
  TransactionItem,
  TrendsData,
  VentureItem,
} from '../lib/api';
import { BasecampCalendar } from './BasecampCalendar';

interface Props {
  currency: CurrencyCode;
  overview: OverviewData;
  gamification?: GamificationData | null;
  trends?: TrendsData | null;
  inviteCode?: string;
  monthKey?: string;
  transactions?: TransactionItem[];
  bills?: BillItem[];
  goals?: GoalItem[];
  debts?: DebtItem[];
  ventures?: VentureItem[];
  onFundPartner?: (userId: string, displayName: string) => void;
  onLogForDate?: (dateStr: string) => void;
}

export function OverviewView({
  currency,
  overview,
  gamification,
  trends,
  inviteCode,
  monthKey,
  transactions = [],
  bills = [],
  goals = [],
  debts = [],
  ventures = [],
  onFundPartner,
  onLogForDate,
}: Props) {
  const [viewMode, setViewMode] = useState<'summary' | 'calendar'>('summary');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const { burn_rate, bucket_ratio, partner_funding } = overview;
  const paceLabel =
    burn_rate.pace_status === 'over_pace'
      ? 'Trail Running Hot'
      : burn_rate.pace_status === 'caution'
        ? 'Watch the Trail'
        : 'Steady Camp Pace';
  const paceColor =
    burn_rate.pace_status === 'over_pace'
      ? 'text-[#D97575]'
      : burn_rate.pace_status === 'caution'
        ? 'text-[#D49A56]'
        : 'text-[#72B58F]';

  return (
    <div className="space-y-5">
      <div className="inline-flex p-1 bg-[#1C1A17] border border-[#2E2A24] rounded-xl text-xs">
        <button
          type="button"
          onClick={() => setViewMode('summary')}
          className={`px-3.5 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition ${
            viewMode === 'summary'
              ? 'bg-[#24211D] text-[#72B58F] border border-[#38332C]'
              : 'text-[#A39B8F] hover:text-[#F4EFE6]'
          }`}
        >
          <LayoutDashboard className="h-3.5 w-3.5" />
          Summary
        </button>
        <button
          type="button"
          onClick={() => setViewMode('calendar')}
          className={`px-3.5 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition ${
            viewMode === 'calendar'
              ? 'bg-[#24211D] text-[#D49A56] border border-[#38332C]'
              : 'text-[#A39B8F] hover:text-[#F4EFE6]'
          }`}
        >
          <CalendarDays className="h-3.5 w-3.5" />
          Calendar
        </button>
      </div>

      {viewMode === 'calendar' ? (
        <BasecampCalendar
          currency={currency}
          monthKey={monthKey || overview.month_key}
          transactions={transactions}
          bills={bills}
          goals={goals}
          debts={debts}
          ventures={ventures}
          onLogForDate={onLogForDate}
        />
      ) : (
        <>
      {gamification && (
        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#D49A56]">
              <Trophy className="h-4 w-4" />
              <span>
                Rank {gamification.rank} · {gamification.title}
              </span>
            </div>
            <div className="h-2 w-56 max-w-full rounded-full bg-[#141311] overflow-hidden">
              <div
                className="h-full bg-[#5E9E7A]"
                style={{ width: `${gamification.progress_pct}%` }}
              />
            </div>
            <div className="text-[11px] font-mono-num text-[#A39B8F]">
              {gamification.xp_total} / {gamification.next_rank_xp} XP
            </div>
          </div>

          <div className="flex items-center gap-3 bg-[#141311]/70 border border-[#38332C] rounded-xl px-4 py-2.5 self-start sm:self-auto">
            <Flame className="h-5 w-5 text-[#D49A56]" />
            <div>
              <div className="text-[11px] text-[#A39B8F]">Campfire Streak</div>
              <div className="text-sm font-bold font-mono-num">
                {gamification.active_streak_days} days
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-4 sm:p-5 transition hover:border-[#38332C]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#A39B8F]">
            Safe-to-Spend
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-[#72B58F] mt-1.5">
            {formatCurrency(overview.safe_to_spend_cents, currency)}
          </div>
          <div className="text-[11px] text-[#A39B8F] mt-1">After bills &amp; debt mins</div>
        </div>

        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-4 sm:p-5 transition hover:border-[#38332C]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#A39B8F]">
            Camp Pool
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num mt-1.5">
            {formatCurrency(overview.pool_funded_cents, currency)}
          </div>
          <div className="text-[11px] text-[#A39B8F] mt-1 font-mono-num">
            Goal {formatCurrency(overview.pool_target_cents, currency)}
          </div>
        </div>

        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-4 sm:p-5 transition hover:border-[#38332C]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#A39B8F]">
            Trail Spend
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num mt-1.5">
            {formatCurrency(overview.spent_cents, currency)}
          </div>
          <div className="text-[11px] text-[#A39B8F] mt-1 font-mono-num">
            Pack {formatCurrency(overview.total_budget_cents, currency)}
          </div>
        </div>

        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-4 sm:p-5 transition hover:border-[#38332C]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#A39B8F]">
            Unassigned
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num mt-1.5">
            {formatCurrency(overview.unallocated_cents, currency)}
          </div>
          <div className="text-[11px] text-[#A39B8F] mt-1">Zero-based balance</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Trail Pacing</h2>
            <span className={`text-xs font-semibold ${paceColor}`}>{paceLabel}</span>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between text-[#A39B8F]">
              <span>Month Elapsed</span>
              <span className="font-mono-num text-[#F4EFE6]">{burn_rate.month_elapsed_pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#141311] overflow-hidden">
              <div
                className="h-full bg-slate-500"
                style={{ width: `${Math.min(100, burn_rate.month_elapsed_pct)}%` }}
              />
            </div>
            <div className="flex justify-between text-[#A39B8F] pt-1">
              <span>Supply Pack Used</span>
              <span className="font-mono-num text-[#F4EFE6]">{burn_rate.budget_spent_pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#141311] overflow-hidden">
              <div
                className={`h-full ${
                  burn_rate.pace_status === 'over_pace'
                    ? 'bg-[#C95D5D]'
                    : burn_rate.pace_status === 'caution'
                      ? 'bg-[#D49A56]'
                      : 'bg-[#5E9E7A]'
                }`}
                style={{ width: `${Math.min(100, burn_rate.budget_spent_pct)}%` }}
              />
            </div>
          </div>
          <div className="pt-2 border-t border-[#2E2A24] flex justify-between text-xs">
            <span className="text-[#A39B8F]">Projected End-of-Month Loot</span>
            <span className="font-mono-num font-semibold text-[#72B58F]">
              {formatCurrency(burn_rate.projected_surplus_cents, currency)}
            </span>
          </div>
        </div>

        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="text-sm font-semibold">Our Crew &amp; Supply Balance</h2>
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="bg-[#24211D] border border-[#38332C] rounded-xl p-3">
              <div className="text-[11px] text-[#A39B8F]">Needs (50%)</div>
              <div className="text-base font-bold font-mono-num mt-0.5">
                {bucket_ratio.needs_pct}%
              </div>
            </div>
            <div className="bg-[#24211D] border border-[#38332C] rounded-xl p-3">
              <div className="text-[11px] text-[#A39B8F]">Wants (30%)</div>
              <div className="text-base font-bold font-mono-num mt-0.5">
                {bucket_ratio.wants_pct}%
              </div>
            </div>
            <div className="bg-[#24211D] border border-[#38332C] rounded-xl p-3">
              <div className="text-[11px] text-[#A39B8F]">Future (20%)</div>
              <div className="text-base font-bold font-mono-num mt-0.5 text-[#72B58F]">
                {bucket_ratio.future_pct}%
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#2E2A24] space-y-2.5">
            {partner_funding.map((p) => (
              <div key={p.user_id} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="h-7 w-7 rounded-full bg-[#5E9E7A]/15 border border-[#5E9E7A]/30 text-[#72B58F] font-bold flex items-center justify-center text-[11px]">
                    {p.display_name.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <div className="font-medium text-[#F4EFE6]">{p.display_name}</div>
                    <div className="text-[11px] text-[#A39B8F]">
                      {p.pool_role === 'dependent'
                        ? `Dependent · ${formatCurrency(0, currency)} target`
                        : 'Contributor'}{' '}
                      · Wallet{' '}
                      <span className="font-mono-num text-[#72B58F]">
                        {formatCurrency(p.wallet_balance_cents ?? 0, currency)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-num font-semibold">
                    {formatCurrency(p.contributed_cents, currency)}
                  </span>
                  {onFundPartner && (
                    <button
                      type="button"
                      onClick={() => onFundPartner(p.user_id, p.display_name)}
                      className="px-2.5 py-1 rounded-lg bg-[#24211D] border border-[#38332C] hover:border-[#5E9E7A] text-[11px] font-medium text-[#F4EFE6]"
                    >
                      Fund
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {inviteCode && (
            <div className="pt-3 border-t border-[#2E2A24] flex items-center justify-between gap-2 text-xs">
              <span className="text-[#A39B8F]">Invite Code</span>
              <div className="flex items-center gap-2">
                <span className="font-mono-num font-semibold tracking-wider text-[#F4EFE6]">
                  {inviteCode}
                </span>
                <button
                  type="button"
                  aria-label="Copy invite code"
                  onClick={() => {
                    navigator.clipboard?.writeText(inviteCode);
                    setCopiedInvite(true);
                    setTimeout(() => setCopiedInvite(false), 1800);
                  }}
                  className="p-1.5 rounded-lg bg-[#24211D] border border-[#38332C] hover:border-[#5E9E7A] text-[#A39B8F] hover:text-[#F4EFE6]"
                >
                  {copiedInvite ? (
                    <Check className="h-3.5 w-3.5 text-[#72B58F]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {trends && trends.series.length > 0 && (() => {
        const maxVal = Math.max(
          1,
          ...trends.series.map((p) => Math.max(p.inflows_cents, p.expenses_cents)),
        );
        const maxCat = Math.max(1, ...(trends.categories.map((c) => c.total_cents) || [1]));
        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-[#72B58F]" />
                  6-Month Cashflow Trend
                </h2>
                <div className="flex items-center gap-3 text-[11px] text-[#A39B8F]">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#5E9E7A]" />
                    Inflow
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#D49A56]" />
                    Spend
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-6 gap-2 items-end h-36 pt-2">
                {trends.series.map((pt) => {
                  const inPct = Math.max(4, Math.round((pt.inflows_cents / maxVal) * 100));
                  const outPct = Math.max(4, Math.round((pt.expenses_cents / maxVal) * 100));
                  return (
                    <div key={pt.month_key} className="flex flex-col items-center gap-1.5 h-full">
                      <div className="flex-1 w-full flex items-end justify-center gap-1">
                        <div
                          title={`Inflow ${formatCurrency(pt.inflows_cents, currency)}`}
                          className="w-2.5 sm:w-3.5 rounded-t bg-[#5E9E7A]"
                          style={{ height: `${pt.inflows_cents > 0 ? inPct : 2}%` }}
                        />
                        <div
                          title={`Spend ${formatCurrency(pt.expenses_cents, currency)}`}
                          className="w-2.5 sm:w-3.5 rounded-t bg-[#D49A56]"
                          style={{ height: `${pt.expenses_cents > 0 ? outPct : 2}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-mono-num text-[#A39B8F]">
                        {pt.month_key.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5 sm:p-6 space-y-4">
              <h2 className="text-sm font-semibold">Top Spending Categories</h2>
              {trends.categories.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#A39B8F]">
                  No expenses logged for {trends.month_key} yet.
                </div>
              ) : (() => {
                const totalCatCents = Math.max(
                  1,
                  trends.categories.reduce((acc, c) => acc + c.total_cents, 0),
                );
                const donutColors = ['#1F7A5C', '#D49A56', '#3B82F6', '#9333EA', '#E06C6C', '#14B8A6'];
                const radius = 38;
                const circumference = 2 * Math.PI * radius;
                let offset = 0;

                return (
                  <div className="flex flex-col sm:flex-row items-center gap-5">
                    <div className="relative h-28 w-28 shrink-0">
                      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-label="Category spending donut chart">
                        <circle
                          cx="50"
                          cy="50"
                          r={radius}
                          fill="none"
                          stroke="var(--td-elevated)"
                          strokeWidth="12"
                        />
                        {trends.categories.slice(0, 6).map((cat, idx) => {
                          const frac = cat.total_cents / totalCatCents;
                          const segLen = frac * circumference;
                          const segOffset = offset;
                          offset += segLen;
                          return (
                            <circle
                              key={cat.name}
                              cx="50"
                              cy="50"
                              r={radius}
                              fill="none"
                              stroke={donutColors[idx % donutColors.length]}
                              strokeWidth="12"
                              strokeDasharray={`${segLen} ${circumference - segLen}`}
                              strokeDashoffset={-segOffset}
                            />
                          );
                        })}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-[9px] uppercase tracking-wider text-[#A39B8F]">
                          Total
                        </span>
                        <span className="text-[11px] font-bold font-mono-num">
                          {formatCurrency(totalCatCents, currency).replace(/\.00$/, '')}
                        </span>
                      </div>
                    </div>

                    <div className="flex-1 w-full space-y-2.5">
                      {trends.categories.map((cat, idx) => {
                        const color = donutColors[idx % donutColors.length];
                        const pct = Math.round((cat.total_cents / totalCatCents) * 100);
                        return (
                          <div key={cat.name} className="space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-2 text-[#F4EFE6] truncate">
                                <span
                                  className="h-2 w-2 rounded-full shrink-0"
                                  style={{ backgroundColor: color }}
                                />
                                <span className="truncate">{cat.name}</span>
                              </span>
                              <span className="font-mono-num text-[#A39B8F] shrink-0">
                                {formatCurrency(cat.total_cents, currency)} · {pct}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[#141311] overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.max(4, (cat.total_cents / maxCat) * 100)}%`,
                                  backgroundColor: color,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        );
      })()}
        </>
      )}
    </div>
  );
}
