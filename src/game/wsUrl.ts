import { RoomSummary } from './types';

export type WsConnectionStatus = 'connecting' | 'connected' | 'offline';

export interface BrowserLocationLike {
  protocol: string;
  hostname: string;
  port?: string;
  host: string;
}

export function isNativeMobileContainer(
  loc: BrowserLocationLike,
  isCapacitorNative = false
): boolean {
  if (isCapacitorNative) return true;
  if (loc.protocol === 'capacitor:' || loc.protocol === 'file:') return true;
  // Capacitor Android serves local bundle from http://localhost or https://localhost (no port)
  if ((loc.protocol === 'https:' || loc.protocol === 'http:') && loc.hostname === 'localhost' && !loc.port) {
    return true;
  }
  return false;
}

export function normalizeServerEndpoint(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (/^https?:\/\//i.test(candidate)) {
    candidate = candidate.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
  } else if (!/^wss?:\/\//i.test(candidate)) {
    const hostOnly = candidate.split('/')[0];
    const isPrivateOrIp =
      /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\d{1,3}(\.\d{1,3}){3})(:\d+)?$/i.test(
        hostOnly
      );
    const hasPort = /:\d+$/.test(hostOnly);
    const withPort = isPrivateOrIp && !hasPort ? `${hostOnly}:3000` : candidate;
    const scheme = isPrivateOrIp || hasPort ? 'ws://' : 'wss://';
    candidate = `${scheme}${withPort}`;
  }

  try {
    const url = new URL(candidate);
    if (url.protocol !== 'ws:' && url.protocol !== 'wss:') return null;
    if (!url.pathname || url.pathname === '/') {
      url.pathname = '/ws';
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function resolveWebSocketUrl(
  loc: BrowserLocationLike,
  savedServerAddress?: string,
  envPublicWsUrl?: string,
  isCapacitorNative = false
): string | null {
  const custom = savedServerAddress ? normalizeServerEndpoint(savedServerAddress) : null;
  if (custom) return custom;

  if (isNativeMobileContainer(loc, isCapacitorNative)) {
    const pub = envPublicWsUrl ? normalizeServerEndpoint(envPublicWsUrl) : null;
    return pub;
  }

  const proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${loc.host}/ws`;
}

export function getLocalFallbackRooms(): RoomSummary[] {
  return [
    {
      id: 'local_comp',
      name: 'Песчаный бастион · Матч 5×5 (Боты)',
      mode: 'competitive',
      difficulty: 'normal',
      round: 1,
      scoreCT: 0,
      scoreT: 0,
      realPlayers: 1,
      botsCount: 9,
      maxPlayers: 10,
      phase: 'buy',
    },
    {
      id: 'local_dm',
      name: 'Песчаный бастион · Разминка 5×5 (Боты)',
      mode: 'deathmatch',
      difficulty: 'normal',
      round: 1,
      scoreCT: 0,
      scoreT: 0,
      realPlayers: 1,
      botsCount: 9,
      maxPlayers: 10,
      phase: 'live',
    },
  ];
}
