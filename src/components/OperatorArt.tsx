import React from 'react';
import { OPERATOR_SKINS } from '../game/skins';

interface OperatorArtProps {
  operatorSkinId: string;
  className?: string;
}

/**
 * Crisp stylized tactical operator bust rendered in each skin's exact armor,
 * helmet, visor, uniform, and accent palette.
 */
export const OperatorArt: React.FC<OperatorArtProps> = ({ operatorSkinId, className = 'w-full h-16' }) => {
  const op = OPERATOR_SKINS[operatorSkinId] ?? OPERATOR_SKINS.op_urban;

  return (
    <svg
      viewBox="0 0 120 100"
      className={className}
      role="img"
      aria-label={op.name}
    >
      {/* Subtle neutral backdrop circle */}
      <circle cx="60" cy="48" r="40" fill="#1b222c" opacity="0.55" />

      {/* Shoulders & uniform sleeves */}
      <path
        d="M24 94 L30 62 C33 55 41 52 50 51 L70 51 C79 52 87 55 90 62 L96 94 Z"
        fill={op.uniformColor}
      />

      {/* Sculpted shoulder pauldrons */}
      <ellipse cx="32" cy="64" rx="11" ry="12" fill={op.vestColor} />
      <ellipse cx="88" cy="64" rx="11" ry="12" fill={op.vestColor} />
      <rect x="24" y="61" width="5" height="9" rx="2" fill={op.accentColor} />
      <rect x="91" y="61" width="5" height="9" rx="2" fill={op.accentColor} />

      {/* Ballistic plate carrier vest */}
      <path
        d="M40 53 L80 53 L83 94 L37 94 Z"
        fill={op.vestColor}
      />
      {/* Chest chevron */}
      <rect x="46" y="61" width="28" height="4.5" rx="2" fill={op.accentColor} />
      {/* Mag pouches */}
      <rect x="42" y="72" width="10" height="14" rx="2" fill={op.pouchColor} />
      <rect x="55" y="72" width="10" height="14" rx="2" fill={op.pouchColor} />
      <rect x="68" y="72" width="10" height="14" rx="2" fill={op.pouchColor} />
      {/* Comms antenna */}
      <rect x="42" y="40" width="2.2" height="16" rx="1" fill="#1e293b" />

      {/* Neck / balaclava */}
      <rect x="50" y="43" width="20" height="13" rx="5" fill={op.vestColor} />

      {/* Head & tactical respirator */}
      <ellipse cx="60" cy="34" rx="16" ry="18" fill={op.vestColor} />

      {/* Comms headset earcups */}
      <rect x="39" y="27" width="6" height="14" rx="3" fill={op.vestColor} />
      <rect x="75" y="27" width="6" height="14" rx="3" fill={op.vestColor} />
      <rect x="40" y="31" width="3" height="6" rx="1" fill={op.accentColor} />
      <rect x="77" y="31" width="3" height="6" rx="1" fill={op.accentColor} />

      {/* Rounded FAST ballistic helmet dome */}
      <path
        d="M41 31 C41 13 79 13 79 31 L76 34 C71 29 49 29 44 34 Z"
        fill={op.helmetColor}
      />
      {/* Helmet NVG shroud */}
      <rect x="55" y="16" width="10" height="7" rx="1.5" fill={op.vestColor} />
      <circle cx="57.5" cy="15" r="2.2" fill="#0f172a" stroke={op.accentColor} strokeWidth="0.7" />
      <circle cx="62.5" cy="15" r="2.2" fill="#0f172a" stroke={op.accentColor} strokeWidth="0.7" />

      {/* Curved glowing panoramic visor */}
      <path
        d="M45 31 Q60 36 75 31 L73 39 Q60 42 47 39 Z"
        fill={op.visorColor}
      />
      {/* Visor specular glint */}
      <path
        d="M49 32.5 Q56 34.5 62 33.8"
        stroke="#ffffff"
        strokeOpacity="0.65"
        strokeWidth="1.5"
        fill="none"
        strokeLinecap="round"
      />

      {/* Jaw respirator vents */}
      <rect x="53" y="42" width="14" height="6" rx="2" fill="#0f172a" />
      <line x1="56" y1="43.5" x2="56" y2="46.5" stroke={op.pouchColor} strokeWidth="1.4" />
      <line x1="60" y1="43.5" x2="60" y2="46.5" stroke={op.pouchColor} strokeWidth="1.4" />
      <line x1="64" y1="43.5" x2="64" y2="46.5" stroke={op.pouchColor} strokeWidth="1.4" />
    </svg>
  );
};
