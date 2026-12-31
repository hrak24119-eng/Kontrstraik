import React from 'react';
import { PackageOpen, Play, RotateCcw, Users } from 'lucide-react';
import { Team } from '../game/types';

interface PauseModalProps {
  isOnline: boolean;
  roomCode?: string | null;
  team: Team;
  onResume: () => void;
  onOpenInventory: () => void;
  onOpenMultiplayer: () => void;
  onSwitchTeam: (team: Team) => void;
  onLeaveToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  isOnline,
  roomCode,
  team,
  onResume,
  onOpenInventory,
  onOpenMultiplayer,
  onSwitchTeam,
  onLeaveToTitle,
}) => (
  <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#070a0f]/78">
    <div className="w-full max-w-sm bg-[#11161e] border border-white/15 rounded-lg p-6 shadow-2xl space-y-4">
      <div className="text-center">
        <h2 className="font-display font-bold text-3xl text-white">Пауза</h2>
        <p className="text-xs text-slate-400 mt-1">
          {isOnline ? 'Сетевой матч' : 'Локальный матч 5×5'} · Команда {team}
          {roomCode ? ` · Код: ${roomCode}` : ''}
        </p>
      </div>

      <div className="space-y-2.5">
        <button
          type="button"
          onClick={onResume}
          className="w-full flex items-center justify-center gap-2 py-3 rounded bg-[#e6a94e] hover:bg-[#f0b963] text-[#0d1117] font-bold text-sm cursor-pointer"
        >
          <Play className="w-4 h-4 fill-current" />
          Продолжить
        </button>

        <button
          type="button"
          onClick={() => onSwitchTeam(team === 'CT' ? 'T' : 'CT')}
          className="w-full py-2.5 rounded bg-[#18212e] hover:bg-[#212e40] border border-white/12 text-sm font-semibold text-slate-100 cursor-pointer"
        >
          Перейти за {team === 'CT' ? 'Атаку (T)' : 'Спецназ (CT)'}
        </button>

        <button
          type="button"
          onClick={onOpenInventory}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded bg-[#18212e] hover:bg-[#212e40] border border-white/12 text-sm font-semibold text-slate-100 cursor-pointer"
        >
          <PackageOpen className="w-4 h-4 text-[#e6a94e]" />
          Инвентарь и кейсы
        </button>

        <button
          type="button"
          onClick={onOpenMultiplayer}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded bg-[#18212e] hover:bg-[#212e40] border border-white/12 text-sm font-semibold text-slate-100 cursor-pointer"
        >
          <Users className="w-4 h-4 text-[#58a6ff]" />
          Серверы 5×5
        </button>

        <button
          type="button"
          onClick={onLeaveToTitle}
          className="w-full py-2.5 rounded bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
        >
          Выйти в главное меню
        </button>
      </div>
    </div>
  </div>
);

interface MatchEndModalProps {
  won: boolean;
  scoreCT: number;
  scoreT: number;
  kills: number;
  deaths: number;
  headshots: number;
  rewardCredits: number;
  onPlayAgain: () => void;
  onOpenInventory: () => void;
}

export const MatchEndModal: React.FC<MatchEndModalProps> = ({
  won,
  scoreCT,
  scoreT,
  kills,
  deaths,
  headshots,
  rewardCredits,
  onPlayAgain,
  onOpenInventory,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#070a0f]/86">
    <div className="w-full max-w-md bg-[#11161e] border border-white/15 rounded-lg p-7 shadow-2xl text-center space-y-5">
      <div>
        <div
          className={`font-display font-extrabold text-5xl tracking-wide ${
            won ? 'text-[#e6a94e]' : 'text-red-400'
          }`}
        >
          {won ? 'Победа' : 'Поражение'}
        </div>
        <div className="font-mono-num text-xl mt-1 text-slate-200">
          <span className="text-[#58a6ff]">{scoreCT}</span> :{' '}
          <span className="text-[#f0a342]">{scoreT}</span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2.5 py-3 border-y border-white/10">
        <div>
          <div className="text-[11px] text-slate-400">Убийств</div>
          <div className="font-mono-num text-2xl font-bold text-white">{kills}</div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Смертей</div>
          <div className="font-mono-num text-2xl font-bold text-white">{deaths}</div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Хэдшоты</div>
          <div className="font-mono-num text-2xl font-bold text-[#e6a94e]">{headshots}</div>
        </div>
      </div>

      <div className="text-sm text-slate-300">
        Награда за матч: <strong className="font-mono-num text-[#e6a94e]">+{rewardCredits} ₽</strong>
        {won ? ' и 1 Кейс «Пески»!' : ''}
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <button
          type="button"
          data-start="true"
          onClick={onPlayAgain}
          className="flex-1 flex items-center justify-center gap-2 py-3 rounded bg-[#e6a94e] hover:bg-[#f0b963] text-[#0d1117] font-bold text-sm cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          Сыграть ещё
        </button>
        <button
          type="button"
          onClick={onOpenInventory}
          className="flex-1 flex items-center justify-center gap-2 py-3 rounded bg-[#18212e] hover:bg-[#212e40] border border-white/12 text-white font-semibold text-sm cursor-pointer"
        >
          <PackageOpen className="w-4 h-4 text-[#e6a94e]" />
          Кейсы
        </button>
      </div>
    </div>
  </div>
);
