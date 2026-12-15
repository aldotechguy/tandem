import { useState } from 'react';
import {
  LayoutDashboard,
  Receipt,
  PieChart,
  Wallet,
  Target,
  TrendingUp,
  Trophy,
  CalendarCheck,
  Copy,
  Check,
  Plus,
} from 'lucide-react';
import type { SpaceBundle } from '../lib/api';
import { formatCurrency } from '../lib/currency';

const NAV_ITEMS = [
  { id: 'overview', label: 'Mission Control', icon: LayoutDashboard },
  { id: 'ledger', label: 'Ledger & CSV', icon: Receipt, sprint: 'S2' },
  { id: 'budgets', label: 'Budgets & Cash Flow', icon: PieChart, sprint: 'S2' },
  { id: 'bills', label: 'Pool & Bills', icon: Wallet, sprint: 'S3' },
  { id: 'goals', label: 'Goals & Debts', icon: Target, sprint: 'S3' },
  { id: 'ventures', label: 'Ventures & ROI', icon: TrendingUp, sprint: 'S3' },
  { id: 'quests', label: 'Quests & Mastery', icon: Trophy, sprint: 'S4' },
  { id: 'money-date', label: 'Money Date', icon: CalendarCheck, sprint: 'S4' },
];

export function MissionControlShell({ bundle }: { bundle: SpaceBundle }) {
  const { space, members } = bundle;
  const [copied, setCopied] = useState(false);

  function copyCode() {
    navigator.clipboard?.writeText(space.invite_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="min-h-screen bg-[#090D12] text-[#F1F5F9] flex">
      <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-[#1F2A3A] bg-[#111722] p-5">
        <div className="mb-8">
          <div className="text-xs uppercase tracking-widest text-emerald-400 font-semibold">
            TanDem
          </div>
          <div className="text-lg font-bold tracking-tight mt-0.5">{space.name}</div>
          <div className="text-xs text-[#94A3B8] mt-0.5">
            {space.currency} · {space.member_count}/2 Partners
          </div>
        </div>

        <nav className="space-y-1 flex-1">
          {NAV_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            const active = idx === 0;
            return (
              <div
                key={item.id}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm ${
                  active
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium'
                    : 'text-[#94A3B8]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.sprint && (
                  <span className="text-[10px] font-mono-num text-[#64748B]">{item.sprint}</span>
                )}
              </div>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-[#1F2A3A] text-xs text-[#94A3B8]">
          Rank 1 · First Alignment · <span className="font-mono-num text-emerald-400">{space.xp_total} XP</span>
        </div>
      </aside>

      <main className="flex-1 flex flex-col">
        <header className="h-16 border-b border-[#1F2A3A] bg-[#111722]/60 px-6 flex items-center justify-between">
          <div className="text-sm font-medium text-[#94A3B8]">
            Sprint 1 · Foundation &amp; Partner Pairing
          </div>
          <button
            type="button"
            disabled
            title="Available in Sprint 2"
            className="px-4 py-2 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1.5 cursor-not-allowed"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Entry (Sprint 2)
          </button>
        </header>

        <div className="p-6 max-w-5xl w-full mx-auto space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5">
              <div className="text-xs text-[#94A3B8]">Monthly Pool Target</div>
              <div className="text-2xl font-bold font-mono-num mt-1">
                {formatCurrency(space.monthly_pool_target_cents, space.currency)}
              </div>
            </div>
            <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5">
              <div className="text-xs text-[#94A3B8]">Paired Partners</div>
              <div className="text-2xl font-bold font-mono-num mt-1">
                {space.member_count} / 2
              </div>
            </div>
            <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-5 flex items-center justify-between">
              <div>
                <div className="text-xs text-[#94A3B8]">Partner Invite Code</div>
                <div className="text-xl font-bold font-mono-num tracking-widest text-emerald-400 mt-1">
                  {space.invite_code}
                </div>
              </div>
              <button
                type="button"
                onClick={copyCode}
                className="p-2.5 rounded-xl bg-[#17202E] border border-[#1F2A3A] hover:border-emerald-500/40 text-[#F1F5F9]"
                aria-label="Copy invite code"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <section className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-6">
            <h2 className="text-base font-semibold mb-4">Partner Roles &amp; Pool Standing</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {members.map((m) => (
                <div
                  key={m.user_id}
                  className="bg-[#17202E] border border-[#1F2A3A] rounded-xl p-4 flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold text-sm">{m.display_name}</div>
                    <div className="text-xs text-[#94A3B8]">{m.email}</div>
                    <div className="text-xs text-emerald-400 mt-1 capitalize">
                      {m.pool_role === 'dependent'
                        ? 'Dependent Partner · ₦0 Obligation'
                        : 'Contributor'}
                    </div>
                  </div>
                  <div className="text-right font-mono-num text-xs">
                    {m.pool_role === 'contributor' ? (
                      <>
                        <div className="text-[#94A3B8]">Target</div>
                        <div className="text-sm font-semibold">
                          {formatCurrency(m.monthly_contribution_target_cents, space.currency)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-[#94A3B8]">Allowance</div>
                        <div className="text-sm font-semibold">
                          {formatCurrency(m.monthly_allowance_cents, space.currency)}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
