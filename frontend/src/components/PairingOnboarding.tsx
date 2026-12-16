import { useState } from 'react';
import { ShieldCheck, Users, Sparkles, ArrowRight } from 'lucide-react';
import type { CurrencyCode } from '../lib/currency';
import { formatCurrency, parseMajorToCents } from '../lib/currency';
import type { PoolRole, SpaceBundle } from '../lib/api';
import { api } from '../lib/api';

interface Props {
  userEmail: string;
  onPaired: (bundle: SpaceBundle) => void;
  onCancel?: () => void;
}

export function PairingOnboarding({ userEmail, onPaired, onCancel }: Props) {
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
    <div className="min-h-screen bg-[#141311] text-[#F4EFE6] flex items-center justify-center p-6">
      <div className="w-full max-w-xl bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <p className="text-xs uppercase tracking-widest text-[#72B58F] font-semibold mb-1">
              TanDem · Mission Control
            </p>
            <h1 className="text-2xl font-bold tracking-tight">Pair Your Financial Space</h1>
          </div>
          <div className="h-10 w-10 rounded-xl bg-[#5E9E7A]/10 border border-[#5E9E7A]/20 flex items-center justify-center text-[#72B58F]">
            <Users className="h-5 w-5" />
          </div>
        </div>

        {onCancel && (
          <div className="mb-4">
            <button
              type="button"
              onClick={onCancel}
              className="text-xs text-[#A39B8F] hover:text-[#F4EFE6] underline"
            >
              ← Back to current Basecamp
            </button>
          </div>
        )}

        <p className="text-sm text-[#A39B8F] mb-6">
          Signed in via Cloudflare Access as{' '}
          <span className="text-[#F4EFE6] font-medium">{userEmail}</span>. Create a shared space or
          enter your partner&apos;s 8-character invite code.
        </p>

        <div className="grid grid-cols-2 gap-2 p-1 bg-[#141311] border border-[#2E2A24] rounded-xl mb-6">
          <button
            type="button"
            onClick={() => setMode('create')}
            className={`py-2.5 text-sm font-semibold rounded-lg transition ${
              mode === 'create'
                ? 'bg-[#24211D] text-[#72B58F] border border-[#2E2A24]'
                : 'text-[#A39B8F] hover:text-[#F4EFE6]'
            }`}
          >
            Create New Space
          </button>
          <button
            type="button"
            onClick={() => setMode('join')}
            className={`py-2.5 text-sm font-semibold rounded-lg transition ${
              mode === 'join'
                ? 'bg-[#24211D] text-[#72B58F] border border-[#2E2A24]'
                : 'text-[#A39B8F] hover:text-[#F4EFE6]'
            }`}
          >
            Join with Invite Code
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {mode === 'create' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-[#A39B8F] mb-1.5">
                  Space Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Tunde & Amaka"
                  value={spaceName}
                  onChange={(e) => setSpaceName(e.target.value)}
                  className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-[#5E9E7A]"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#A39B8F] mb-1.5">
                    Base Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#5E9E7A]"
                  >
                    <option value="NGN">NGN (₦) — Naira</option>
                    <option value="USD">USD ($) — Dollar</option>
                    <option value="GBP">GBP (£) — Pound</option>
                    <option value="EUR">EUR (€) — Euro</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A39B8F] mb-1.5">
                    Monthly Pool Target
                  </label>
                  <input
                    type="text"
                    value={poolTarget}
                    onChange={(e) => setPoolTarget(e.target.value)}
                    className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-4 py-2.5 text-sm font-mono-num focus:outline-none focus:border-[#5E9E7A]"
                  />
                </div>
              </div>
            </>
          ) : (
            <div>
              <label className="block text-xs font-medium text-[#A39B8F] mb-1.5">
                8-Character Invite Code
              </label>
              <input
                type="text"
                required
                placeholder="e.g. AB23CD45"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-4 py-2.5 text-sm font-mono-num tracking-widest uppercase focus:outline-none focus:border-[#5E9E7A]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#A39B8F] mb-2">Your Pool Role</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPoolRole('contributor')}
                className={`p-3.5 rounded-xl border text-left transition ${
                  poolRole === 'contributor'
                    ? 'bg-[#5E9E7A]/10 border-[#5E9E7A]/50 text-[#F4EFE6]'
                    : 'bg-[#141311] border-[#2E2A24] text-[#A39B8F]'
                }`}
              >
                <div className="text-sm font-semibold">Contributor</div>
                <div className="text-xs text-[#A39B8F] mt-0.5">Funds part or 100% of pool</div>
              </button>
              <button
                type="button"
                onClick={() => setPoolRole('dependent')}
                className={`p-3.5 rounded-xl border text-left transition ${
                  poolRole === 'dependent'
                    ? 'bg-[#5E9E7A]/10 border-[#5E9E7A]/50 text-[#F4EFE6]'
                    : 'bg-[#141311] border-[#2E2A24] text-[#A39B8F]'
                }`}
              >
                <div className="text-sm font-semibold">Dependent Partner</div>
                <div className="text-xs text-[#A39B8F] mt-0.5">
                  {formatCurrency(0, currency)} expectation · Equal XP
                </div>
              </button>
            </div>
          </div>

          {poolRole === 'dependent' && (
            <div className="p-4 rounded-xl bg-[#24211D] border border-[#2E2A24]">
              <div className="flex items-center gap-2 text-xs text-[#72B58F] font-medium mb-2">
                <Sparkles className="h-3.5 w-3.5" />
                Zero-Guilt Dependent Setup · Optional Discretionary Allowance
              </div>
              <input
                type="text"
                aria-label="Monthly Discretionary Allowance"
                value={allowance}
                onChange={(e) => setAllowance(e.target.value)}
                className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-4 py-2 text-sm font-mono-num focus:outline-none focus:border-[#5E9E7A]"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#C95D5D]/10 border border-[#C95D5D]/30 text-xs text-[#D97575]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 rounded-xl bg-[#5E9E7A] hover:bg-[#6FB08B] disabled:opacity-50 text-[#141311] font-semibold text-sm flex items-center justify-center gap-2 transition"
          >
            {submitting
              ? 'Syncing Space...'
              : mode === 'create'
                ? 'Launch TanDem Space'
                : 'Pair with Partner'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#2E2A24] flex items-center gap-2 text-xs text-[#A39B8F]">
          <ShieldCheck className="h-4 w-4 text-[#72B58F] shrink-0" />
          <span>Protected by Cloudflare Access Zero Trust &amp; Cloudflare D1 Ledger</span>
        </div>
      </div>
    </div>
  );
}
