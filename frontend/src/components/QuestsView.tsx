import { useState } from 'react';
import { Flame, Heart, Trophy, CheckCircle2 } from 'lucide-react';
import { api, type GamificationData, type KudosItem } from '../lib/api';

interface Props {
  monthKey: string;
  gamification: GamificationData;
  kudos: KudosItem[];
  onRefresh: () => void;
}

export function QuestsView({ monthKey, gamification, kudos, onRefresh }: Props) {
  const [chTitle, setChTitle] = useState('');
  const [chTarget, setChTarget] = useState('5');
  const [kudosMsg, setKudosMsg] = useState('');

  async function handleAddChallenge(e: React.FormEvent) {
    e.preventDefault();
    if (!chTitle.trim()) return;
    await api.createChallenge({
      title: chTitle.trim(),
      description: 'Co-Op Monthly Mission',
      rule_type: 'tx_count',
      target_value: Number(chTarget) || 5,
      xp_reward: 50,
      month_key: monthKey,
    });
    setChTitle('');
    onRefresh();
  }

  async function handleSendKudos(e: React.FormEvent) {
    e.preventDefault();
    if (!kudosMsg.trim()) return;
    await api.sendKudos({ message: kudosMsg.trim(), context_label: monthKey });
    setKudosMsg('');
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-emerald-400 font-semibold uppercase tracking-wider">
            <Trophy className="h-4 w-4" />
            Couple Mastery Rank {gamification.rank}
          </div>
          <h2 className="text-xl font-bold">{gamification.title}</h2>
          <div className="text-xs text-[#94A3B8] font-mono-num">
            {gamification.xp_total} / {gamification.next_rank_xp} XP ({gamification.progress_pct}%)
          </div>
          <div className="h-2 w-64 max-w-full rounded-full bg-[#090D12] overflow-hidden mt-2">
            <div className="h-full bg-emerald-500" style={{ width: `${gamification.progress_pct}%` }} />
          </div>
        </div>

        <div className="bg-[#17202E] border border-[#1F2A3A] rounded-xl px-5 py-3 flex items-center gap-3">
          <Flame className="h-5 w-5 text-amber-400" />
          <div>
            <div className="text-xs text-[#94A3B8]">Discipline Streak</div>
            <div className="text-lg font-bold font-mono-num">
              {gamification.active_streak_days} days
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold">Active Co-Op Challenges ({monthKey})</h3>
          <div className="space-y-3">
            {gamification.challenges.length === 0 ? (
              <div className="text-xs text-[#94A3B8]">No challenges yet. Create one below!</div>
            ) : (
              gamification.challenges.map((c) => (
                <div
                  key={c.id}
                  className="bg-[#17202E] border border-[#1F2A3A] rounded-xl p-4 flex items-center justify-between"
                >
                  <div>
                    <div className="text-sm font-medium flex items-center gap-2">
                      {c.completed && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                      {c.title}
                    </div>
                    <div className="text-xs text-[#94A3B8]">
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
              className="flex-1 bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs"
            />
            <input
              type="number"
              min={1}
              value={chTarget}
              onChange={(e) => setChTarget(e.target.value)}
              className="w-16 bg-[#090D12] border border-[#1F2A3A] rounded-xl px-2 py-2 text-xs font-mono-num"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-emerald-500 text-[#090D12] font-semibold text-xs"
            >
              Add
            </button>
          </form>
        </section>

        <section className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Heart className="h-4 w-4 text-emerald-400" />
            Partner Kudos Feed
          </h3>
          <form onSubmit={handleSendKudos} className="flex gap-2">
            <input
              type="text"
              placeholder="Send appreciation to your partner..."
              value={kudosMsg}
              onChange={(e) => setKudosMsg(e.target.value)}
              className="flex-1 bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-emerald-500 text-[#090D12] font-semibold text-xs"
            >
              Send Kudos
            </button>
          </form>

          <div className="space-y-2.5 max-h-64 overflow-y-auto">
            {kudos.map((k) => (
              <div key={k.id} className="bg-[#17202E] border border-[#1F2A3A] rounded-xl p-3 text-xs">
                <div className="text-[#F1F5F9]">{k.message}</div>
                <div className="text-[#94A3B8] mt-1">{k.created_at.slice(0, 10)}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
