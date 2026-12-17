import { useState } from 'react';
import { Check, Copy, Flame, Trophy } from 'lucide-react';
import { formatCurrency, type CurrencyCode } from '../lib/currency';
import type { GamificationData, OverviewData } from '../lib/api';

interface Props {
  currency: CurrencyCode;
  overview: OverviewData;
  gamification?: GamificationData | null;
  inviteCode?: string;
  onFundPartner?: (userId: string, displayName: string) => void;
}

export function OverviewView({
  currency,
  overview,
  gamification,
  inviteCode,
  onFundPartner,
}: Props) {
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
        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-[#A39B8F]">Safe-to-Spend</div>
          <div className="text-lg sm:text-2xl font-bold font-mono-num text-[#72B58F] mt-1">
            {formatCurrency(overview.safe_to_spend_cents, currency)}
          </div>
          <div className="text-[11px] text-[#A39B8F] mt-1">After bills &amp; debt mins</div>
        </div>

        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-[#A39B8F]">Camp Pool</div>
          <div className="text-lg sm:text-2xl font-bold font-mono-num mt-1">
            {formatCurrency(overview.pool_funded_cents, currency)}
          </div>
          <div className="text-[11px] text-[#A39B8F] mt-1 font-mono-num">
            Goal {formatCurrency(overview.pool_target_cents, currency)}
          </div>
        </div>

        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-[#A39B8F]">Trail Spend</div>
          <div className="text-lg sm:text-2xl font-bold font-mono-num mt-1">
            {formatCurrency(overview.spent_cents, currency)}
          </div>
          <div className="text-[11px] text-[#A39B8F] mt-1 font-mono-num">
            Pack {formatCurrency(overview.total_budget_cents, currency)}
          </div>
        </div>

        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-[#A39B8F]">Unassigned</div>
          <div className="text-lg sm:text-2xl font-bold font-mono-num mt-1">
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
    </div>
  );
}
