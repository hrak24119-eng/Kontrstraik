import React, { useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  Pause,
  Shield,
  ShoppingCart,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HudSnapshot } from '../game/engine';
import { BOMB_SITES, MAP_BOXES, MAP_HALF_SIZE } from '../game/mapData';
import { CrosshairSettings } from '../game/types';
import { GRENADES, WEAPONS } from '../game/weapons';

interface GameHudProps {
  hud: HudSnapshot;
  crosshair: CrosshairSettings;
  muted: boolean;
  showTouchToggle: boolean;
  touchActive: boolean;
  onToggleMute: () => void;
  onOpenBuy: () => void;
  onPause: () => void;
  onToggleTouch: () => void;
  onSwitchSlot: (slot: 1 | 2 | 3) => void;
  onThrowGrenade: (type: 'he' | 'flash' | 'smoke') => void;
  onSpectateCycle: (dir: 1 | -1) => void;
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  crosshair,
  muted,
  touchActive,
  onToggleMute,
  onOpenBuy,
  onPause,
  onToggleTouch,
  onSwitchSlot,
  onThrowGrenade,
  onSpectateCycle,
}) => {
  const radarRef = useRef<HTMLCanvasElement | null>(null);
  const p = hud.player;
  const activeDef = WEAPONS[p.activeWeapon];

  const aliveCT = hud.actors.filter((a) => a.team === 'CT' && a.alive).length;
  const aliveT = hud.actors.filter((a) => a.team === 'T' && a.alive).length;

  // Draw crisp real-geometry radar minimap
  useEffect(() => {
    const c = radarRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const size = c.width;
    const scale = size / (MAP_HALF_SIZE * 2);

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(13, 17, 23, 0.84)';
    ctx.fillRect(0, 0, size, size);

    // Subtle desert floor tint inside walls
    ctx.fillStyle = 'rgba(196, 165, 118, 0.16)';
    ctx.fillRect(3, 3, size - 6, size - 6);

    const toX = (x: number) => (x + MAP_HALF_SIZE) * scale;
    const toY = (z: number) => (z + MAP_HALF_SIZE) * scale;

    // Draw real map boxes
    for (const box of MAP_BOXES) {
      ctx.fillStyle =
        box.kind === 'crate'
          ? 'rgba(180, 128, 68, 0.72)'
          : box.kind === 'platform'
            ? 'rgba(198, 174, 134, 0.28)'
            : 'rgba(205, 188, 160, 0.48)';
      ctx.fillRect(
        toX(box.x - box.w / 2),
        toY(box.z - box.d / 2),
        Math.max(1.5, box.w * scale),
        Math.max(1.5, box.d * scale)
      );
    }

    // Bomb sites A / B
    ctx.font = '700 10px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const site of BOMB_SITES) {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(toX(site.x), toY(site.z), site.radius * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fca5a5';
      ctx.fillText(site.id, toX(site.x), toY(site.z));
    }

    // Bomb position
    if (hud.bomb.status === 'planted' || hud.bomb.status === 'dropped') {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(toX(hud.bomb.x), toY(hud.bomb.z), 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw teammates & nearby spotted enemies
    for (const a of hud.actors) {
      if (!a.alive || a.id === p.id) continue;
      const isMate = a.team === p.team;
      const dist = Math.hypot(a.x - p.x, a.z - p.z);
      if (!isMate && dist > 26 && Date.now() - a.lastShotAt > 1800) continue;

      ctx.fillStyle = isMate ? '#58a6ff' : '#ef4444';
      ctx.beginPath();
      ctx.arc(toX(a.x), toY(a.z), 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Local player arrow
    const px = toX(p.x);
    const py = toY(p.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-p.yaw);
    ctx.fillStyle = '#e6a94e';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(3.5, 4);
    ctx.lineTo(-3.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [hud.actors, hud.bomb, p.id, p.team, p.x, p.z, p.yaw]);

  const gap = crosshair.dynamic ? crosshair.gap + hud.spreadPx : crosshair.gap;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Flashbang white blind */}
      {hud.flashBlind > 0.02 && (
        <div
          className="fixed inset-0 bg-white pointer-events-none"
          style={{ opacity: Math.min(1, hud.flashBlind * 0.96) }}
        />
      )}

      {/* Damage vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 110px rgba(220,38,38,${Math.min(0.72, hud.damageFlash)})`,
          }}
        />
      )}

      {/* Sniper dual-zoom scope overlay */}
      {hud.scopeLevel > 0 && activeDef.hasScope && (
        <div className="fixed inset-0 z-10 pointer-events-none">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, transparent 34%, rgba(0,0,0,0.98) 34.4%)',
            }}
          />
          <div className="absolute left-0 right-0 top-1/2 h-[1px] bg-black/90" />
          <div className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-black/90" />
          <div className="absolute left-1/2 top-1/2 w-1.5 h-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
        </div>
      )}

      {/* Dynamic CS-style Crosshair (high contrast outline against desert sky & sandstone) */}
      {hud.scopeLevel === 0 && p.alive && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-20">
          {hud.adsActive && !activeDef.hasScope && p.activeWeapon !== 'knife' ? (
            // Precision surgical center dot when aiming down sights
            <div
              className="rounded-full"
              style={{
                backgroundColor: crosshair.color,
                width: Math.max(4, crosshair.thickness + 2),
                height: Math.max(4, crosshair.thickness + 2),
                boxShadow: '0 0 0 1px rgba(0,0,0,0.92), 0 0 6px rgba(0,0,0,0.65)',
              }}
            />
          ) : (
            <>
              <div
                className="absolute"
                style={{
                  backgroundColor: crosshair.color,
                  width: crosshair.thickness,
                  height: crosshair.size,
                  left: -crosshair.thickness / 2,
                  top: -(gap + crosshair.size),
                  boxShadow: '0 0 0 1px rgba(0,0,0,0.88)',
                }}
              />
              <div
                className="absolute"
                style={{
                  backgroundColor: crosshair.color,
                  width: crosshair.thickness,
                  height: crosshair.size,
                  left: -crosshair.thickness / 2,
                  top: gap,
                  boxShadow: '0 0 0 1px rgba(0,0,0,0.88)',
                }}
              />
              <div
                className="absolute"
                style={{
                  backgroundColor: crosshair.color,
                  width: crosshair.size,
                  height: crosshair.thickness,
                  top: -crosshair.thickness / 2,
                  left: -(gap + crosshair.size),
                  boxShadow: '0 0 0 1px rgba(0,0,0,0.88)',
                }}
              />
              <div
                className="absolute"
                style={{
                  backgroundColor: crosshair.color,
                  width: crosshair.size,
                  height: crosshair.thickness,
                  top: -crosshair.thickness / 2,
                  left: gap,
                  boxShadow: '0 0 0 1px rgba(0,0,0,0.88)',
                }}
              />
              {crosshair.dot && (
                <div
                  className="absolute rounded-full"
                  style={{
                    backgroundColor: crosshair.color,
                    width: Math.max(2, crosshair.thickness),
                    height: Math.max(2, crosshair.thickness),
                    left: -Math.max(2, crosshair.thickness) / 2,
                    top: -Math.max(2, crosshair.thickness) / 2,
                    boxShadow: '0 0 0 1px rgba(0,0,0,0.88)',
                  }}
                />
              )}
            </>
          )}
        </div>
      )}

      {/* Hitmarker */}
      {hud.hitmarker && (
        <div
          key={hud.hitmarker.id}
          className="fixed left-1/2 top-1/2 pointer-events-none animate-hitmarker"
        >
          <svg width="26" height="26" viewBox="0 0 26 26">
            <g
              stroke={hud.hitmarker.headshot ? '#fbbf24' : hud.hitmarker.kill ? '#ef4444' : '#ffffff'}
              strokeWidth="2.4"
              strokeLinecap="round"
            >
              <line x1="3" y1="3" x2="9" y2="9" />
              <line x1="23" y1="3" x2="17" y2="9" />
              <line x1="3" y1="23" x2="9" y2="17" />
              <line x1="23" y1="23" x2="17" y2="17" />
            </g>
          </svg>
        </div>
      )}

      {/* Top Perimeter Row: Radar · Score/Timer · Utility Buttons (never overlaps on 390px mobile!) */}
      <div className="fixed top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2">
        {/* Top-Left: Real Tactical Radar Minimap */}
        <div className="landscape-compact-radar relative w-[86px] h-[86px] sm:w-[116px] sm:h-[116px] lg:w-[132px] lg:h-[132px] rounded border border-white/20 overflow-hidden shadow-lg shrink-0">
          <canvas ref={radarRef} width={136} height={136} className="w-full h-full block" />
          <div className="absolute bottom-0.5 left-1 text-[9px] sm:text-[10px] font-medium text-slate-200 hud-text-shadow">
            {hud.inLocalBombSite ? `Точка ${hud.inLocalBombSite}` : 'Бастион'}
          </div>
        </div>

        {/* Top-Center: Score, Alive Count & Round Timer */}
        <div className="flex flex-col items-center gap-1 min-w-0">
          <div className="flex items-center bg-[#0d1117]/88 border border-white/15 rounded px-2.5 sm:px-3.5 py-1 sm:py-1.5 gap-2.5 sm:gap-4 shadow-md">
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-semibold text-[#58a6ff] hidden sm:inline">CT</span>
              <span className="font-display font-bold text-xl sm:text-2xl leading-none text-[#58a6ff] tabular-nums">
                {hud.scoreCT}
              </span>
              <span className="text-[10px] sm:text-[11px] text-slate-400 font-mono-num">({aliveCT})</span>
            </div>

            <div className="flex flex-col items-center px-1.5 sm:px-2 border-x border-white/12 min-w-[56px] sm:min-w-[68px]">
              <span
                className={`font-mono-num text-sm sm:text-base font-bold leading-none ${
                  hud.bomb.status === 'planted' ? 'text-red-400' : 'text-white'
                }`}
              >
                {hud.bomb.status === 'planted'
                  ? `${Math.ceil(hud.bomb.plantTimeLeft)}с`
                  : formatTimer(hud.phaseTimer)}
              </span>
              <span className="text-[9px] sm:text-[10px] text-slate-400 mt-0.5 whitespace-nowrap">
                {hud.bomb.status === 'planted'
                  ? `C4 · ${hud.bomb.site}`
                  : hud.mode === 'deathmatch'
                    ? 'Разминка'
                    : `Р${hud.round}`}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[10px] sm:text-[11px] text-slate-400 font-mono-num">({aliveT})</span>
              <span className="font-display font-bold text-xl sm:text-2xl leading-none text-[#f0a342] tabular-nums">
                {hud.scoreT}
              </span>
              <span className="text-[11px] font-semibold text-[#f0a342] hidden sm:inline">T</span>
            </div>
          </div>

          {/* Announcement banner */}
          {hud.announcement && (
            <div
              className={`px-3 py-1 rounded text-[11px] sm:text-sm font-semibold border hud-text-shadow text-center ${
                hud.announcement.tone === 'ct'
                  ? 'bg-[#10263f]/92 border-[#58a6ff]/50 text-[#cfe5ff]'
                  : hud.announcement.tone === 't'
                    ? 'bg-[#362410]/92 border-[#f0a342]/50 text-[#ffe6bf]'
                    : 'bg-[#0d1117]/92 border-white/20 text-slate-100'
              }`}
            >
              {hud.announcement.text}
            </div>
          )}
        </div>

        {/* Top-Right: Horizontal row of utility buttons (keeps right side clear for landscape aiming!) */}
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenBuy();
              }}
              aria-label="Закупка оружия"
              title="Закупка [B]"
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded bg-[#0d1117]/88 hover:bg-[#1f2937] border border-white/15 text-[#e6a94e] cursor-pointer"
            >
              <ShoppingCart className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleTouch();
              }}
              aria-label="Сенсорное управление"
              title="Сенсорные кнопки"
              className={`w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded border cursor-pointer ${
                touchActive
                  ? 'bg-[#e6a94e] border-[#e6a94e] text-[#0d1117]'
                  : 'bg-[#0d1117]/88 hover:bg-[#1f2937] border-white/15 text-slate-300'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
              title="Звук"
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded bg-[#0d1117]/88 hover:bg-[#1f2937] border border-white/15 text-slate-200 cursor-pointer"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              aria-label="Пауза"
              title="Пауза [Esc]"
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded bg-[#0d1117]/88 hover:bg-[#1f2937] border border-white/15 text-slate-200 cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>

          {/* Kill feed */}
          <div className="hidden sm:flex flex-col items-end gap-1 max-w-[300px]">
            {hud.killFeed.map((k) => (
              <div
                key={k.id}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0d1117]/82 border border-white/10 text-xs"
              >
                <span className={k.killerTeam === 'CT' ? 'text-[#58a6ff] font-semibold' : 'text-[#f0a342] font-semibold'}>
                  {k.killerName}
                </span>
                <span className="text-slate-400">
                  [{k.weaponId === 'he' ? 'HE' : k.weaponId === 'c4' ? 'C4' : WEAPONS[k.weaponId].shortName}]
                </span>
                {k.headshot && <Crosshair className="w-3.5 h-3.5 text-amber-400" />}
                <span className={k.victimTeam === 'CT' ? 'text-[#58a6ff] font-semibold' : 'text-[#f0a342] font-semibold'}>
                  {k.victimName}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Contextual Plant / Defuse prompt */}
      {(hud.canPlant || hud.canDefuse || hud.bomb.plantingBy === p.id || hud.bomb.defusingBy === p.id) && (
        <div className="fixed left-1/2 bottom-28 -translate-x-1/2 flex flex-col items-center gap-1.5">
          <div className="px-3.5 py-1 rounded bg-[#0d1117]/90 border border-[#e6a94e]/50 text-xs font-semibold text-[#f5d08a]">
            {hud.canPlant || hud.bomb.plantingBy === p.id
              ? 'Удерживайте [E] для закладки C4'
              : 'Удерживайте [E] для обезвреживания C4'}
          </div>
          {(hud.bomb.plantProgress > 0 || hud.bomb.defuseProgress > 0) && (
            <div className="w-44 h-2 bg-black/70 rounded overflow-hidden border border-white/20">
              <div
                className={`h-full ${hud.canDefuse ? 'bg-[#58a6ff]' : 'bg-[#f0a342]'}`}
                style={{
                  width: `${Math.min(100, Math.round((hud.bomb.plantProgress || hud.bomb.defuseProgress) * 100))}%`,
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Spectator first-person teammate HUD banner */}
      {!p.alive && (
        <div className="fixed left-1/2 bottom-16 sm:bottom-20 -translate-x-1/2 z-30 flex flex-col items-center gap-1 pointer-events-auto">
          {hud.spectating ? (
            <div className="flex items-center gap-2 bg-[#0d1117]/92 border border-white/20 rounded-md px-2.5 py-1.5 shadow-xl">
              <button
                type="button"
                onClick={() => onSpectateCycle(-1)}
                aria-label="Предыдущий союзник"
                className="w-8 h-8 flex items-center justify-center rounded bg-white/8 hover:bg-white/16 text-slate-200 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2.5 px-2 min-w-[175px] justify-center">
                <Eye className="w-4 h-4 text-[#e6a94e] shrink-0" />
                <div className="flex flex-col leading-tight text-center">
                  <span className="text-[10px] text-slate-400">
                    Наблюдение ({hud.spectating.aliveCount})
                  </span>
                  <span
                    className={`text-sm font-bold truncate max-w-[180px] ${
                      hud.spectating.team === 'CT' ? 'text-[#58a6ff]' : 'text-[#f0a342]'
                    }`}
                  >
                    {hud.spectating.name}
                  </span>
                  <span className="text-[11px] font-mono-num text-slate-200">
                    {Math.round(hud.spectating.hp)} HP · {hud.spectating.weaponName}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSpectateCycle(1)}
                aria-label="Следующий союзник"
                className="w-8 h-8 flex items-center justify-center rounded bg-white/8 hover:bg-white/16 text-slate-200 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="px-4 py-1.5 rounded bg-[#0d1117]/90 border border-white/15 text-xs text-slate-300">
              Все союзники выбыли · ожидание следующего раунда
            </div>
          )}
          {hud.spectating && !touchActive && (
            <span className="hidden lg:block text-[10px] text-slate-300 hud-text-shadow">
              [Q / E] или клик мыши — переключить союзника
            </span>
          )}
        </div>
      )}

      {/* Pointer Lock hint on Desktop when unlocked */}
      {!touchActive && !hud.pointerLocked && p.alive && (
        <div className="hidden lg:block fixed left-1/2 bottom-10 -translate-x-1/2 px-3 py-1 rounded bg-[#0d1117]/82 border border-white/15 text-xs text-slate-300 whitespace-nowrap">
          Кликните по экрану, чтобы зафиксировать прицел
        </div>
      )}

      {/* Bottom Perimeter Row: HP/Armor/Money · Weapon/Ammo (responsive, never collides on mobile!) */}
      {!touchActive && (
        <div className="fixed bottom-3 left-3 right-3 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          {/* HP / Armor / Money */}
          <div className="flex items-end gap-3 sm:gap-4 bg-[#0d1117]/86 border border-white/12 rounded px-3 sm:px-4 py-2 sm:py-2.5 self-start">
            <div className="flex flex-col">
              <span className="text-[10px] text-slate-400 font-medium">Здоровье</span>
              <span
                className={`font-display font-bold text-3xl sm:text-4xl leading-none tabular-nums ${
                  p.hp <= 25 ? 'text-red-400' : 'text-white'
                }`}
              >
                {Math.round(p.hp)}
              </span>
            </div>

            <div className="flex flex-col border-l border-white/12 pl-3">
              <span className="text-[10px] text-slate-400 font-medium flex items-center gap-1">
                <Shield className="w-3 h-3 text-[#58a6ff]" />
                {p.hasHelmet ? 'Шлем' : 'Броня'}
              </span>
              <span className="font-display font-bold text-2xl sm:text-3xl leading-none text-slate-100 tabular-nums">
                {Math.round(p.armor)}
              </span>
            </div>

            <div className="flex flex-col border-l border-white/12 pl-3">
              <span className="text-[10px] text-slate-400 font-medium">Баланс</span>
              <span className="font-mono-num font-bold text-base sm:text-lg leading-tight text-[#86efac]">
                ${p.money}
              </span>
            </div>
          </div>

          {/* Weapon Slots, Grenades & Ammo */}
          <div className="flex flex-col items-stretch sm:items-end gap-1.5 self-stretch sm:self-end">
            <div className="hidden sm:flex items-center gap-1.5 pointer-events-auto">
              {p.primaryWeapon && (
                <button
                  type="button"
                  onClick={() => onSwitchSlot(1)}
                  className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer whitespace-nowrap ${
                    p.activeWeapon === p.primaryWeapon
                      ? 'bg-[#e6a94e] border-[#f5d08a] text-[#0d1117]'
                      : 'bg-[#0d1117]/88 border-white/15 text-slate-200'
                  }`}
                >
                  [1] {WEAPONS[p.primaryWeapon].shortName}
                </button>
              )}
              <button
                type="button"
                onClick={() => onSwitchSlot(2)}
                className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer whitespace-nowrap ${
                  p.activeWeapon === p.secondaryWeapon
                    ? 'bg-[#e6a94e] border-[#f5d08a] text-[#0d1117]'
                    : 'bg-[#0d1117]/88 border-white/15 text-slate-200'
                }`}
              >
                [2] {WEAPONS[p.secondaryWeapon].shortName}
              </button>
              <button
                type="button"
                onClick={() => onSwitchSlot(3)}
                className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer whitespace-nowrap ${
                  p.activeWeapon === 'knife'
                    ? 'bg-[#e6a94e] border-[#f5d08a] text-[#0d1117]'
                    : 'bg-[#0d1117]/88 border-white/15 text-slate-200'
                }`}
              >
                [3] Нож
              </button>
              {(['he', 'flash', 'smoke'] as const).map((gt, idx) =>
                p.grenades[gt] > 0 ? (
                  <button
                    key={gt}
                    type="button"
                    onClick={() => onThrowGrenade(gt)}
                    className="px-2 py-1 text-[11px] rounded bg-[#0d1117]/80 border border-white/15 text-slate-200 hover:border-[#e6a94e] cursor-pointer whitespace-nowrap"
                  >
                    [{idx + 4}] {GRENADES[gt].shortName}
                  </button>
                ) : null
              )}
            </div>

            <div className="flex items-end justify-between sm:justify-end gap-4 bg-[#0d1117]/86 border border-white/12 rounded px-3 sm:px-4 py-2 sm:py-2.5">
              <div className="flex flex-col sm:items-end">
                <span className="text-[11px] text-[#e6a94e] font-semibold whitespace-nowrap">
                  {activeDef.name}
                </span>
                <span className="text-[10px] text-slate-400 whitespace-nowrap">
                  {p.reloading ? 'Перезарядка...' : p.hasBomb ? 'У вас бомба C4' : hud.isOnline ? 'Онлайн' : 'Локальный матч'}
                </span>
              </div>
              {p.activeWeapon !== 'knife' && (
                <div className="flex items-baseline gap-1.5 border-l border-white/12 pl-3.5">
                  <span className="font-display font-bold text-3xl sm:text-4xl leading-none text-white tabular-nums">
                    {p.ammo}
                  </span>
                  <span className="font-mono-num text-xs sm:text-sm text-slate-400">
                    / {p.reserveAmmo}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
