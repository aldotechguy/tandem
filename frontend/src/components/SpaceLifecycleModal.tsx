import { useState } from 'react';
import { Archive, Download, LogOut, Save, Trash2, X } from 'lucide-react';
import { api, type PoolRole, type Space, type SpaceBundle } from '../lib/api';
import { parseMajorToCents } from '../lib/currency';

interface Props {
  space: Space;
  poolRole: PoolRole;
  onClose: () => void;
  onSpaceUpdated: (bundle: SpaceBundle) => void;
  onSpaceLeftOrDeleted: (nextActiveSpaceId: string | null) => void;
}

export function SpaceLifecycleModal({
  space,
  poolRole,
  onClose,
  onSpaceUpdated,
  onSpaceLeftOrDeleted,
}: Props) {
  const [confirmName, setConfirmName] = useState('');
  const [confirmExit, setConfirmExit] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [spaceName, setSpaceName] = useState(space.name);
  const [poolTarget, setPoolTarget] = useState(() =>
    String(Math.round((space.monthly_pool_target_cents ?? 0) / 100)),
  );
  const [needsPct, setNeedsPct] = useState(String(space.needs_target_pct ?? 50));
  const [wantsPct, setWantsPct] = useState(String(space.wants_target_pct ?? 30));
  const [futurePct, setFuturePct] = useState(String(space.future_target_pct ?? 20));
  const [fxText, setFxText] = useState(() => {
    try {
      const parsed = JSON.parse(space.fx_rates_json || '{}') as Record<string, number>;
      return Object.entries(parsed)
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
    } catch {
      return '';
    }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);

  const isContributor = poolRole === 'contributor';
  const isClosed = space.status === 'closed';

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSettingsMsg(null);
    const n = Number(needsPct);
    const w = Number(wantsPct);
    const f = Number(futurePct);
    if (n + w + f !== 100) {
      setError('Target split percentages must sum to 100.');
      return;
    }
    const fx_rates: Record<string, number> = {};
    if (fxText.trim()) {
      for (const pair of fxText.split(',')) {
        const [code, val] = pair.split('=').map((s) => s.trim());
        const num = Number(val);
        if (code && Number.isFinite(num) && num > 0) {
          fx_rates[code.toUpperCase()] = num;
        }
      }
    }
    setBusy(true);
    try {
      const bundle = await api.updateSpaceSettings({
        name: spaceName.trim(),
        monthly_pool_target_cents: parseMajorToCents(poolTarget || '0'),
        needs_target_pct: n,
        wants_target_pct: w,
        future_target_pct: f,
        ...(Object.keys(fx_rates).length > 0 ? { fx_rates } : {}),
      });
      onSpaceUpdated(bundle);
      setSettingsMsg('Basecamp settings saved!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setBusy(false);
    }
  }

  async function handleExit() {
    setError(null);
    setBusy(true);
    try {
      const res = await api.exitSpace();
      onSpaceLeftOrDeleted(res.active_space_id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to exit Basecamp');
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseDown() {
    setError(null);
    setBusy(true);
    try {
      const bundle = await api.closeSpace();
      onSpaceUpdated(bundle);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to close Basecamp');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setError(null);
    setBusy(true);
    try {
      const res = await api.deleteSpace(confirmName.trim());
      onSpaceLeftOrDeleted(res.active_space_id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete Basecamp');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-6 space-y-5 my-8">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-base">Manage Basecamp</h3>
            <p className="text-xs text-[#A39B8F]">
              {space.name} · {space.member_count} {space.member_count === 1 ? 'member' : 'members'} ·{' '}
              {isClosed ? 'Closed (Read-Only)' : 'Active'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-[#A39B8F] hover:text-[#F4EFE6]">
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[#C95D5D]/10 border border-[#C95D5D]/30 text-xs text-[#D97575]">
            {error}
          </div>
        )}

        {settingsMsg && (
          <div className="p-3 rounded-xl bg-[#5E9E7A]/10 border border-[#5E9E7A]/30 text-xs text-[#72B58F]">
            {settingsMsg}
          </div>
        )}

        {/* Editable Space Settings (Contributors only, active spaces) */}
        {isContributor && !isClosed && (
          <form
            onSubmit={handleSaveSettings}
            className="p-4 rounded-xl bg-[#141311] border border-[#2E2A24] space-y-3 text-xs"
          >
            <div className="font-semibold text-sm flex items-center gap-2">
              <Save className="h-4 w-4 text-[#72B58F]" />
              Basecamp Settings
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[#A39B8F] mb-1">Basecamp Name</label>
                <input
                  aria-label="Basecamp name"
                  value={spaceName}
                  onChange={(e) => setSpaceName(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#1C1A17] border border-[#2E2A24]"
                />
              </div>
              <div>
                <label className="block text-[#A39B8F] mb-1">Monthly Pool Target</label>
                <input
                  aria-label="Monthly pool target"
                  value={poolTarget}
                  onChange={(e) => setPoolTarget(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#1C1A17] border border-[#2E2A24] font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[#A39B8F] mb-1">Needs %</label>
                <input
                  type="number"
                  value={needsPct}
                  onChange={(e) => setNeedsPct(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#1C1A17] border border-[#2E2A24] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[#A39B8F] mb-1">Wants %</label>
                <input
                  type="number"
                  value={wantsPct}
                  onChange={(e) => setWantsPct(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#1C1A17] border border-[#2E2A24] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[#A39B8F] mb-1">Future %</label>
                <input
                  type="number"
                  value={futurePct}
                  onChange={(e) => setFuturePct(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#1C1A17] border border-[#2E2A24] font-mono-num"
                />
              </div>
            </div>
            <div>
              <label className="block text-[#A39B8F] mb-1">FX Rates (e.g. USD=1600, GBP=2000)</label>
              <input
                aria-label="FX rates"
                value={fxText}
                onChange={(e) => setFxText(e.target.value)}
                placeholder="USD=1600, GBP=2000"
                className="w-full px-2.5 py-2 rounded-lg bg-[#1C1A17] border border-[#2E2A24] font-mono-num"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-3.5 py-2 rounded-xl bg-[#5E9E7A] text-[#141311] font-semibold"
            >
              Save Settings
            </button>
          </form>
        )}

        {/* Exit Basecamp */}
        <div className="p-4 rounded-xl bg-[#141311] border border-[#2E2A24] space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <LogOut className="h-4 w-4 text-[#D49A56]" />
            Exit this Basecamp
          </div>
          <p className="text-xs text-[#A39B8F]">
            {space.member_count > 1
              ? 'Leave this Basecamp while keeping it active for your partner. Your other Basecamps remain untouched.'
              : 'You are the only member left. Exiting will also clean up this empty Basecamp.'}
          </p>
          {!confirmExit ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmExit(true)}
              className="px-3.5 py-2 rounded-xl bg-[#24211D] border border-[#38332C] text-xs font-medium hover:border-[#D49A56]/50"
            >
              Exit Basecamp
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleExit}
                className="px-3.5 py-2 rounded-xl bg-[#D49A56] text-[#141311] text-xs font-semibold"
              >
                {busy ? 'Exiting...' : 'Confirm Exit'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="px-3 py-2 text-xs text-[#A39B8F]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {/* Close Down (Contributors only) */}
        {isContributor && !isClosed && (
          <div className="p-4 rounded-xl bg-[#141311] border border-[#2E2A24] space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Archive className="h-4 w-4 text-sky-400" />
              Close Down Basecamp (Read-Only)
            </div>
            <p className="text-xs text-[#A39B8F]">
              Freeze all new logs and edits while preserving history and CSV exports for both
              partners.
            </p>
            {!confirmClose ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmClose(true)}
                className="px-3.5 py-2 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-medium"
              >
                Close Down Space
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCloseDown}
                  className="px-3.5 py-2 rounded-xl bg-sky-500 text-[#141311] text-xs font-semibold"
                >
                  {busy ? 'Closing...' : 'Confirm Close Down'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClose(false)}
                  className="px-3 py-2 text-xs text-[#A39B8F]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}

        {/* Delete Permanently (Contributors only) */}
        {isContributor && (
          <div className="p-4 rounded-xl bg-[#C95D5D]/5 border border-[#C95D5D]/30 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#D97575]">
                <Trash2 className="h-4 w-4" />
                Delete Basecamp Permanently
              </div>
              <a
                href="/api/transactions/export.csv"
                className="inline-flex items-center gap-1 text-[11px] text-[#72B58F] hover:underline"
              >
                <Download className="h-3 w-3" />
                Backup CSV
              </a>
            </div>
            <p className="text-xs text-[#A39B8F]">
              Permanently wipes this Basecamp&apos;s packs, bills, chests, bosses, expeditions, and
              ledger history. Type <span className="text-[#F4EFE6] font-semibold">{space.name}</span>{' '}
              to confirm.
            </p>
            <input
              aria-label="Confirm space name"
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              placeholder={space.name}
              className="w-full px-3 py-2 rounded-xl bg-[#141311] border border-[#2E2A24] text-sm focus:outline-none focus:border-[#C95D5D]"
            />
            <button
              type="button"
              disabled={busy || confirmName.trim() !== space.name}
              onClick={handleDelete}
              className="w-full py-2.5 rounded-xl bg-[#C95D5D] disabled:opacity-40 text-white text-xs font-semibold"
            >
              {busy ? 'Deleting...' : 'Delete Permanently'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
