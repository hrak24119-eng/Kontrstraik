import React from 'react';
import { HudSnapshot } from '../game/engine';
import { ActorState } from '../game/types';

interface ScoreboardProps {
  hud: HudSnapshot;
}

const TeamTable: React.FC<{
  title: string;
  score: number;
  accent: string;
  players: ActorState[];
  localId: string;
}> = ({ title, score, accent, players, localId }) => (
  <div>
    <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-white/12">
      <span className="font-display font-bold text-lg" style={{ color: accent }}>
        {title}
      </span>
      <span className="font-display font-bold text-2xl tabular-nums" style={{ color: accent }}>
        {score}
      </span>
    </div>
    <table className="w-full text-xs">
      <thead>
        <tr className="text-slate-400 text-left">
          <th className="py-1 font-medium">Игрок</th>
          <th className="py-1 font-medium text-right w-10">У</th>
          <th className="py-1 font-medium text-right w-10">С</th>
          <th className="py-1 font-medium text-right w-12">ХШ</th>
          <th className="py-1 font-medium text-right w-16">$</th>
          <th className="py-1 font-medium text-right w-12">Пинг</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-white/6">
        {players.map((a) => (
          <tr
            key={a.id}
            className={`${a.id === localId ? 'bg-white/10 text-white font-semibold' : 'text-slate-200'} ${
              !a.alive ? 'opacity-50' : ''
            }`}
          >
            <td className="py-1.5 pr-2 truncate max-w-[160px]">
              {a.name}
              {!a.alive && <span className="ml-1.5 text-[10px] text-slate-400">(выбыл)</span>}
            </td>
            <td className="py-1.5 text-right font-mono-num">{a.kills}</td>
            <td className="py-1.5 text-right font-mono-num">{a.deaths}</td>
            <td className="py-1.5 text-right font-mono-num">{a.headshots}</td>
            <td className="py-1.5 text-right font-mono-num text-[#86efac]">${a.money}</td>
            <td className="py-1.5 text-right font-mono-num text-slate-400">
              {a.isBot ? 'БОТ' : `${a.ping}`}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const Scoreboard: React.FC<ScoreboardProps> = ({ hud }) => {
  const ct = hud.actors.filter((a) => a.team === 'CT').sort((a, b) => b.kills - a.kills);
  const t = hud.actors.filter((a) => a.team === 'T').sort((a, b) => b.kills - a.kills);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 pointer-events-none">
      <div className="w-full max-w-3xl bg-[#0d1117]/94 border border-white/18 rounded-lg p-5 shadow-2xl space-y-5">
        <div className="flex items-center justify-between text-xs text-slate-400 border-b border-white/10 pb-2.5">
          <span className="font-semibold text-slate-200">{hud.roomName}</span>
          <span>Раунд {hud.round} · {hud.isOnline ? 'Онлайн (WebSocket)' : 'Локальный матч'}</span>
        </div>
        <TeamTable
          title="Спецназ (CT)"
          score={hud.scoreCT}
          accent="#58a6ff"
          players={ct}
          localId={hud.player.id}
        />
        <TeamTable
          title="Атака (T)"
          score={hud.scoreT}
          accent="#f0a342"
          players={t}
          localId={hud.player.id}
        />
      </div>
    </div>
  );
};
