import { useState } from 'react';
import { api, type Account, type PortfolioSummary, type VentureItem } from '../lib/api';
import { formatCurrency, parseMajorToCents, type CurrencyCode } from '../lib/currency';

interface Props {
  monthKey: string;
  ventures: VentureItem[];
  portfolio: PortfolioSummary;
  accounts: Account[];
  onRefresh: () => void;
}

export function VenturesView({ monthKey, ventures, portfolio, accounts, onRefresh }: Props) {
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
        <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5">
          <div className="text-xs text-[#94A3B8]">Capital Deployed</div>
          <div className="text-xl font-bold font-mono-num mt-1">
            {formatCurrency(portfolio.total_invested_cents, portfolio.base_currency)}
          </div>
        </div>
        <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5">
          <div className="text-xs text-[#94A3B8]">Realized Cash Returned</div>
          <div className="text-xl font-bold font-mono-num text-emerald-400 mt-1">
            {formatCurrency(portfolio.total_realized_cents, portfolio.base_currency)}
          </div>
        </div>
        <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5">
          <div className="text-xs text-[#94A3B8]">Current Valuation</div>
          <div className="text-xl font-bold font-mono-num mt-1">
            {formatCurrency(portfolio.total_valuation_cents, portfolio.base_currency)}
          </div>
        </div>
        <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5">
          <div className="text-xs text-[#94A3B8]">Total ROI &amp; Cash Yield</div>
          <div
            className={`text-xl font-bold font-mono-num mt-1 ${
              portfolio.total_roi_pct >= 0 ? 'text-emerald-400' : 'text-red-400'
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
            <div key={v.id} className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5 space-y-3">
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-semibold text-sm">{v.name}</div>
                  <div className="text-xs text-[#94A3B8]">
                    {v.venture_type} · {v.currency} · {v.status}
                  </div>
                </div>
                <div className="text-right font-mono-num text-xs">
                  <div className={v.metrics.total_roi_pct >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                    {v.metrics.total_roi_pct}% ROI
                  </div>
                  <div className="text-[#94A3B8]">{v.metrics.payback_pct}% payback</div>
                </div>
              </div>

              <div className="h-2 rounded-full bg-[#090D12] overflow-hidden">
                <div
                  className="h-full bg-emerald-500"
                  style={{ width: `${Math.min(100, v.metrics.payback_pct)}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs font-mono-num text-[#94A3B8]">
                <div>
                  <div>Invested</div>
                  <div className="text-[#F1F5F9]">{formatCurrency(v.invested_cents, v.currency)}</div>
                </div>
                <div>
                  <div>Returned</div>
                  <div className="text-emerald-400">
                    {formatCurrency(v.realized_return_cents, v.currency)}
                  </div>
                </div>
                <div>
                  <div>Valuation</div>
                  <div className="text-[#F1F5F9]">
                    {formatCurrency(v.current_valuation_cents, v.currency)}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-[#1F2A3A] flex items-center gap-2">
                <input
                  type="text"
                  value={amt}
                  onChange={(e) => setCashInputs((prev) => ({ ...prev, [v.id]: e.target.value }))}
                  className="w-28 bg-[#090D12] border border-[#1F2A3A] rounded-lg px-2.5 py-1.5 text-xs font-mono-num"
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
                  className="px-2.5 py-1.5 rounded-lg bg-[#17202E] border border-[#1F2A3A] text-xs"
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
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-xs"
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
        className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-end"
      >
        <div className="flex-1 w-full">
          <label className="block text-xs text-[#94A3B8] mb-1">New Venture</label>
          <input
            type="text"
            required
            placeholder="e.g. Agro-Processing Co-op"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-xs text-[#94A3B8] mb-1">Category</label>
          <select
            value={ventureType}
            onChange={(e) => setVentureType(e.target.value)}
            className="bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs"
          >
            <option value="Agribusiness">Agribusiness</option>
            <option value="Small Business / Trade">Small Business / Trade</option>
            <option value="Real Estate">Real Estate</option>
            <option value="Stocks / T-Bills">Stocks / T-Bills</option>
            <option value="FX Treasury">FX Treasury</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-[#94A3B8] mb-1">Currency</label>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            className="bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs"
          >
            <option value="NGN">NGN (₦)</option>
            <option value="USD">USD ($)</option>
            <option value="GBP">GBP (£)</option>
            <option value="EUR">EUR (€)</option>
          </select>
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-emerald-500 text-[#090D12] font-semibold text-xs"
        >
          Launch Venture
        </button>
      </form>
    </div>
  );
}
