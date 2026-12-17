import { useState } from 'react';
import { Flame, Heart, Trophy, CheckCircle2 } from 'lucide-react';
import { api, type GamificationData, type KudosItem } from '../lib/api';
import { formatLocalDateTime } from '../lib/datetime';

interface Props {
  monthKey: string;
  gamification: GamificationData;
  kudos: KudosItem[];
  onRefresh: (toast?: string) => void;
}

const HIGH_FIVE_PRESETS = [
  'Teamwork!',
  'Bill Ninja!',
  'Thank you!',
  'Trail Legend!',
];

export function QuestsView({ monthKey, gamification, kudos, onRefresh }: Props) {
  const [chTitle, setChTitle] = useState('');
  const [chTarget, setChTarget] = useState('5');
  const [kudosMsg, setKudosMsg] = useState('');

  async function handleAddChallenge(e: React.FormEvent) {
    e.preventDefault();
    if (!chTitle.trim()) return;
    await api.createChallenge({
      title: chTitle.trim(),
      description: 'Co-Op Monthly Quest',
      rule_type: 'tx_count',
      target_value: Number(chTarget) || 5,
      xp_reward: 50,
      month_key: monthKey,
    });
    setChTitle('');
    onRefresh('New Co-Op Quest launched!');
  }

  async function sendQuickKudos(msg: string) {
    if (!msg.trim()) return;
    const res = await api.sendKudos({ message: msg.trim(), context_label: monthKey });
    setKudosMsg('');
    onRefresh(res.queued ? 'High-Five queued offline!' : 'High-Five sent!');
  }

  return (
    <div className="space-y-6">
      <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-[#D49A56] font-semibold uppercase tracking-wider">
            <Trophy className="h-4 w-4" />
            Trail Rank {gamification.rank}
          </div>
          <h2 className="text-xl font-bold">{gamification.title}</h2>
          <div className="text-xs text-[#A39B8F] font-mono-num">
            {gamification.xp_total} / {gamification.next_rank_xp} XP ({gamification.progress_pct}%)
          </div>
          <div className="h-2 w-64 max-w-full rounded-full bg-[#141311] overflow-hidden mt-2">
            <div
              className="h-full bg-[#5E9E7A]"
              style={{ width: `${gamification.progress_pct}%` }}
            />
          </div>
        </div>

        <div className="bg-[#24211D] border border-[#38332C] rounded-xl px-5 py-3 flex items-center gap-3">
          <Flame className="h-5 w-5 text-[#D49A56]" />
          <div>
            <div className="text-xs text-[#A39B8F]">Campfire Streak</div>
            <div className="text-lg font-bold font-mono-num">
              {gamification.active_streak_days} days
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold">Active Co-Op Quests ({monthKey})</h3>
          <div className="space-y-3">
            {gamification.challenges.length === 0 ? (
              <div className="text-xs text-[#A39B8F]">No quests yet. Create one below!</div>
            ) : (
              gamification.challenges.map((c) => (
                <div
                  key={c.id}
                  className="bg-[#24211D] border border-[#38332C] rounded-xl p-4 flex items-center justify-between"
                >
                  <div>
                    <div className="text-sm font-medium flex items-center gap-2">
                      {c.completed && <CheckCircle2 className="h-4 w-4 text-[#72B58F]" />}
                      {c.title}
                    </div>
                    <div className="text-xs text-[#A39B8F]">
                      {c.completed ? 'Completed' : 'In Progress'} · +{c.xp_reward} XP
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddChallenge} className="pt-2 flex gap-2">
            <input
              type="text"
              placeholder="e.g. Log 10 shared entries"
              value={chTitle}
              onChange={(e) => setChTitle(e.target.value)}
              className="flex-1 bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-xs"
            />
            <input
              type="number"
              min={1}
              value={chTarget}
              onChange={(e) => setChTarget(e.target.value)}
              className="w-16 bg-[#141311] border border-[#2E2A24] rounded-xl px-2 py-2.5 text-xs font-mono-num"
            />
            <button
              type="submit"
              className="px-3.5 py-2.5 rounded-xl bg-[#5E9E7A] text-[#141311] font-semibold text-xs"
            >
              Add
            </button>
          </form>
        </section>

        <section className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Heart className="h-4 w-4 text-[#D49A56]" />
            Partner High-Fives
          </h3>

          <div className="flex flex-wrap gap-2">
            {HIGH_FIVE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => sendQuickKudos(preset)}
                className="px-3 py-1.5 rounded-full bg-[#24211D] hover:bg-[#D49A56]/15 border border-[#38332C] hover:border-[#D49A56]/40 text-xs font-medium transition"
              >
                {preset}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuickKudos(kudosMsg);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              placeholder="Send appreciation to your partner..."
              value={kudosMsg}
              onChange={(e) => setKudosMsg(e.target.value)}
              className="flex-1 bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2.5 text-xs"
            />
            <button
              type="submit"
              className="px-3.5 py-2.5 rounded-xl bg-[#D49A56] text-[#141311] font-semibold text-xs"
            >
              High-Five
            </button>
          </form>

          <div className="space-y-2.5 max-h-64 overflow-y-auto">
            {kudos.map((k) => (
              <div key={k.id} className="bg-[#24211D] border border-[#38332C] rounded-xl p-3 text-xs">
                <div className="text-[#F4EFE6]">{k.message}</div>
                <div className="text-[#A39B8F] mt-1">{formatLocalDateTime(k.created_at)}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
