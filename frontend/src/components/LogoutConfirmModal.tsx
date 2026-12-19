import { useState } from 'react';
import { LogOut, RefreshCw, AlertTriangle, X } from 'lucide-react';
import { syncOfflineOutbox } from '../lib/api';
import { ACCESS_LOGOUT_PATH, clearLocalSessionData } from '../lib/offline';

interface Props {
  pendingCount: number;
  onClose: () => void;
  onLogoutRedirect?: (url: string) => void;
}

export function LogoutConfirmModal({ pendingCount, onClose, onLogoutRedirect }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function finishLogout() {
    clearLocalSessionData();
    if (onLogoutRedirect) {
      onLogoutRedirect(ACCESS_LOGOUT_PATH);
    } else if (typeof window !== 'undefined') {
      window.location.assign(ACCESS_LOGOUT_PATH);
    }
  }

  async function handleSyncAndLogout() {
    setError(null);
    setBusy(true);
    try {
      const res = await syncOfflineOutbox();
      if (res.remaining > 0) {
        setError(
          `Could not sync ${res.remaining} offline ${res.remaining === 1 ? 'entry' : 'entries'}. Check your connection or discard them to log out.`,
        );
        return;
      }
      finishLogout();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#D49A56]" />
            <h3 className="font-semibold text-base">Pending Offline Entries</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close logout confirmation"
            className="text-[#A39B8F] hover:text-[#F4EFE6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-[#A39B8F]">
          You have{' '}
          <span className="text-[#F4EFE6] font-semibold">
            {pendingCount} unsynced offline {pendingCount === 1 ? 'entry' : 'entries'}
          </span>
          . Logging out clears local browser cache so another user cannot view your data.
        </p>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-[#C95D5D]/10 border border-[#C95D5D]/30 text-xs text-[#D97575]"
          >
            {error}
          </div>
        )}

        <div className="space-y-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={handleSyncAndLogout}
            className="w-full py-2.5 px-4 rounded-xl bg-[#5E9E7A] hover:bg-[#6FB08B] disabled:opacity-50 text-[#141311] text-xs font-semibold flex items-center justify-center gap-2"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            {busy ? 'Syncing...' : 'Sync & Log Out'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={finishLogout}
            className="w-full py-2.5 px-4 rounded-xl bg-[#C95D5D]/15 border border-[#C95D5D]/40 text-[#D97575] text-xs font-semibold flex items-center justify-center gap-2"
          >
            <LogOut className="h-3.5 w-3.5" />
            Discard &amp; Log Out
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="w-full py-2 text-xs text-[#A39B8F] hover:text-[#F4EFE6]"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
