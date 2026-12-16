import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api, type Account, type PortfolioSummary, type VentureItem } from '../lib/api';
import { formatCurrency, parseMajorToCents, type CurrencyCode } from '../lib/currency';

interface Props {
  monthKey: string;
  ventures: VentureItem[];
  portfolio: PortfolioSummary;
  accounts: Account[];
  currentUserId?: string;
  onRefresh: () => void;
}

export function VenturesView({
  monthKey,
  ventures,
  portfolio,
  accounts,
  currentUserId,
  onRefresh,
}: Props) {
  const [name, setName] = useState('');
  const [ventureType, setVentureType] = useState('Agribusiness');
  const [currency, setCurrency] = useState<CurrencyCode>('NGN');
  const [cashInputs, setCashInputs] = useState<Record<string, string>>({});

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await api.createVenture({
      name: name.trim(),
      venture_type: ventureType,
      currency,
      start_date: `${monthKey}-01`,
    });
    setName('');
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5">
          <div className="text-xs text-[#A39B8F]">Capital Deployed</div>
          <div className="text-xl font-bold font-mono-num mt-1">
            {formatCurrency(portfolio.total_invested_cents, portfolio.base_currency)}
          </div>
        </div>
        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5">
          <div className="text-xs text-[#A39B8F]">Realized Cash Returned</div>
          <div className="text-xl font-bold font-mono-num text-[#72B58F] mt-1">
            {formatCurrency(portfolio.total_realized_cents, portfolio.base_currency)}
          </div>
        </div>
        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5">
          <div className="text-xs text-[#A39B8F]">Current Valuation</div>
          <div className="text-xl font-bold font-mono-num mt-1">
            {formatCurrency(portfolio.total_valuation_cents, portfolio.base_currency)}
          </div>
        </div>
        <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5">
          <div className="text-xs text-[#A39B8F]">Total ROI &amp; Cash Yield</div>
          <div
            className={`text-xl font-bold font-mono-num mt-1 ${
              portfolio.total_roi_pct >= 0 ? 'text-[#72B58F]' : 'text-[#D97575]'
            }`}
          >
            {portfolio.total_roi_pct}% · {portfolio.cash_yield_pct}% cash
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {ventures.map((v) => {
          const amt = cashInputs[v.id] ?? '50000';
          return (
            <div key={v.id} className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5 space-y-3">
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-semibold text-sm">{v.name}</div>
                  <div className="text-xs text-[#A39B8F]">
                    {v.venture_type} · {v.currency} · {v.status}
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <div className="text-right font-mono-num text-xs">
                    <div className={v.metrics.total_roi_pct >= 0 ? 'text-[#72B58F]' : 'text-[#D97575]'}>
                      {v.metrics.total_roi_pct}% ROI
                    </div>
                    <div className="text-[#A39B8F]">{v.metrics.payback_pct}% payback</div>
                  </div>
                  {(!v.created_by_uid || !currentUserId || v.created_by_uid === currentUserId) && (
                    <button
                      type="button"
                      aria-label={`Delete ${v.name}`}
                      onClick={async () => {
                        await api.deleteVenture(v.id);
                        onRefresh();
                      }}
                      className="p-1 text-[#A39B8F] hover:text-[#D97575]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="h-2 rounded-full bg-[#141311] overflow-hidden">
                <div
                  className="h-full bg-[#5E9E7A]"
                  style={{ width: `${Math.min(100, v.metrics.payback_pct)}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs font-mono-num text-[#A39B8F]">
                <div>
                  <div>Invested</div>
                  <div className="text-[#F4EFE6]">{formatCurrency(v.invested_cents, v.currency)}</div>
                </div>
                <div>
                  <div>Returned</div>
                  <div className="text-[#72B58F]">
                    {formatCurrency(v.realized_return_cents, v.currency)}
                  </div>
                </div>
                <div>
                  <div>Valuation</div>
                  <div className="text-[#F4EFE6]">
                    {formatCurrency(v.current_valuation_cents, v.currency)}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-[#2E2A24] flex items-center gap-2">
                <input
                  type="text"
                  value={amt}
                  onChange={(e) => setCashInputs((prev) => ({ ...prev, [v.id]: e.target.value }))}
                  className="w-28 bg-[#141311] border border-[#2E2A24] rounded-lg px-2.5 py-1.5 text-xs font-mono-num"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const cents = parseMajorToCents(amt);
                    if (cents <= 0) return;
                    await api.deployCapital(v.id, {
                      amount_cents: cents,
                      account_id: accounts[0]?.id ?? null,
                      month_key: monthKey,
                    });
                    onRefresh();
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#24211D] border border-[#2E2A24] text-xs"
                >
                  + Capital
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const cents = parseMajorToCents(amt);
                    if (cents <= 0) return;
                    await api.logVentureReturn(v.id, {
                      amount_cents: cents,
                      account_id: accounts[0]?.id ?? null,
                      month_key: monthKey,
                      sweep_target: 'pool',
                    });
                    onRefresh();
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#5E9E7A]/15 text-[#72B58F] border border-[#5E9E7A]/30 text-xs"
                >
                  + Payout (Pool)
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <form
        onSubmit={handleCreate}
        className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-end"
      >
        <div className="flex-1 w-full">
          <label className="block text-xs text-[#A39B8F] mb-1">New Venture</label>
          <input
            type="text"
            required
            placeholder="e.g. Agro-Processing Co-op"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-xs text-[#A39B8F] mb-1">Category</label>
          <select
            value={ventureType}
            onChange={(e) => setVentureType(e.target.value)}
            className="bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs"
          >
            <option value="Agribusiness">Agribusiness</option>
            <option value="Small Business / Trade">Small Business / Trade</option>
            <option value="Real Estate">Real Estate</option>
            <option value="Stocks / T-Bills">Stocks / T-Bills</option>
            <option value="FX Treasury">FX Treasury</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-[#A39B8F] mb-1">Currency</label>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            className="bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs"
          >
            <option value="NGN">NGN (₦)</option>
            <option value="USD">USD ($)</option>
            <option value="GBP">GBP (£)</option>
            <option value="EUR">EUR (€)</option>
          </select>
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-[#5E9E7A] text-[#141311] font-semibold text-xs"
        >
          Launch Venture
        </button>
      </form>
    </div>
  );
}
