import React from 'react';
import { PackageOpen, Play, Users } from 'lucide-react';
import { PlayerProfile } from '../game/types';

interface TitleScreenProps {
  profile: PlayerProfile;
  onlineRoomsCount: number;
  onlinePlayersCount: number;
  isMobile?: boolean;
  onStart: () => void;
  onOpenMultiplayer: () => void;
  onOpenInventory: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  profile,
  onlineRoomsCount,
  onlinePlayersCount,
  isMobile = false,
  onStart,
  onOpenMultiplayer,
  onOpenInventory,
}) => {
  const totalCases = Object.values(profile.cases).reduce((a, b) => a + b, 0);

  return (
    <div className="landscape-compact-pad fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8 lg:p-10 pointer-events-none">
      {/* Subtle directional scrim over left calm region so lockup stays ultra-crisp */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(100deg, rgba(11,15,21,0.88) 0%, rgba(11,15,21,0.62) 40%, rgba(11,15,21,0.14) 72%, rgba(11,15,21,0.28) 100%)',
        }}
      />

      {/* Top row: quiet unboxed economy summary */}
      <div className="relative z-10 flex items-center justify-between text-xs text-slate-300/90">
        <div className="flex items-center gap-3 font-medium">
          <span className="text-[#e6a94e] font-mono-num">{profile.credits.toLocaleString('ru-RU')} ₽</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span>Кейсов: <strong className="text-white font-mono-num">{totalCases}</strong></span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span>Скинов: <strong className="text-white font-mono-num">{profile.inventory.length}</strong></span>
        </div>
        <div className="flex items-center gap-2 text-slate-300">
          <span>Серверов: <strong className="text-white font-mono-num">{onlineRoomsCount}</strong></span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span>Онлайн: <strong className="text-white font-mono-num">{onlinePlayersCount}</strong></span>
        </div>
      </div>

      {/* Center-left hero lockup & actions */}
      <div className="relative z-10 max-w-xl pointer-events-auto">
        <div className="mb-2 sm:mb-4 flex items-center gap-3 sm:gap-4">
          <div className="w-14 h-14 sm:w-18 sm:h-18 lg:w-20 lg:h-20 rounded-xl overflow-hidden border-2 border-[#e6a94e]/85 shadow-[0_6px_26px_rgba(0,0,0,0.65)] shrink-0">
            <img
              src="/src/assets/images/game_icon_final_1798730191795.jpg"
              alt="Иконка STRIKEPOINT"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <div className="font-display font-extrabold text-4xl sm:text-5xl lg:text-6xl tracking-[0.06em] leading-none text-[#f8fafc] hud-text-shadow">
              STRIKE<span className="text-[#e6a94e]">POINT</span>
            </div>
            <div className="h-[2px] w-full bg-[#e6a94e]/75 mt-1.5" />
          </div>
        </div>

        <p className="text-xs sm:text-sm lg:text-base text-slate-200/90 max-w-md mb-3.5 sm:mb-6 leading-snug sm:leading-relaxed hud-text-shadow">
          Тактические матчи 5×5 в горизонтальном режиме на ПК и телефоне. Реалистичная баллистика, скины, кейсы и живой мультиплеер с ботами.
        </p>

        <div className="flex flex-row flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="flex items-center justify-center gap-2 px-6 sm:px-8 py-2.5 sm:py-3.5 bg-[#e6a94e] hover:bg-[#f0b963] text-[#0d1117] font-bold text-sm sm:text-base tracking-wide rounded-md transition-colors cursor-pointer whitespace-nowrap shadow-[0_6px_24px_rgba(230,169,78,0.28)]"
          >
            <Play className="w-4 h-4 fill-current" />
            Играть
          </button>

          <button
            type="button"
            onClick={onOpenMultiplayer}
            className="flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3.5 bg-[#161c24]/92 hover:bg-[#1f2834] text-slate-100 font-semibold text-xs sm:text-sm border border-white/15 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Users className="w-4 h-4 text-[#58a6ff]" />
            Серверы
          </button>

          <button
            type="button"
            onClick={onOpenInventory}
            className="flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3.5 bg-[#161c24]/92 hover:bg-[#1f2834] text-slate-100 font-semibold text-xs sm:text-sm border border-white/15 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <PackageOpen className="w-4 h-4 text-[#e6a94e]" />
            Инвентарь и кейсы
          </button>
        </div>
      </div>

      {/* Bottom single flat control hint line */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-300/85 hud-text-shadow">
        <div>
          {isMobile
            ? 'Левый стик Движение · Правая сторона Обзор · Кнопки Огонь / Прицел / Прыжок / Закупка'
            : 'WASD Движение · ЛКМ Огонь · ПКМ Прицел · B Закупка · R Перезарядка · F Осмотр · E Бомба · Tab Счёт'}
        </div>
        <div className="text-slate-400">Песчаный бастион · 5×5 · 16:9</div>
      </div>
    </div>
  );
};
