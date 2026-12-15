import { useState } from 'react';
import { ShieldCheck, Users, Sparkles, ArrowRight } from 'lucide-react';
import type { CurrencyCode } from '../lib/currency';
import { parseMajorToCents } from '../lib/currency';
import type { PoolRole, SpaceBundle } from '../lib/api';
import { api } from '../lib/api';

interface Props {
  userEmail: string;
  onPaired: (bundle: SpaceBundle) => void;
}

export function PairingOnboarding({ userEmail, onPaired }: Props) {
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [spaceName, setSpaceName] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('NGN');
  const [poolTarget, setPoolTarget] = useState('850000');
  const [poolRole, setPoolRole] = useState<PoolRole>('contributor');
  const [allowance, setAllowance] = useState('100000');
  const [inviteCode, setInviteCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'create') {
        const targetCents = parseMajorToCents(poolTarget);
        const bundle = await api.createSpace({
          name: spaceName.trim() || 'Our TanDem Space',
          currency,
          monthly_pool_target_cents: targetCents,
          pool_role: poolRole,
          monthly_contribution_target_cents: poolRole === 'contributor' ? targetCents : 0,
          monthly_allowance_cents: poolRole === 'dependent' ? parseMajorToCents(allowance) : 0,
        });
        onPaired(bundle);
      } else {
        const bundle = await api.joinSpace({
          invite_code: inviteCode.trim(),
          pool_role: poolRole,
          monthly_contribution_target_cents:
            poolRole === 'contributor' ? parseMajorToCents(poolTarget) : 0,
          monthly_allowance_cents: poolRole === 'dependent' ? parseMajorToCents(allowance) : 0,
        });
        onPaired(bundle);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#090D12] text-[#F1F5F9] flex items-center justify-center p-6">
      <div className="w-full max-w-xl bg-[#111722] border border-[#1F2A3A] rounded-2xl p-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <p className="text-xs uppercase tracking-widest text-emerald-400 font-semibold mb-1">
              TanDem · Mission Control
            </p>
            <h1 className="text-2xl font-bold tracking-tight">Pair Your Financial Space</h1>
          </div>
          <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <Users className="h-5 w-5" />
          </div>
        </div>

        <p className="text-sm text-[#94A3B8] mb-6">
          Signed in via Cloudflare Access as{' '}
          <span className="text-[#F1F5F9] font-medium">{userEmail}</span>. Create a shared space or
          enter your partner&apos;s 8-character invite code.
        </p>

        <div className="grid grid-cols-2 gap-2 p-1 bg-[#090D12] border border-[#1F2A3A] rounded-xl mb-6">
          <button
            type="button"
            onClick={() => setMode('create')}
            className={`py-2.5 text-sm font-semibold rounded-lg transition ${
              mode === 'create'
                ? 'bg-[#17202E] text-emerald-400 border border-[#1F2A3A]'
                : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            Create New Space
          </button>
          <button
            type="button"
            onClick={() => setMode('join')}
            className={`py-2.5 text-sm font-semibold rounded-lg transition ${
              mode === 'join'
                ? 'bg-[#17202E] text-emerald-400 border border-[#1F2A3A]'
                : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            Join with Invite Code
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {mode === 'create' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Space Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Tunde & Amaka"
                  value={spaceName}
                  onChange={(e) => setSpaceName(e.target.value)}
                  className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                    Base Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                  >
                    <option value="NGN">NGN (₦) — Naira</option>
                    <option value="USD">USD ($) — Dollar</option>
                    <option value="GBP">GBP (£) — Pound</option>
                    <option value="EUR">EUR (€) — Euro</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                    Monthly Pool Target
                  </label>
                  <input
                    type="text"
                    value={poolTarget}
                    onChange={(e) => setPoolTarget(e.target.value)}
                    className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-4 py-2.5 text-sm font-mono-num focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </>
          ) : (
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                8-Character Invite Code
              </label>
              <input
                type="text"
                required
                placeholder="e.g. AB23CD45"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-4 py-2.5 text-sm font-mono-num tracking-widest uppercase focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-2">Your Pool Role</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPoolRole('contributor')}
                className={`p-3.5 rounded-xl border text-left transition ${
                  poolRole === 'contributor'
                    ? 'bg-emerald-500/10 border-emerald-500/50 text-[#F1F5F9]'
                    : 'bg-[#090D12] border-[#1F2A3A] text-[#94A3B8]'
                }`}
              >
                <div className="text-sm font-semibold">Contributor</div>
                <div className="text-xs text-[#94A3B8] mt-0.5">Funds part or 100% of pool</div>
              </button>
              <button
                type="button"
                onClick={() => setPoolRole('dependent')}
                className={`p-3.5 rounded-xl border text-left transition ${
                  poolRole === 'dependent'
                    ? 'bg-emerald-500/10 border-emerald-500/50 text-[#F1F5F9]'
                    : 'bg-[#090D12] border-[#1F2A3A] text-[#94A3B8]'
                }`}
              >
                <div className="text-sm font-semibold">Dependent Partner</div>
                <div className="text-xs text-[#94A3B8] mt-0.5">₦0 expectation · Equal XP</div>
              </button>
            </div>
          </div>

          {poolRole === 'dependent' && (
            <div className="p-4 rounded-xl bg-[#17202E] border border-[#1F2A3A]">
              <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium mb-2">
                <Sparkles className="h-3.5 w-3.5" />
                Zero-Guilt Dependent Setup · Optional Discretionary Allowance
              </div>
              <input
                type="text"
                aria-label="Monthly Discretionary Allowance"
                value={allowance}
                onChange={(e) => setAllowance(e.target.value)}
                className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl px-4 py-2 text-sm font-mono-num focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#090D12] font-semibold text-sm flex items-center justify-center gap-2 transition"
          >
            {submitting
              ? 'Syncing Space...'
              : mode === 'create'
                ? 'Launch TanDem Space'
                : 'Pair with Partner'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#1F2A3A] flex items-center gap-2 text-xs text-[#94A3B8]">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>Protected by Cloudflare Access Zero Trust &amp; Cloudflare D1 Ledger</span>
        </div>
      </div>
    </div>
  );
}
