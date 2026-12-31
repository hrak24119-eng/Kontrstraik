import React, { useState } from 'react';
import { RotateCw } from 'lucide-react';

interface OrientationGuardProps {
  onRequestLandscape?: () => void;
}

export const OrientationGuard: React.FC<OrientationGuardProps> = ({ onRequestLandscape }) => {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  return (
    <div className="orientation-guard fixed inset-0 z-50 hidden flex-col items-center justify-center bg-[#0d1117] px-6 text-center">
      <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-2xl border border-[#e6a94e]/40 bg-[#161c24] text-[#e6a94e] shadow-[0_0_40px_rgba(230,169,78,0.18)]">
        <RotateCw className="h-9 w-9 animate-spin" style={{ animationDuration: '3.2s' }} />
      </div>
      <h2 className="font-display text-3xl font-bold tracking-wide text-white uppercase">
        Поверните экран горизонтально
      </h2>
      <p className="mt-2 max-w-xs text-sm text-slate-300 leading-relaxed">
        STRIKEPOINT оптимизирован для горизонтального режима 16:9 — так удобнее целиться, видеть карту и управлять стрельбой двумя руками.
      </p>
      <div className="mt-6 flex flex-col gap-2.5 w-full max-w-[240px]">
        {onRequestLandscape && (
          <button
            type="button"
            onClick={onRequestLandscape}
            className="w-full rounded-md bg-[#e6a94e] px-5 py-2.5 text-sm font-bold text-[#0d1117] cursor-pointer"
          >
            Развернуть горизонтально
          </button>
        )}
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="w-full rounded-md border border-white/15 bg-[#161c24] px-5 py-2 text-xs font-medium text-slate-300 cursor-pointer"
        >
          Продолжить в этом режиме
        </button>
      </div>
    </div>
  );
};
