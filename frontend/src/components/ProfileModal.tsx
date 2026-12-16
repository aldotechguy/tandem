import { useState } from 'react';
import { Palette, X } from 'lucide-react';
import { api, type GenderTheme, type Member, type PoolRole, type UserProfile } from '../lib/api';
import { parseMajorToCents, type CurrencyCode } from '../lib/currency';

interface Props {
  user: UserProfile;
  member?: Member;
  currency: CurrencyCode;
  onClose: () => void;
  onSaved: (updatedUser: UserProfile) => void;
}

export const THEME_OPTIONS: Array<{
  id: GenderTheme;
  label: string;
  subtitle: string;
  swatches: [string, string, string];
}> = [
  {
    id: 'masculine',
    label: 'Masculine',
    subtitle: 'Space Grotesk · Graphite & Sage-Steel',
    swatches: ['#121316', '#4E9A7B', '#C88A4B'],
  },
  {
    id: 'feminine',
    label: 'Feminine',
    subtitle: 'Cormorant · Velvet Plum & Rose-Gold',
    swatches: ['#161116', '#D48996', '#D9B382'],
  },
  {
    id: 'neutral',
    label: 'Neutral',
    subtitle: 'Fraunces · Warm Espresso & Sage',
    swatches: ['#141311', '#5E9E7A', '#D49A56'],
  },
];

export function ProfileModal({ user, member, currency, onClose, onSaved }: Props) {
  const [displayName, setDisplayName] = useState(user.display_name);
  const [theme, setTheme] = useState<GenderTheme>(user.gender_theme ?? 'neutral');
  const [poolRole, setPoolRole] = useState<PoolRole>(member?.pool_role ?? 'contributor');
  const [targetMajor, setTargetMajor] = useState(() =>
    String(Math.round((member?.monthly_contribution_target_cents ?? 0) / 100)),
  );
  const [allowanceMajor, setAllowanceMajor] = useState(() =>
    String(Math.round((member?.monthly_allowance_cents ?? 0) / 100)),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function previewTheme(next: GenderTheme) {
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await api.updateProfile({
        display_name: displayName.trim(),
        gender_theme: theme,
        pool_role: poolRole,
        monthly_contribution_target_cents:
          poolRole === 'contributor' ? parseMajorToCents(targetMajor) : 0,
        monthly_allowance_cents:
          poolRole === 'dependent' ? parseMajorToCents(allowanceMajor) : 0,
      });
      document.documentElement.setAttribute('data-theme', res.user.gender_theme ?? theme);
      onSaved(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center sm:p-4">
      <div className="w-full sm:max-w-lg bg-[#1C1A17] border-t sm:border border-[#2E2A24] rounded-t-3xl sm:rounded-2xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-[#D49A56]" />
            <h2 className="text-lg font-bold">Profile &amp; Personal Look</h2>
          </div>
          <button
            type="button"
            aria-label="Close profile"
            onClick={() => {
              document.documentElement.setAttribute('data-theme', user.gender_theme ?? 'neutral');
              onClose();
            }}
            className="p-2 text-[#A39B8F] hover:text-[#F4EFE6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">Display Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-[#A39B8F] mb-2">
              Your Personal Look (Fonts &amp; Colors)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {THEME_OPTIONS.map((opt) => {
                const active = theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => previewTheme(opt.id)}
                    className={`p-3 rounded-xl border text-left transition ${
                      active
                        ? 'bg-[#24211D] border-[#5E9E7A] text-[#F4EFE6]'
                        : 'bg-[#141311] border-[#2E2A24] text-[#A39B8F]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-2">
                      {opt.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="h-3.5 w-3.5 rounded-full border border-white/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="text-[10px] text-[#A39B8F] mt-0.5 leading-snug">
                      {opt.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {member && (
            <div className="space-y-3 pt-2 border-t border-[#2E2A24]">
              <label className="block text-xs text-[#A39B8F]">Pool Role</label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPoolRole('contributor')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold ${
                    poolRole === 'contributor'
                      ? 'bg-[#24211D] border-[#5E9E7A] text-[#F4EFE6]'
                      : 'bg-[#141311] border-[#2E2A24] text-[#A39B8F]'
                  }`}
                >
                  Contributor
                </button>
                <button
                  type="button"
                  onClick={() => setPoolRole('dependent')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold ${
                    poolRole === 'dependent'
                      ? 'bg-[#24211D] border-[#5E9E7A] text-[#F4EFE6]'
                      : 'bg-[#141311] border-[#2E2A24] text-[#A39B8F]'
                  }`}
                >
                  Dependent Partner
                </button>
              </div>

              {poolRole === 'contributor' ? (
                <div>
                  <label className="block text-xs text-[#A39B8F] mb-1">
                    Monthly Pool Target ({currency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={targetMajor}
                    onChange={(e) => setTargetMajor(e.target.value)}
                    className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3.5 py-2.5 text-sm font-mono-num"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs text-[#A39B8F] mb-1">
                    Monthly Discretionary Allowance ({currency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={allowanceMajor}
                    onChange={(e) => setAllowanceMajor(e.target.value)}
                    className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3.5 py-2.5 text-sm font-mono-num"
                  />
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-[#C95D5D]/10 border border-[#C95D5D]/30 text-xs text-[#D97575]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-xl bg-[#5E9E7A] text-[#141311] font-bold text-sm"
          >
            {saving ? 'Saving Profile...' : 'Save Profile & Look'}
          </button>
        </form>
      </div>
    </div>
  );
}
