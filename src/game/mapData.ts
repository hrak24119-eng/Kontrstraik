import { BombSite, MapBox, Team, Waypoint } from './types';

export const MAP_HALF_SIZE = 34; // 68m x 68m playable bastion

// Classic Dust2 / Mirage inspired tactical layout:
// - North (-Z): CT Spawn
// - South (+Z): T Spawn
// - East (+X): Site A (open sunlit courtyard with triple crates & A-Long)
// - West (-X): Site B (enclosed stone courtyard with pillars & B-Tunnel)
// - Center (X=0): Mid corridor with double archways & tactical connector
export const MAP_BOXES: MapBox[] = [
  // Outer perimeter bastion walls
  { id: 'wall_n', x: 0, y: 2.8, z: -34, w: 70, h: 5.6, d: 2, kind: 'wall' },
  { id: 'wall_s', x: 0, y: 2.8, z: 34, w: 70, h: 5.6, d: 2, kind: 'wall' },
  { id: 'wall_w', x: -34, y: 2.8, z: 0, w: 2, h: 5.6, d: 68, kind: 'wall' },
  { id: 'wall_e', x: 34, y: 2.8, z: 0, w: 2, h: 5.6, d: 68, kind: 'wall' },

  // Perimeter parapet towers (tall landmarks visible from spawns)
  { id: 'tower_ne', x: 32, y: 5.2, z: -32, w: 5.5, h: 10.4, d: 5.5, kind: 'arch', colorTint: '#c9a676' },
  { id: 'tower_nw', x: -32, y: 5.2, z: -32, w: 5.5, h: 10.4, d: 5.5, kind: 'arch', colorTint: '#c9a676' },
  { id: 'tower_se', x: 32, y: 4.8, z: 32, w: 5.5, h: 9.6, d: 5.5, kind: 'arch', colorTint: '#c29e6d' },
  { id: 'tower_sw', x: -32, y: 4.8, z: 32, w: 5.5, h: 9.6, d: 5.5, kind: 'arch', colorTint: '#c29e6d' },

  // --- MID DIVIDER WALLS (creates Mid lane, A side, B side) ---
  // East divider (between Mid and Site A)
  { id: 'mid_wall_e1', x: 10, y: 2.4, z: -15, w: 2.2, h: 4.8, d: 14, kind: 'wall' },
  { id: 'mid_wall_e2', x: 10, y: 2.4, z: 10, w: 2.2, h: 4.8, d: 16, kind: 'wall' },
  // Arch lintel over A Connector (gap z: -8 to +2)
  { id: 'arch_a_conn', x: 10, y: 4.3, z: -3, w: 2.5, h: 1.5, d: 10, kind: 'arch' },

  // West divider (between Mid and Site B)
  { id: 'mid_wall_w1', x: -10, y: 2.4, z: -16, w: 2.2, h: 4.8, d: 14, kind: 'wall' },
  { id: 'mid_wall_w2', x: -10, y: 2.4, z: 10, w: 2.2, h: 4.8, d: 16, kind: 'wall' },
  // Arch lintel over B Connector (gap z: -9 to +2)
  { id: 'arch_b_conn', x: -10, y: 4.3, z: -3.5, w: 2.5, h: 1.5, d: 11, kind: 'arch' },

  // Mid double doors (classic sniper peek gap right at X=0, Z=-4!)
  { id: 'mid_door_l', x: -5.2, y: 2.0, z: -4, w: 6.4, h: 4.0, d: 0.9, kind: 'door' },
  { id: 'mid_door_r', x: 5.2, y: 2.0, z: -4, w: 6.4, h: 4.0, d: 0.9, kind: 'door' },
  { id: 'mid_door_top', x: 0, y: 4.5, z: -4, w: 18, h: 1.2, d: 1.4, kind: 'arch' },

  // Mid cover crates (Xbox equivalent)
  { id: 'mid_xbox_1', x: -2.4, y: 0.85, z: 6.5, w: 2.2, h: 1.7, d: 2.2, kind: 'crate', walkableTop: true },
  { id: 'mid_xbox_2', x: 3.0, y: 0.65, z: 12.0, w: 2.4, h: 1.3, d: 1.8, kind: 'crate', walkableTop: true },
  { id: 'mid_crate_n', x: 2.8, y: 0.85, z: -13.5, w: 2.2, h: 1.7, d: 2.0, kind: 'crate', walkableTop: true },

  // --- CT SPAWN COVER (framed wide so spawns look cleanly down Mid) ---
  { id: 'ct_barrier_1', x: -7.8, y: 0.72, z: -22.5, w: 2.8, h: 1.44, d: 1.0, kind: 'barrier' },
  { id: 'ct_barrier_2', x: 7.8, y: 0.72, z: -22.5, w: 2.8, h: 1.44, d: 1.0, kind: 'barrier' },
  { id: 'ct_pillar_c', x: 0, y: 2.2, z: -26, w: 2.2, h: 4.4, d: 2.2, kind: 'pillar' },

  // --- T SPAWN COVER ---
  { id: 't_crate_l', x: -7.0, y: 0.85, z: 22.5, w: 2.6, h: 1.7, d: 2.2, kind: 'crate', walkableTop: true },
  { id: 't_crate_r', x: 7.0, y: 0.85, z: 22.5, w: 2.6, h: 1.7, d: 2.2, kind: 'crate', walkableTop: true },
  { id: 't_wall_low', x: 0, y: 0.65, z: 19.5, w: 4.8, h: 1.3, d: 1.0, kind: 'barrier' },

  // --- SITE A (EAST, X = 12..32, Z = -22..8) ---
  // Elevated A platform
  { id: 'a_plat', x: 22.5, y: 0.35, z: -10.5, w: 12, h: 0.7, d: 12, kind: 'platform', walkableTop: true },
  // Triple stack crates on A
  { id: 'a_triple_1', x: 20.5, y: 1.55, z: -12.5, w: 1.9, h: 1.7, d: 1.9, kind: 'crate', walkableTop: true },
  { id: 'a_triple_2', x: 22.6, y: 1.55, z: -12.5, w: 1.9, h: 1.7, d: 1.9, kind: 'crate', walkableTop: true },
  { id: 'a_triple_3', x: 21.5, y: 3.15, z: -12.5, w: 1.7, h: 1.5, d: 1.7, kind: 'crate', walkableTop: true },
  // Firebox / Ninja crate on A
  { id: 'a_firebox', x: 26.8, y: 1.5, z: -7.5, w: 2.2, h: 1.6, d: 2.2, kind: 'crate', walkableTop: true },
  // A Long corner block (creates tactical A-Long choke)
  { id: 'a_long_wall', x: 21.5, y: 2.2, z: 9.5, w: 11, h: 4.4, d: 2.2, kind: 'wall' },
  { id: 'a_long_crate', x: 26.5, y: 0.9, z: 16.5, w: 2.6, h: 1.8, d: 2.4, kind: 'crate', walkableTop: true },
  // A CT Ramp pillar
  { id: 'a_pillar_n', x: 16.5, y: 2.4, z: -20.5, w: 2.4, h: 4.8, d: 2.4, kind: 'pillar' },
  { id: 'a_pillar_e', x: 28.5, y: 2.4, z: -19.5, w: 2.4, h: 4.8, d: 2.4, kind: 'pillar' },

  // --- SITE B (WEST, X = -32..-12, Z = -22..8) ---
  // Elevated B platform
  { id: 'b_plat', x: -23, y: 0.35, z: -11, w: 11, h: 0.7, d: 11, kind: 'platform', walkableTop: true },
  // Central B cover crates (Double stack)
  { id: 'b_box_1', x: -22.5, y: 1.55, z: -10.5, w: 2.3, h: 1.7, d: 2.3, kind: 'crate', walkableTop: true },
  { id: 'b_box_2', x: -25.2, y: 1.4, z: -13.4, w: 2.0, h: 1.4, d: 2.0, kind: 'crate', walkableTop: true },
  // B Tunnel divider wall
  { id: 'b_tun_wall', x: -21.5, y: 2.2, z: 9.5, w: 11.5, h: 4.4, d: 2.2, kind: 'wall' },
  { id: 'b_tun_arch', x: -29.8, y: 4.2, z: 9.5, w: 6.2, h: 1.6, d: 2.4, kind: 'arch' },
  // B Tunnel entry crate
  { id: 'b_tun_crate', x: -25.5, y: 0.85, z: 16.5, w: 2.4, h: 1.7, d: 2.4, kind: 'crate', walkableTop: true },
  // B Stone pillars
  { id: 'b_pillar_1', x: -16.5, y: 2.4, z: -19.5, w: 2.2, h: 4.8, d: 2.2, kind: 'pillar' },
  { id: 'b_pillar_2', x: -29.0, y: 2.4, z: -6.0, w: 2.2, h: 4.8, d: 2.2, kind: 'pillar' },
  // Back site cover
  { id: 'b_back_wall', x: -22.5, y: 1.0, z: -23.0, w: 5.5, h: 2.0, d: 1.1, kind: 'barrier' },
];

export const BOMB_SITES: BombSite[] = [
  { id: 'A', x: 22.5, y: 0.7, z: -8.0, radius: 4.6 },
  { id: 'B', x: -22.5, y: 0.7, z: -8.5, radius: 4.6 },
];

// Spawn points facing clear open lanes (never facing a wall!)
// Yaw: 0 faces -Z (North), PI faces +Z (South)
export const SPAWN_POINTS: Record<Team, Array<{ x: number; y: number; z: number; yaw: number }>> = {
  CT: [
    { x: -4.2, y: 0, z: -29.0, yaw: Math.PI },
    { x: 4.2, y: 0, z: -29.0, yaw: Math.PI },
    { x: -1.8, y: 0, z: -30.2, yaw: Math.PI },
    { x: 1.8, y: 0, z: -30.2, yaw: Math.PI },
    { x: 0.0, y: 0, z: -21.0, yaw: Math.PI },
  ],
  T: [
    { x: -4.5, y: 0, z: 28.5, yaw: 0 },
    { x: 4.5, y: 0, z: 28.5, yaw: 0 },
    { x: -1.8, y: 0, z: 29.5, yaw: 0 },
    { x: 1.8, y: 0, z: 29.5, yaw: 0 },
    { x: 0.0, y: 0, z: 24.5, yaw: 0 },
  ],
};

// Tactical navigation graph for smart bot routing
export const WAYPOINTS: Waypoint[] = [
  { id: 't_spawn', x: 0, y: 0, z: 26, zone: 't', neighbors: ['t_mid', 'a_long_s', 'b_tun_s'] },
  { id: 't_mid', x: 0, y: 0, z: 14, zone: 'mid', neighbors: ['t_spawn', 'mid_south', 'a_long_s', 'b_tun_s'] },
  { id: 'mid_south', x: 0, y: 0, z: 3, zone: 'mid', neighbors: ['t_mid', 'mid_north', 'a_conn', 'b_conn'] },
  { id: 'mid_north', x: 0, y: 0, z: -11, zone: 'mid', neighbors: ['mid_south', 'ct_spawn', 'a_conn', 'b_conn'] },
  { id: 'ct_spawn', x: 0, y: 0, z: -20, zone: 'ct', neighbors: ['mid_north', 'a_ct', 'b_ct'] },

  { id: 'a_conn', x: 10, y: 0, z: -3, zone: 'conn', neighbors: ['mid_south', 'mid_north', 'a_site'] },
  { id: 'a_long_s', x: 19, y: 0, z: 20, zone: 'a_long', neighbors: ['t_spawn', 't_mid', 'a_long_n'] },
  { id: 'a_long_n', x: 29.5, y: 0, z: 10, zone: 'a_long', neighbors: ['a_long_s', 'a_site'] },
  { id: 'a_site', x: 22.5, y: 0.7, z: -6.5, zone: 'a', neighbors: ['a_conn', 'a_long_n', 'a_ct'] },
  { id: 'a_ct', x: 21, y: 0, z: -21, zone: 'ct', neighbors: ['a_site', 'ct_spawn'] },

  { id: 'b_conn', x: -10, y: 0, z: -3.5, zone: 'conn', neighbors: ['mid_south', 'mid_north', 'b_site'] },
  { id: 'b_tun_s', x: -19, y: 0, z: 20, zone: 'b_tunnel', neighbors: ['t_spawn', 't_mid', 'b_tun_n'] },
  { id: 'b_tun_n', x: -29.5, y: 0, z: 9.5, zone: 'b_tunnel', neighbors: ['b_tun_s', 'b_site'] },
  { id: 'b_site', x: -22.5, y: 0.7, z: -7.0, zone: 'b', neighbors: ['b_conn', 'b_tun_n', 'b_ct'] },
  { id: 'b_ct', x: -21, y: 0, z: -21, zone: 'ct', neighbors: ['b_site', 'ct_spawn'] },
];

export const BOT_NAMES_CT = [
  'Сокол',
  'Кречет',
  'Беркут',
  'Вега',
  'Грифон',
  'Титан',
  'Барс',
  'Спектр',
];

export const BOT_NAMES_T = [
  'Фантом',
  'Кобра',
  'Скорпион',
  'Вулкан',
  'Шакал',
  'Мираж',
  'Клык',
  'Пепел',
];

export function isPointInBombSite(x: number, z: number): 'A' | 'B' | null {
  for (const site of BOMB_SITES) {
    const dx = x - site.x;
    const dz = z - site.z;
    if (dx * dx + dz * dz <= site.radius * site.radius) {
      return site.id;
    }
  }
  return null;
}

export function getGroundHeightAt(x: number, z: number, currentY = 0): number {
  let highest = 0;
  for (const box of MAP_BOXES) {
    if (!box.walkableTop) continue;
    const topY = box.y + box.h / 2;
    if (topY > currentY + 0.78) continue; // too high to step up without jumping
    const halfW = box.w / 2 + 0.28;
    const halfD = box.d / 2 + 0.28;
    if (Math.abs(x - box.x) <= halfW && Math.abs(z - box.z) <= halfD) {
      if (topY > highest) highest = topY;
    }
  }
  return highest;
}
