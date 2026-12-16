import { useCallback, useEffect, useState } from 'react';
import { api, type SpaceBundle, type UserProfile, type UserSpaceItem } from './lib/api';
import { PairingOnboarding } from './components/PairingOnboarding';
import { MissionControlShell } from './components/MissionControlShell';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [spaces, setSpaces] = useState<UserSpaceItem[]>([]);
  const [bundle, setBundle] = useState<SpaceBundle | null>(null);
  const [creatingAnotherSpace, setCreatingAnotherSpace] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reloadSession = useCallback(async () => {
    const me = await api.getMe();
    setUser(me);
    setSpaces(me.spaces ?? []);
    document.documentElement.setAttribute('data-theme', me.gender_theme ?? 'neutral');
    if (me.active_space_id) {
      const current = await api.getCurrentSpace();
      setBundle(current);
    } else {
      setBundle(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const me = await api.getMe();
        if (!active) return;
        setUser(me);
        setSpaces(me.spaces ?? []);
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

  async function handleSwitchSpace(spaceId: string) {
    const nextBundle = await api.activateSpace(spaceId);
    setBundle(nextBundle);
    const listRes = await api.getSpaces();
    setSpaces(listRes.spaces);
  }

  async function handleSpaceLeftOrDeleted(nextActiveSpaceId: string | null) {
    if (nextActiveSpaceId) {
      await reloadSession();
    } else {
      setBundle(null);
      setSpaces([]);
    }
  }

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

  if (!bundle || creatingAnotherSpace) {
    return (
      <PairingOnboarding
        userEmail={user.email}
        user={user}
        onUserUpdated={(updated) => setUser(updated)}
        onCancel={bundle ? () => setCreatingAnotherSpace(false) : undefined}
        onPaired={async (newBundle) => {
          setBundle(newBundle);
          setCreatingAnotherSpace(false);
          const listRes = await api.getSpaces();
          setSpaces(listRes.spaces);
        }}
      />
    );
  }

  return (
    <MissionControlShell
      user={user}
      bundle={bundle}
      spaces={spaces}
      onUserUpdated={(updated) => setUser(updated)}
      onSwitchSpace={handleSwitchSpace}
      onOpenNewSpace={() => setCreatingAnotherSpace(true)}
      onSpaceUpdated={async (updatedBundle) => {
        setBundle(updatedBundle);
        const listRes = await api.getSpaces();
        setSpaces(listRes.spaces);
      }}
      onSpaceLeftOrDeleted={handleSpaceLeftOrDeleted}
    />
  );
}
