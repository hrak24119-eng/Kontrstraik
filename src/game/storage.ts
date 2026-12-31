import { createStarterProfile } from './skins';
import { GameSettings, PlayerProfile } from './types';

const PROFILE_KEY = 'strikepoint_profile_v1';
const SETTINGS_KEY = 'strikepoint_settings_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  nickname: 'Игрок',
  sensitivity: 1.0,
  volume: 0.72,
  muted: false,
  touchControls: 'auto',
  graphicsQuality: 'high',
  crosshair: {
    color: '#22c55e',
    size: 7,
    gap: 4,
    thickness: 2,
    dot: false,
    dynamic: true,
  },
};

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return createStarterProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const base = createStarterProfile();
    return {
      credits: typeof parsed.credits === 'number' ? parsed.credits : base.credits,
      cases: parsed.cases && typeof parsed.cases === 'object' ? { ...base.cases, ...parsed.cases } : base.cases,
      inventory: Array.isArray(parsed.inventory) && parsed.inventory.length > 0 ? parsed.inventory : base.inventory,
      equippedSkins: parsed.equippedSkins && typeof parsed.equippedSkins === 'object' ? parsed.equippedSkins : base.equippedSkins,
      equippedOperatorSkin: typeof parsed.equippedOperatorSkin === 'string' ? parsed.equippedOperatorSkin : undefined,
      totalKills: typeof parsed.totalKills === 'number' ? parsed.totalKills : 0,
      totalHeadshots: typeof parsed.totalHeadshots === 'number' ? parsed.totalHeadshots : 0,
      totalWins: typeof parsed.totalWins === 'number' ? parsed.totalWins : 0,
      casesOpened: typeof parsed.casesOpened === 'number' ? parsed.casesOpened : 0,
    };
  } catch {
    return createStarterProfile();
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      crosshair: {
        ...DEFAULT_SETTINGS.crosshair,
        ...(parsed.crosshair ?? {}),
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}
