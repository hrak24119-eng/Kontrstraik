import React, { useEffect, useRef } from 'react';
import { paintSkinCanvas } from '../game/skinTextures';
import { SKINS } from '../game/skins';
import { WeaponId } from '../game/types';

interface WeaponArtProps {
  weaponId: WeaponId;
  skinId?: string;
  floatValue?: number;
  className?: string;
}

const WEAPON_PATHS: Record<WeaponId, string> = {
  knife: 'M10 38 L14 33 L42 33 L42 25 L48 25 L48 31 L98 31 L114 36 L98 44 L48 44 L48 50 L42 50 L42 42 L14 42 L10 38 Z',
  usp: 'M16 32 L78 32 L78 40 L48 40 L45 45 L36 45 L33 62 L22 62 L26 42 L16 42 Z M78 33 L112 33 L112 39 L78 39 Z',
  glock: 'M20 30 L84 30 L84 42 L48 42 L44 46 L39 64 L25 64 L31 42 L20 42 Z',
  p250: 'M20 30 L86 30 L86 42 L48 42 L44 46 L38 64 L24 64 L31 42 L20 42 Z M60 42 L68 42 L68 46 L60 46 Z',
  deagle: 'M18 26 L94 26 L94 40 L52 40 L46 46 L39 65 L24 65 L32 42 L18 40 Z',
  mp7: 'M12 30 L82 30 L82 40 L56 40 L54 58 L46 58 L46 44 L36 44 L32 62 L22 62 L26 42 L12 42 Z M82 33 L102 33 L102 37 L82 37 Z',
  p90: 'M10 30 L88 30 L88 46 L62 46 L52 54 L36 54 L30 60 L12 60 L10 46 Z M30 25 L80 25 L80 30 L30 30 Z M88 34 L106 34 L106 38 L88 38 Z',
  famas: 'M8 28 L82 28 L82 44 L56 44 L54 62 L46 62 L46 44 L30 44 L24 58 L16 58 L18 44 L8 44 Z M26 22 L62 22 L62 28 L26 28 Z M82 34 L110 34 L110 38 L82 38 Z',
  ak47: 'M6 34 L28 32 L32 28 L76 28 L76 39 L62 39 L65 62 L55 64 L52 42 L40 42 L34 62 L24 62 L28 42 L10 50 L6 42 Z M76 31 L114 31 L114 35 L76 35 Z M106 25 L110 25 L110 31 L106 31 Z',
  m4a4: 'M6 30 L28 30 L30 26 L78 26 L78 39 L58 39 L56 62 L46 62 L46 41 L36 41 L31 62 L22 62 L26 42 L6 46 Z M44 21 L60 21 L60 26 L44 26 Z M78 31 L114 31 L114 35 L78 35 Z',
  ssg08: 'M4 34 L34 30 L80 30 L80 38 L46 38 L40 50 L28 50 L24 44 L6 46 Z M38 22 L66 22 L68 29 L38 29 Z M80 32 L116 32 L116 35 L80 35 Z',
  awp: 'M4 32 L30 30 L82 28 L82 38 L52 38 L48 56 L38 56 L36 40 L24 42 L20 52 L10 52 L6 44 Z M34 19 L68 19 L72 28 L34 28 Z M82 31 L118 31 L118 35 L82 35 Z',
};

export const WeaponArt: React.FC<WeaponArtProps> = ({
  weaponId,
  skinId,
  floatValue = 0.08,
  className = 'w-full h-14',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const skin = skinId ? SKINS[skinId] : undefined;
  const clipId = `wp_${weaponId}_${skinId ?? 'std'}_${Math.round(floatValue * 100)}`;

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    if (skin) {
      paintSkinCanvas(ctx, c.width, c.height, skin, floatValue);
    } else {
      const grad = ctx.createLinearGradient(0, 0, c.width, c.height);
      grad.addColorStop(0, weaponId === 'knife' ? '#94a3b8' : '#475569');
      grad.addColorStop(0.5, weaponId === 'awp' ? '#3f5242' : '#334155');
      grad.addColorStop(1, '#1e293b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, c.width, c.height);
    }
  }, [skin, floatValue, weaponId]);

  const d = WEAPON_PATHS[weaponId] ?? WEAPON_PATHS.ak47;

  return (
    <div className={`relative flex items-center justify-center rounded ${className}`}>
      <div
        className="absolute inset-0 pointer-events-none rounded opacity-45"
        style={{
          background: skin
            ? `radial-gradient(ellipse at center, ${skin.primaryColor}33 0%, transparent 72%)`
            : 'radial-gradient(ellipse at center, rgba(148,163,184,0.18) 0%, transparent 72%)',
        }}
      />
      <canvas ref={canvasRef} width={120} height={72} className="hidden" />
      <svg
        viewBox="0 0 124 74"
        className="relative z-10 w-full h-full drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)]"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <path d={d} />
          </clipPath>
          <linearGradient id={`${clipId}_g`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={skin ? skin.primaryColor : weaponId === 'knife' ? '#cbd5e1' : '#526071'} />
            <stop offset="50%" stopColor={skin ? skin.secondaryColor : weaponId === 'awp' ? '#40533f' : '#2d3748'} />
            <stop offset="100%" stopColor={skin ? skin.accentColor : '#1a202c'} />
          </linearGradient>
        </defs>
        <path
          d={d}
          fill={`url(#${clipId}_g)`}
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {skin && skin.pattern === 'asiimov' && (
          <g clipPath={`url(#${clipId})`}>
            <polygon points="32,0 54,0 38,74 18,74" fill={skin.secondaryColor} />
            <polygon points="62,0 78,0 64,74 48,74" fill={skin.accentColor} />
          </g>
        )}
        {skin && skin.pattern === 'crimson' && (
          <g clipPath={`url(#${clipId})`} stroke={skin.secondaryColor} strokeWidth="1.5" opacity="0.75">
            <line x1="0" y1="20" x2="124" y2="54" />
            <line x1="20" y1="74" x2="96" y2="0" />
            <circle cx="58" cy="36" r="18" fill="none" />
          </g>
        )}
        {skin && skin.pattern === 'camo' && (
          <g clipPath={`url(#${clipId})`} fill={skin.secondaryColor} opacity="0.8">
            <rect x="20" y="24" width="22" height="14" />
            <rect x="52" y="30" width="24" height="18" />
            <rect x="78" y="22" width="18" height="16" />
          </g>
        )}
      </svg>
    </div>
  );
};
