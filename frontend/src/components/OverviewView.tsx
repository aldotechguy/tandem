import { Flame, Trophy } from 'lucide-react';
import { formatCurrency, type CurrencyCode } from '../lib/currency';
import type { GamificationData, OverviewData } from '../lib/api';

interface Props {
  currency: CurrencyCode;
  overview: OverviewData;
  gamification?: GamificationData | null;
}

export function OverviewView({ currency, overview, gamification }: Props) {
  const { burn_rate, bucket_ratio, partner_funding } = overview;
  const paceLabel =
    burn_rate.pace_status === 'over_pace'
      ? 'Trail Running Hot'
      : burn_rate.pace_status === 'caution'
        ? 'Watch the Trail'
        : 'Steady Camp Pace';
  const paceColor =
    burn_rate.pace_status === 'over_pace'
      ? 'text-red-400'
      : burn_rate.pace_status === 'caution'
        ? 'text-amber-400'
        : 'text-emerald-400';

  return (
    <div className="space-y-5">
      {gamification && (
        <div className="bg-gradient-to-r from-[#121A26] via-[#162232] to-[#121A26] border border-emerald-500/25 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
              <Trophy className="h-4 w-4" />
              <span>
                Rank {gamification.rank} · {gamification.title}
              </span>
            </div>
            <div className="h-2 w-56 max-w-full rounded-full bg-[#0B1017] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-amber-400"
                style={{ width: `${gamification.progress_pct}%` }}
              />
            </div>
            <div className="text-[11px] font-mono-num text-[#94A3B8]">
              {gamification.xp_total} / {gamification.next_rank_xp} XP
            </div>
          </div>

          <div className="flex items-center gap-3 bg-[#0B1017]/70 border border-[#243247] rounded-xl px-4 py-2.5 self-start sm:self-auto">
            <Flame className="h-5 w-5 text-amber-400" />
            <div>
              <div className="text-[11px] text-[#94A3B8]">Campfire Streak</div>
              <div className="text-sm font-bold font-mono-num">
                {gamification.active_streak_days} days
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#121A26] border border-[#1F2A3A] rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-[#94A3B8]">Safe-to-Spend</div>
          <div className="text-lg sm:text-2xl font-bold font-mono-num text-emerald-400 mt-1">
            {formatCurrency(overview.safe_to_spend_cents, currency)}
          </div>
          <div className="text-[11px] text-[#94A3B8] mt-1">After bills &amp; debt mins</div>
        </div>

        <div className="bg-[#121A26] border border-[#1F2A3A] rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-[#94A3B8]">Camp Pool</div>
          <div className="text-lg sm:text-2xl font-bold font-mono-num mt-1">
            {formatCurrency(overview.pool_funded_cents, currency)}
          </div>
          <div className="text-[11px] text-[#94A3B8] mt-1 font-mono-num">
            Goal {formatCurrency(overview.pool_target_cents, currency)}
          </div>
        </div>

        <div className="bg-[#121A26] border border-[#1F2A3A] rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-[#94A3B8]">Trail Spend</div>
          <div className="text-lg sm:text-2xl font-bold font-mono-num mt-1">
            {formatCurrency(overview.spent_cents, currency)}
          </div>
          <div className="text-[11px] text-[#94A3B8] mt-1 font-mono-num">
            Pack {formatCurrency(overview.total_budget_cents, currency)}
          </div>
        </div>

        <div className="bg-[#121A26] border border-[#1F2A3A] rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-[#94A3B8]">Unassigned</div>
          <div className="text-lg sm:text-2xl font-bold font-mono-num mt-1">
            {formatCurrency(overview.unallocated_cents, currency)}
          </div>
          <div className="text-[11px] text-[#94A3B8] mt-1">Zero-based balance</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#121A26] border border-[#1F2A3A] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Trail Pacing</h2>
            <span className={`text-xs font-semibold ${paceColor}`}>{paceLabel}</span>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between text-[#94A3B8]">
              <span>Month Elapsed</span>
              <span className="font-mono-num text-[#F1F5F9]">{burn_rate.month_elapsed_pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#0B1017] overflow-hidden">
              <div
                className="h-full bg-slate-500"
                style={{ width: `${Math.min(100, burn_rate.month_elapsed_pct)}%` }}
              />
            </div>
            <div className="flex justify-between text-[#94A3B8] pt-1">
              <span>Supply Pack Used</span>
              <span className="font-mono-num text-[#F1F5F9]">{burn_rate.budget_spent_pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#0B1017] overflow-hidden">
              <div
                className={`h-full ${
                  burn_rate.pace_status === 'over_pace'
                    ? 'bg-red-500'
                    : burn_rate.pace_status === 'caution'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, burn_rate.budget_spent_pct)}%` }}
              />
            </div>
          </div>
          <div className="pt-2 border-t border-[#1F2A3A] flex justify-between text-xs">
            <span className="text-[#94A3B8]">Projected End-of-Month Loot</span>
            <span className="font-mono-num font-semibold text-emerald-400">
              {formatCurrency(burn_rate.projected_surplus_cents, currency)}
            </span>
          </div>
        </div>

        <div className="bg-[#121A26] border border-[#1F2A3A] rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="text-sm font-semibold">Our Crew &amp; Supply Balance</h2>
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="bg-[#192334] border border-[#243247] rounded-xl p-3">
              <div className="text-[11px] text-[#94A3B8]">Needs (50%)</div>
              <div className="text-base font-bold font-mono-num mt-0.5">
                {bucket_ratio.needs_pct}%
              </div>
            </div>
            <div className="bg-[#192334] border border-[#243247] rounded-xl p-3">
              <div className="text-[11px] text-[#94A3B8]">Wants (30%)</div>
              <div className="text-base font-bold font-mono-num mt-0.5">
                {bucket_ratio.wants_pct}%
              </div>
            </div>
            <div className="bg-[#192334] border border-[#243247] rounded-xl p-3">
              <div className="text-[11px] text-[#94A3B8]">Future (20%)</div>
              <div className="text-base font-bold font-mono-num mt-0.5 text-emerald-400">
                {bucket_ratio.future_pct}%
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#1F2A3A] space-y-2.5">
            {partner_funding.map((p) => (
              <div key={p.user_id} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="h-7 w-7 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-bold flex items-center justify-center text-[11px]">
                    {p.display_name.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <div className="font-medium text-[#F1F5F9]">{p.display_name}</div>
                    <div className="text-[11px] text-[#94A3B8]">
                      {p.pool_role === 'dependent' ? 'Dependent · ₦0 target' : 'Contributor'}
                    </div>
                  </div>
                </div>
                <span className="font-mono-num font-semibold">
                  {formatCurrency(p.contributed_cents, currency)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
