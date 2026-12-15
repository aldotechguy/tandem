import { useEffect, useState } from 'react';
import { api, type SpaceBundle, type UserProfile } from './lib/api';
import { PairingOnboarding } from './components/PairingOnboarding';
import { MissionControlShell } from './components/MissionControlShell';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bundle, setBundle] = useState<SpaceBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const me = await api.getMe();
        if (!active) return;
        setUser(me);
        document.documentElement.setAttribute('data-theme', me.gender_theme ?? 'neutral');
        if (me.active_space_id) {
          const current = await api.getCurrentSpace();
          if (active) setBundle(current);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to connect');
      } finally {
        if (active) setLoading(false);
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#141311] text-[#A39B8F] flex items-center justify-center text-sm">
        Connecting to TanDem...
      </div>
    );
  }

  if (error || !user) {
    return (
      <div className="min-h-screen bg-[#141311] text-[#F4EFE6] flex items-center justify-center p-6">
        <div className="max-w-md bg-[#1C1A17] border border-[#C95D5D]/30 rounded-2xl p-6 text-sm">
          <div className="font-semibold text-[#D97575] mb-1">Authentication Required</div>
          <p className="text-[#A39B8F]">{error || 'Please sign in via Cloudflare Access.'}</p>
        </div>
      </div>
    );
  }

  if (!bundle) {
    return <PairingOnboarding userEmail={user.email} onPaired={setBundle} />;
  }

  return (
    <MissionControlShell
      user={user}
      bundle={bundle}
      onUserUpdated={(updated) => setUser(updated)}
    />
  );
}
