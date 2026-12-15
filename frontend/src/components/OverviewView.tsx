import { formatCurrency, type CurrencyCode } from '../lib/currency';
import type { OverviewData } from '../lib/api';

interface Props {
  currency: CurrencyCode;
  overview: OverviewData;
}

export function OverviewView({ currency, overview }: Props) {
  const { burn_rate, bucket_ratio, partner_funding } = overview;
  const paceColor =
    burn_rate.pace_status === 'over_pace'
      ? 'text-red-400'
      : burn_rate.pace_status === 'caution'
        ? 'text-amber-400'
        : 'text-emerald-400';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5">
          <div className="text-xs text-[#94A3B8]">Safe-to-Spend</div>
          <div className="text-2xl font-bold font-mono-num text-emerald-400 mt-1">
            {formatCurrency(overview.safe_to_spend_cents, currency)}
          </div>
          <div className="text-[11px] text-[#94A3B8] mt-1">
            After unpaid bills &amp; debt mins
          </div>
        </div>

        <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5">
          <div className="text-xs text-[#94A3B8]">Monthly Pool Funded</div>
          <div className="text-2xl font-bold font-mono-num mt-1">
            {formatCurrency(overview.pool_funded_cents, currency)}
          </div>
          <div className="text-[11px] text-[#94A3B8] mt-1 font-mono-num">
            Target {formatCurrency(overview.pool_target_cents, currency)}
          </div>
        </div>

        <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5">
          <div className="text-xs text-[#94A3B8]">Month Spend</div>
          <div className="text-2xl font-bold font-mono-num mt-1">
            {formatCurrency(overview.spent_cents, currency)}
          </div>
          <div className="text-[11px] text-[#94A3B8] mt-1 font-mono-num">
            Budget {formatCurrency(overview.total_budget_cents, currency)}
          </div>
        </div>

        <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5">
          <div className="text-xs text-[#94A3B8]">Zero-Based Unallocated</div>
          <div className="text-2xl font-bold font-mono-num mt-1">
            {formatCurrency(overview.unallocated_cents, currency)}
          </div>
          <div className="text-[11px] text-[#94A3B8] mt-1">
            Every Naira assigned a job
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Daily Burn-Rate Pacing</h2>
            <span className={`text-xs font-semibold capitalize ${paceColor}`}>
              {burn_rate.pace_status.replace('_', ' ')}
            </span>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between text-[#94A3B8]">
              <span>Month Elapsed</span>
              <span className="font-mono-num text-[#F1F5F9]">{burn_rate.month_elapsed_pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#090D12] overflow-hidden">
              <div
                className="h-full bg-slate-500"
                style={{ width: `${Math.min(100, burn_rate.month_elapsed_pct)}%` }}
              />
            </div>
            <div className="flex justify-between text-[#94A3B8] pt-1">
              <span>Budget Spent</span>
              <span className="font-mono-num text-[#F1F5F9]">{burn_rate.budget_spent_pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#090D12] overflow-hidden">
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
            <span className="text-[#94A3B8]">Projected End-of-Month Surplus</span>
            <span className="font-mono-num font-semibold text-emerald-400">
              {formatCurrency(burn_rate.projected_surplus_cents, currency)}
            </span>
          </div>
        </div>

        <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-semibold">50 / 30 / 20 Allocation Health</h2>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-[#17202E] border border-[#1F2A3A] rounded-xl p-3">
              <div className="text-xs text-[#94A3B8]">Needs (50%)</div>
              <div className="text-lg font-bold font-mono-num mt-1">{bucket_ratio.needs_pct}%</div>
            </div>
            <div className="bg-[#17202E] border border-[#1F2A3A] rounded-xl p-3">
              <div className="text-xs text-[#94A3B8]">Wants (30%)</div>
              <div className="text-lg font-bold font-mono-num mt-1">{bucket_ratio.wants_pct}%</div>
            </div>
            <div className="bg-[#17202E] border border-[#1F2A3A] rounded-xl p-3">
              <div className="text-xs text-[#94A3B8]">Future (20%)</div>
              <div className="text-lg font-bold font-mono-num mt-1 text-emerald-400">
                {bucket_ratio.future_pct}%
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#1F2A3A] space-y-2">
            <div className="text-xs text-[#94A3B8]">Partner Pool Funding</div>
            {partner_funding.map((p) => (
              <div key={p.user_id} className="flex items-center justify-between text-xs">
                <span>
                  {p.display_name}{' '}
                  <span className="text-[#94A3B8]">
                    ({p.pool_role === 'dependent' ? 'Dependent · ₦0 target' : 'Contributor'})
                  </span>
                </span>
                <span className="font-mono-num">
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
