import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'tandem:install-banner-dismissed';

export function InstallPromptBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (dismissed || typeof window === 'undefined') return;
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      // @ts-expect-error Safari standalone flag
      Boolean(window.navigator.standalone);
    if (isStandalone) return;

    const ua = window.navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua) && !/crios|fxios/.test(ua);
    if (isIos) {
      setShowIosHint(true);
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, [dismissed]);

  if (dismissed || (!deferredPrompt && !showIosHint)) return null;

  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }

  async function handleInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      dismiss();
    }
    setDeferredPrompt(null);
  }

  return (
    <div className="mb-4 p-3 rounded-2xl bg-[#1C1A17] border border-[#D49A56]/30 flex items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2.5 min-w-0">
        <Download className="h-4 w-4 text-[#D49A56] shrink-0" />
        <span className="text-[#F4EFE6]">
          {deferredPrompt
            ? 'Install TanDem for offline access & daily push reminders.'
            : 'On iPhone: tap Share → Add to Home Screen to enable daily push reminders.'}
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {deferredPrompt && (
          <button
            type="button"
            onClick={handleInstall}
            className="px-2.5 py-1.5 rounded-lg bg-[#D49A56] text-[#141311] font-semibold"
          >
            Install
          </button>
        )}
        <button
          type="button"
          aria-label="Dismiss install prompt"
          onClick={dismiss}
          className="p-1 text-[#A39B8F] hover:text-[#F4EFE6]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
