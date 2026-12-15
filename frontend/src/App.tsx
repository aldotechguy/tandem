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
      <div className="min-h-screen bg-[#090D12] text-[#94A3B8] flex items-center justify-center text-sm">
        Connecting to TanDem Mission Control...
      </div>
    );
  }

  if (error || !user) {
    return (
      <div className="min-h-screen bg-[#090D12] text-[#F1F5F9] flex items-center justify-center p-6">
        <div className="max-w-md bg-[#111722] border border-red-500/30 rounded-2xl p-6 text-sm">
          <div className="font-semibold text-red-400 mb-1">Authentication Required</div>
          <p className="text-[#94A3B8]">{error || 'Please sign in via Cloudflare Access.'}</p>
        </div>
      </div>
    );
  }

  if (!bundle) {
    return <PairingOnboarding userEmail={user.email} onPaired={setBundle} />;
  }

  return <MissionControlShell bundle={bundle} />;
}
