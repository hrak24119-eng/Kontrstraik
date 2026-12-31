import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Crosshair, RotateCw, ShoppingCart } from 'lucide-react';
import { ActorState } from '../game/types';
import { WEAPONS } from '../game/weapons';

interface MobileControlsProps {
  player: ActorState;
  isKnife: boolean;
  aimActive: boolean;
  canInteract: boolean;
  interactLabel: string;
  onMove: (nx: number, ny: number) => void;
  onLook: (dx: number, dy: number) => void;
  onFire: (active: boolean) => void;
  onScope: () => void;
  onHeavyKnife: () => void;
  onJump: () => void;
  onCrouch: () => void;
  onReload: () => void;
  onBuy: () => void;
  onSwitchSlot: (slot: 1 | 2 | 3) => void;
  onInteract: (active: boolean) => void;
}

const JOYSTICK_RADIUS = 44;

function safeCapture(el: EventTarget | null, pointerId: number) {
  if (!(el instanceof Element)) return;
  try {
    el.setPointerCapture?.(pointerId);
  } catch {
    // Pointer may already be inactive or synthetic on some browsers; safe to ignore
  }
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  player,
  isKnife,
  aimActive,
  canInteract,
  interactLabel,
  onMove,
  onLook,
  onFire,
  onScope,
  onHeavyKnife,
  onJump,
  onCrouch,
  onReload,
  onBuy,
  onSwitchSlot,
  onInteract,
}) => {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [joyOrigin, setJoyOrigin] = useState<{ x: number; y: number } | null>(null);
  const [firingVisual, setFiringVisual] = useState(false);

  // Independent pointer IDs so every finger works simultaneously without interfering
  const movePointerId = useRef<number | null>(null);
  const moveOriginRef = useRef({ x: 0, y: 0 });

  const lookPointerId = useRef<number | null>(null);
  const lastLookRef = useRef({ x: 0, y: 0 });

  const firePointerId = useRef<number | null>(null);
  const lastFirePosRef = useRef({ x: 0, y: 0 });

  const interactPointerId = useRef<number | null>(null);

  const onMoveRef = useRef(onMove);
  const onLookRef = useRef(onLook);
  const onFireRef = useRef(onFire);
  const onInteractRef = useRef(onInteract);
  onMoveRef.current = onMove;
  onLookRef.current = onLook;
  onFireRef.current = onFire;
  onInteractRef.current = onInteract;

  // Always clear held inputs on unmount, tab switch, or window blur (no stuck movement/fire!)
  useEffect(() => {
    const resetAll = () => {
      movePointerId.current = null;
      lookPointerId.current = null;
      firePointerId.current = null;
      interactPointerId.current = null;
      setJoyOrigin(null);
      setKnob({ x: 0, y: 0 });
      setFiringVisual(false);
      onMoveRef.current(0, 0);
      onFireRef.current(false);
      onInteractRef.current(false);
    };
    const onVisibility = () => {
      if (document.hidden) resetAll();
    };
    window.addEventListener('blur', resetAll);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', resetAll);
      document.removeEventListener('visibilitychange', onVisibility);
      resetAll();
    };
  }, []);

  // --- Left dynamic floating virtual joystick ---
  const handleMoveDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (movePointerId.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    movePointerId.current = e.pointerId;
    moveOriginRef.current = { x: e.clientX, y: e.clientY };
    setJoyOrigin({ x: e.clientX, y: e.clientY });
    setKnob({ x: 0, y: 0 });
    safeCapture(e.currentTarget, e.pointerId);
  };

  const handleMoveMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== movePointerId.current) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - moveOriginRef.current.x;
    const dy = e.clientY - moveOriginRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, JOYSTICK_RADIUS);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0 ? Math.sin(angle) * clamped : 0;
    setKnob({ x: kx, y: ky });
    onMoveRef.current(kx / JOYSTICK_RADIUS, ky / JOYSTICK_RADIUS);
  };

  const handleMoveUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== movePointerId.current) return;
    e.preventDefault();
    e.stopPropagation();
    movePointerId.current = null;
    setJoyOrigin(null);
    setKnob({ x: 0, y: 0 });
    onMoveRef.current(0, 0);
  };

  // --- Right drag-to-aim look pad ---
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (lookPointerId.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    lookPointerId.current = e.pointerId;
    lastLookRef.current = { x: e.clientX, y: e.clientY };
    safeCapture(e.currentTarget, e.pointerId);
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - lastLookRef.current.x;
    const dy = e.clientY - lastLookRef.current.y;
    lastLookRef.current = { x: e.clientX, y: e.clientY };
    onLookRef.current(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    e.preventDefault();
    e.stopPropagation();
    lookPointerId.current = null;
  };

  // --- Fire button that ALSO tracks thumb aiming while firing (true CS2/Standoff 2 multitouch!) ---
  const handleFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (firePointerId.current !== null) return;
    firePointerId.current = e.pointerId;
    lastFirePosRef.current = { x: e.clientX, y: e.clientY };
    setFiringVisual(true);
    onFireRef.current(true);
    safeCapture(e.currentTarget, e.pointerId);
  };

  const handleFireMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== firePointerId.current) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - lastFirePosRef.current.x;
    const dy = e.clientY - lastFirePosRef.current.y;
    lastFirePosRef.current = { x: e.clientX, y: e.clientY };
    // Allow smooth aim-tracking & recoil control while holding Fire with the same thumb
    if (lookPointerId.current === null) {
      onLookRef.current(dx, dy);
    }
  };

  const handleFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== firePointerId.current) return;
    e.preventDefault();
    e.stopPropagation();
    firePointerId.current = null;
    setFiringVisual(false);
    onFireRef.current(false);
  };

  // --- Plant / Defuse hold button ---
  const handleInteractDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (interactPointerId.current !== null) return;
    interactPointerId.current = e.pointerId;
    onInteractRef.current(true);
    safeCapture(e.currentTarget, e.pointerId);
  };

  const handleInteractUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== interactPointerId.current) return;
    e.preventDefault();
    e.stopPropagation();
    interactPointerId.current = null;
    onInteractRef.current(false);
  };

  // Helper for instant zero-latency tap buttons that NEVER drop during multitouch
  const instantTap = (action: () => void) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    action();
  };

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none select-none overflow-hidden touch-none-zone"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Left-half dynamic floating joystick zone (never miss the thumbstick mid-fight!) */}
      <div
        data-testid="mobile-move-zone"
        className="fixed left-0 top-[116px] bottom-0 w-[42%] pointer-events-auto touch-none-zone"
        onPointerDown={handleMoveDown}
        onPointerMove={handleMoveMove}
        onPointerUp={handleMoveUp}
        onPointerCancel={handleMoveUp}
        onLostPointerCapture={handleMoveUp}
      />

      {/* Right-half full-height drag-to-aim touch pad */}
      <div
        data-testid="mobile-look-zone"
        className="fixed right-0 top-14 bottom-0 w-[58%] pointer-events-auto touch-none-zone"
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        onLostPointerCapture={handleLookUp}
      />

      {/* Compact HP / Armor / Money bar tucked cleanly below the top-left radar */}
      <div className="fixed top-[88px] left-2.5 flex items-center gap-2.5 px-2.5 py-1 rounded bg-[#0d1117]/82 border border-white/12 text-[11px] font-mono-num">
        <span className={player.hp <= 25 ? 'text-red-400 font-bold' : 'text-white font-bold'}>
          {Math.round(player.hp)} HP
        </span>
        <span className="text-[#58a6ff]">{Math.round(player.armor)} AP</span>
        <span className="text-[#86efac]">${player.money}</span>
      </div>

      {/* Visual Virtual Joystick (anchored bottom-left when idle, floats to thumb origin while touching!) */}
      <div
        className={`fixed w-[112px] h-[112px] rounded-full border-2 flex items-center justify-center pointer-events-none transition-opacity duration-100 ${
          joyOrigin
            ? 'bg-[#0d1117]/65 border-[#e6a94e]/70 opacity-100'
            : 'bottom-4 left-6 bg-[#0d1117]/50 border-white/25 opacity-85'
        }`}
        style={
          joyOrigin
            ? {
                left: joyOrigin.x - 56,
                top: joyOrigin.y - 56,
              }
            : undefined
        }
      >
        <div
          className="w-12 h-12 rounded-full bg-[#e6a94e]/85 border-2 border-white/60 shadow-lg"
          style={{
            transform: `translate(${knob.x}px, ${knob.y}px)`,
          }}
        />
      </div>

      {/* Center-bottom compact weapon switcher & ammo readout (instant pointer-down multitouch!) */}
      <div className="fixed bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 pointer-events-auto touch-none-zone">
        {player.primaryWeapon && (
          <button
            type="button"
            onPointerDown={instantTap(() => onSwitchSlot(1))}
            className={`px-2.5 py-1.5 rounded text-[11px] font-semibold border whitespace-nowrap touch-none-zone ${
              player.activeWeapon === player.primaryWeapon
                ? 'bg-[#e6a94e] text-[#0d1117] border-[#e6a94e]'
                : 'bg-[#0d1117]/82 text-white border-white/18'
            }`}
          >
            {WEAPONS[player.primaryWeapon].shortName}
          </button>
        )}
        <button
          type="button"
          onPointerDown={instantTap(() => onSwitchSlot(2))}
          className={`px-2.5 py-1.5 rounded text-[11px] font-semibold border whitespace-nowrap touch-none-zone ${
            player.activeWeapon === player.secondaryWeapon
              ? 'bg-[#e6a94e] text-[#0d1117] border-[#e6a94e]'
              : 'bg-[#0d1117]/82 text-white border-white/18'
          }`}
        >
          {WEAPONS[player.secondaryWeapon].shortName}
        </button>
        <button
          type="button"
          onPointerDown={instantTap(() => onSwitchSlot(3))}
          className={`px-2.5 py-1.5 rounded text-[11px] font-semibold border whitespace-nowrap touch-none-zone ${
            player.activeWeapon === 'knife'
              ? 'bg-[#e6a94e] text-[#0d1117] border-[#e6a94e]'
              : 'bg-[#0d1117]/82 text-white border-white/18'
          }`}
        >
          Нож
        </button>
        {player.activeWeapon !== 'knife' && (
          <div className="px-2 py-1 rounded bg-[#0d1117]/82 border border-white/15 font-mono-num text-[11px] text-white whitespace-nowrap pointer-events-none">
            {player.ammo}
            <span className="text-slate-400">/{player.reserveAmmo}</span>
          </div>
        )}
      </div>

      {/* Right thumb horizontal combat arc (all buttons instant zero-delay multitouch!) */}
      <div className="fixed bottom-4 right-5 flex items-end gap-2.5 pointer-events-auto touch-none-zone">
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            {canInteract && (
              <button
                type="button"
                onPointerDown={handleInteractDown}
                onPointerUp={handleInteractUp}
                onPointerCancel={handleInteractUp}
                onLostPointerCapture={handleInteractUp}
                className="px-3.5 h-10 rounded bg-[#e6a94e] text-[#0d1117] font-bold text-xs touch-none-zone"
              >
                {interactLabel}
              </button>
            )}
            <button
              type="button"
              onPointerDown={instantTap(onBuy)}
              aria-label="Закупка"
              className="w-10 h-10 rounded-full bg-[#0d1117]/78 active:bg-[#1f2937] border border-white/25 flex items-center justify-center text-[#e6a94e] touch-none-zone"
            >
              <ShoppingCart className="w-4 h-4" />
            </button>
            <button
              type="button"
              onPointerDown={instantTap(onReload)}
              aria-label="Перезарядка"
              className="w-10 h-10 rounded-full bg-[#0d1117]/78 active:bg-[#1f2937] border border-white/25 flex items-center justify-center text-white touch-none-zone"
            >
              <RotateCw className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {isKnife ? (
              <button
                type="button"
                onPointerDown={instantTap(onHeavyKnife)}
                aria-label="Выпад ножом"
                className="px-2.5 h-11 rounded-full bg-[#7f1d1d]/88 active:bg-[#b91c1c] border border-red-300/60 flex items-center justify-center text-[10px] font-bold text-red-50 touch-none-zone"
              >
                Выпад
              </button>
            ) : (
              <button
                type="button"
                onPointerDown={instantTap(onScope)}
                aria-label="Прицел"
                className={`w-11 h-11 rounded-full border flex items-center justify-center touch-none-zone ${
                  aimActive
                    ? 'bg-[#0284c7] border-[#7dd3fc] text-white shadow-md'
                    : 'bg-[#0d1117]/84 border-white/30 text-[#7dd3fc]'
                }`}
              >
                <Crosshair className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onPointerDown={instantTap(onCrouch)}
              aria-label="Присесть"
              className={`w-11 h-11 rounded-full border flex items-center justify-center text-[10px] font-bold touch-none-zone ${
                player.crouching
                  ? 'bg-[#e6a94e] border-[#f5d08a] text-[#0d1117]'
                  : 'bg-[#0d1117]/80 border-white/25 text-white'
              }`}
            >
              Прис.
            </button>
            <button
              type="button"
              onPointerDown={instantTap(onJump)}
              aria-label="Прыжок"
              className="w-11 h-11 rounded-full bg-[#0d1117]/80 active:bg-white/25 border border-white/25 flex items-center justify-center text-white touch-none-zone"
            >
              <ArrowUp className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Big primary Fire button — hold to shoot AND drag smoothly to aim/control spray! */}
        <button
          type="button"
          aria-label="Огонь"
          onPointerDown={handleFireDown}
          onPointerMove={handleFireMove}
          onPointerUp={handleFireUp}
          onPointerCancel={handleFireUp}
          onLostPointerCapture={handleFireUp}
          className={`w-[78px] h-[78px] rounded-full border-2 flex flex-col items-center justify-center text-[#0d1117] font-bold shadow-xl touch-none-zone transition-transform duration-75 ${
            firingVisual
              ? 'bg-[#f6c46e] border-white scale-95'
              : 'bg-[#e6a94e]/90 border-white/70'
          }`}
        >
          <Crosshair className="w-7 h-7 pointer-events-none" />
          <span className="text-[10px] font-mono-num leading-none mt-0.5 pointer-events-none">
            {player.activeWeapon === 'knife' ? 'УДАР' : player.ammo}
          </span>
        </button>
      </div>
    </div>
  );
};
