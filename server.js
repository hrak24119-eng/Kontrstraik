// server.ts
import express from "express";
import http from "http";
import os from "os";
import path from "path";
import fs from "fs";
import { WebSocket, WebSocketServer } from "ws";

// src/game/mapData.ts
var MAP_HALF_SIZE = 34;
var MAP_BOXES = [
  // Outer perimeter bastion walls
  { id: "wall_n", x: 0, y: 2.8, z: -34, w: 70, h: 5.6, d: 2, kind: "wall" },
  { id: "wall_s", x: 0, y: 2.8, z: 34, w: 70, h: 5.6, d: 2, kind: "wall" },
  { id: "wall_w", x: -34, y: 2.8, z: 0, w: 2, h: 5.6, d: 68, kind: "wall" },
  { id: "wall_e", x: 34, y: 2.8, z: 0, w: 2, h: 5.6, d: 68, kind: "wall" },
  // Perimeter parapet towers (tall landmarks visible from spawns)
  { id: "tower_ne", x: 32, y: 5.2, z: -32, w: 5.5, h: 10.4, d: 5.5, kind: "arch", colorTint: "#c9a676" },
  { id: "tower_nw", x: -32, y: 5.2, z: -32, w: 5.5, h: 10.4, d: 5.5, kind: "arch", colorTint: "#c9a676" },
  { id: "tower_se", x: 32, y: 4.8, z: 32, w: 5.5, h: 9.6, d: 5.5, kind: "arch", colorTint: "#c29e6d" },
  { id: "tower_sw", x: -32, y: 4.8, z: 32, w: 5.5, h: 9.6, d: 5.5, kind: "arch", colorTint: "#c29e6d" },
  // --- MID DIVIDER WALLS (creates Mid lane, A side, B side) ---
  // East divider (between Mid and Site A)
  { id: "mid_wall_e1", x: 10, y: 2.4, z: -15, w: 2.2, h: 4.8, d: 14, kind: "wall" },
  { id: "mid_wall_e2", x: 10, y: 2.4, z: 10, w: 2.2, h: 4.8, d: 16, kind: "wall" },
  // Arch lintel over A Connector (gap z: -8 to +2)
  { id: "arch_a_conn", x: 10, y: 4.3, z: -3, w: 2.5, h: 1.5, d: 10, kind: "arch" },
  // West divider (between Mid and Site B)
  { id: "mid_wall_w1", x: -10, y: 2.4, z: -16, w: 2.2, h: 4.8, d: 14, kind: "wall" },
  { id: "mid_wall_w2", x: -10, y: 2.4, z: 10, w: 2.2, h: 4.8, d: 16, kind: "wall" },
  // Arch lintel over B Connector (gap z: -9 to +2)
  { id: "arch_b_conn", x: -10, y: 4.3, z: -3.5, w: 2.5, h: 1.5, d: 11, kind: "arch" },
  // Mid double doors (classic sniper peek gap right at X=0, Z=-4!)
  { id: "mid_door_l", x: -5.2, y: 2, z: -4, w: 6.4, h: 4, d: 0.9, kind: "door" },
  { id: "mid_door_r", x: 5.2, y: 2, z: -4, w: 6.4, h: 4, d: 0.9, kind: "door" },
  { id: "mid_door_top", x: 0, y: 4.5, z: -4, w: 18, h: 1.2, d: 1.4, kind: "arch" },
  // Mid cover crates (Xbox equivalent)
  { id: "mid_xbox_1", x: -2.4, y: 0.85, z: 6.5, w: 2.2, h: 1.7, d: 2.2, kind: "crate", walkableTop: true },
  { id: "mid_xbox_2", x: 3, y: 0.65, z: 12, w: 2.4, h: 1.3, d: 1.8, kind: "crate", walkableTop: true },
  { id: "mid_crate_n", x: 2.8, y: 0.85, z: -13.5, w: 2.2, h: 1.7, d: 2, kind: "crate", walkableTop: true },
  // --- CT SPAWN COVER (framed wide so spawns look cleanly down Mid) ---
  { id: "ct_barrier_1", x: -7.8, y: 0.72, z: -22.5, w: 2.8, h: 1.44, d: 1, kind: "barrier" },
  { id: "ct_barrier_2", x: 7.8, y: 0.72, z: -22.5, w: 2.8, h: 1.44, d: 1, kind: "barrier" },
  { id: "ct_pillar_c", x: 0, y: 2.2, z: -26, w: 2.2, h: 4.4, d: 2.2, kind: "pillar" },
  // --- T SPAWN COVER ---
  { id: "t_crate_l", x: -7, y: 0.85, z: 22.5, w: 2.6, h: 1.7, d: 2.2, kind: "crate", walkableTop: true },
  { id: "t_crate_r", x: 7, y: 0.85, z: 22.5, w: 2.6, h: 1.7, d: 2.2, kind: "crate", walkableTop: true },
  { id: "t_wall_low", x: 0, y: 0.65, z: 19.5, w: 4.8, h: 1.3, d: 1, kind: "barrier" },
  // --- SITE A (EAST, X = 12..32, Z = -22..8) ---
  // Elevated A platform
  { id: "a_plat", x: 22.5, y: 0.35, z: -10.5, w: 12, h: 0.7, d: 12, kind: "platform", walkableTop: true },
  // Triple stack crates on A
  { id: "a_triple_1", x: 20.5, y: 1.55, z: -12.5, w: 1.9, h: 1.7, d: 1.9, kind: "crate", walkableTop: true },
  { id: "a_triple_2", x: 22.6, y: 1.55, z: -12.5, w: 1.9, h: 1.7, d: 1.9, kind: "crate", walkableTop: true },
  { id: "a_triple_3", x: 21.5, y: 3.15, z: -12.5, w: 1.7, h: 1.5, d: 1.7, kind: "crate", walkableTop: true },
  // Firebox / Ninja crate on A
  { id: "a_firebox", x: 26.8, y: 1.5, z: -7.5, w: 2.2, h: 1.6, d: 2.2, kind: "crate", walkableTop: true },
  // A Long corner block (creates tactical A-Long choke)
  { id: "a_long_wall", x: 21.5, y: 2.2, z: 9.5, w: 11, h: 4.4, d: 2.2, kind: "wall" },
  { id: "a_long_crate", x: 26.5, y: 0.9, z: 16.5, w: 2.6, h: 1.8, d: 2.4, kind: "crate", walkableTop: true },
  // A CT Ramp pillar
  { id: "a_pillar_n", x: 16.5, y: 2.4, z: -20.5, w: 2.4, h: 4.8, d: 2.4, kind: "pillar" },
  { id: "a_pillar_e", x: 28.5, y: 2.4, z: -19.5, w: 2.4, h: 4.8, d: 2.4, kind: "pillar" },
  // --- SITE B (WEST, X = -32..-12, Z = -22..8) ---
  // Elevated B platform
  { id: "b_plat", x: -23, y: 0.35, z: -11, w: 11, h: 0.7, d: 11, kind: "platform", walkableTop: true },
  // Central B cover crates (Double stack)
  { id: "b_box_1", x: -22.5, y: 1.55, z: -10.5, w: 2.3, h: 1.7, d: 2.3, kind: "crate", walkableTop: true },
  { id: "b_box_2", x: -25.2, y: 1.4, z: -13.4, w: 2, h: 1.4, d: 2, kind: "crate", walkableTop: true },
  // B Tunnel divider wall
  { id: "b_tun_wall", x: -21.5, y: 2.2, z: 9.5, w: 11.5, h: 4.4, d: 2.2, kind: "wall" },
  { id: "b_tun_arch", x: -29.8, y: 4.2, z: 9.5, w: 6.2, h: 1.6, d: 2.4, kind: "arch" },
  // B Tunnel entry crate
  { id: "b_tun_crate", x: -25.5, y: 0.85, z: 16.5, w: 2.4, h: 1.7, d: 2.4, kind: "crate", walkableTop: true },
  // B Stone pillars
  { id: "b_pillar_1", x: -16.5, y: 2.4, z: -19.5, w: 2.2, h: 4.8, d: 2.2, kind: "pillar" },
  { id: "b_pillar_2", x: -29, y: 2.4, z: -6, w: 2.2, h: 4.8, d: 2.2, kind: "pillar" },
  // Back site cover
  { id: "b_back_wall", x: -22.5, y: 1, z: -23, w: 5.5, h: 2, d: 1.1, kind: "barrier" }
];
var BOMB_SITES = [
  { id: "A", x: 22.5, y: 0.7, z: -8, radius: 4.6 },
  { id: "B", x: -22.5, y: 0.7, z: -8.5, radius: 4.6 }
];
var SPAWN_POINTS = {
  CT: [
    { x: -4.2, y: 0, z: -29, yaw: Math.PI },
    { x: 4.2, y: 0, z: -29, yaw: Math.PI },
    { x: -1.8, y: 0, z: -30.2, yaw: Math.PI },
    { x: 1.8, y: 0, z: -30.2, yaw: Math.PI },
    { x: 0, y: 0, z: -21, yaw: Math.PI }
  ],
  T: [
    { x: -4.5, y: 0, z: 28.5, yaw: 0 },
    { x: 4.5, y: 0, z: 28.5, yaw: 0 },
    { x: -1.8, y: 0, z: 29.5, yaw: 0 },
    { x: 1.8, y: 0, z: 29.5, yaw: 0 },
    { x: 0, y: 0, z: 24.5, yaw: 0 }
  ]
};
var WAYPOINTS = [
  { id: "t_spawn", x: 0, y: 0, z: 26, zone: "t", neighbors: ["t_mid", "a_long_s", "b_tun_s"] },
  { id: "t_mid", x: 0, y: 0, z: 14, zone: "mid", neighbors: ["t_spawn", "mid_south", "a_long_s", "b_tun_s"] },
  { id: "mid_south", x: 0, y: 0, z: 3, zone: "mid", neighbors: ["t_mid", "mid_north", "a_conn", "b_conn"] },
  { id: "mid_north", x: 0, y: 0, z: -11, zone: "mid", neighbors: ["mid_south", "ct_spawn", "a_conn", "b_conn"] },
  { id: "ct_spawn", x: 0, y: 0, z: -20, zone: "ct", neighbors: ["mid_north", "a_ct", "b_ct"] },
  { id: "a_conn", x: 10, y: 0, z: -3, zone: "conn", neighbors: ["mid_south", "mid_north", "a_site"] },
  { id: "a_long_s", x: 19, y: 0, z: 20, zone: "a_long", neighbors: ["t_spawn", "t_mid", "a_long_n"] },
  { id: "a_long_n", x: 29.5, y: 0, z: 10, zone: "a_long", neighbors: ["a_long_s", "a_site"] },
  { id: "a_site", x: 22.5, y: 0.7, z: -6.5, zone: "a", neighbors: ["a_conn", "a_long_n", "a_ct"] },
  { id: "a_ct", x: 21, y: 0, z: -21, zone: "ct", neighbors: ["a_site", "ct_spawn"] },
  { id: "b_conn", x: -10, y: 0, z: -3.5, zone: "conn", neighbors: ["mid_south", "mid_north", "b_site"] },
  { id: "b_tun_s", x: -19, y: 0, z: 20, zone: "b_tunnel", neighbors: ["t_spawn", "t_mid", "b_tun_n"] },
  { id: "b_tun_n", x: -29.5, y: 0, z: 9.5, zone: "b_tunnel", neighbors: ["b_tun_s", "b_site"] },
  { id: "b_site", x: -22.5, y: 0.7, z: -7, zone: "b", neighbors: ["b_conn", "b_tun_n", "b_ct"] },
  { id: "b_ct", x: -21, y: 0, z: -21, zone: "ct", neighbors: ["b_site", "ct_spawn"] }
];
var BOT_NAMES_CT = [
  "\u0421\u043E\u043A\u043E\u043B",
  "\u041A\u0440\u0435\u0447\u0435\u0442",
  "\u0411\u0435\u0440\u043A\u0443\u0442",
  "\u0412\u0435\u0433\u0430",
  "\u0413\u0440\u0438\u0444\u043E\u043D",
  "\u0422\u0438\u0442\u0430\u043D",
  "\u0411\u0430\u0440\u0441",
  "\u0421\u043F\u0435\u043A\u0442\u0440"
];
var BOT_NAMES_T = [
  "\u0424\u0430\u043D\u0442\u043E\u043C",
  "\u041A\u043E\u0431\u0440\u0430",
  "\u0421\u043A\u043E\u0440\u043F\u0438\u043E\u043D",
  "\u0412\u0443\u043B\u043A\u0430\u043D",
  "\u0428\u0430\u043A\u0430\u043B",
  "\u041C\u0438\u0440\u0430\u0436",
  "\u041A\u043B\u044B\u043A",
  "\u041F\u0435\u043F\u0435\u043B"
];
function isPointInBombSite(x, z) {
  for (const site of BOMB_SITES) {
    const dx = x - site.x;
    const dz = z - site.z;
    if (dx * dx + dz * dz <= site.radius * site.radius) {
      return site.id;
    }
  }
  return null;
}
function getGroundHeightAt(x, z, currentY = 0) {
  let highest = 0;
  for (const box of MAP_BOXES) {
    if (!box.walkableTop) continue;
    const topY = box.y + box.h / 2;
    if (topY > currentY + 0.78) continue;
    const halfW = box.w / 2 + 0.28;
    const halfD = box.d / 2 + 0.28;
    if (Math.abs(x - box.x) <= halfW && Math.abs(z - box.z) <= halfD) {
      if (topY > highest) highest = topY;
    }
  }
  return highest;
}

// src/game/weapons.ts
var WEAPONS = {
  knife: {
    id: "knife",
    name: "\u041D\u043E\u0436",
    shortName: "\u041D\u043E\u0436",
    category: "melee",
    slot: 3,
    price: 0,
    damage: 55,
    armorPenetration: 0.85,
    rangeModifier: 1,
    rpm: 120,
    automatic: true,
    magSize: 1,
    reserveAmmo: 0,
    reloadTime: 0,
    moveSpeed: 7.4,
    killReward: 1500,
    baseSpread: 0,
    moveInaccuracy: 0,
    crouchFactor: 1,
    recoilScale: 0,
    sprayPattern: [[0, 0]],
    description: "\u0422\u0430\u043A\u0442\u0438\u0447\u0435\u0441\u043A\u0438\u0439 \u0431\u043E\u0435\u0432\u043E\u0439 \u043D\u043E\u0436. \u041C\u0430\u043A\u0441\u0438\u043C\u0430\u043B\u044C\u043D\u0430\u044F \u0441\u043A\u043E\u0440\u043E\u0441\u0442\u044C \u0431\u0435\u0433\u0430 \u0438 \u0431\u044B\u0441\u0442\u0440\u044B\u0439 \u0443\u0434\u0430\u0440 \u0432\u0431\u043B\u0438\u0437\u0438.",
    stats: { damage: 55, accuracy: 100, fireRate: 52, mobility: 100 }
  },
  usp: {
    id: "usp",
    name: "USP-T \u0413\u043B\u0443\u0448\u0438\u0442\u0435\u043B\u044C",
    shortName: "USP-T",
    category: "pistol",
    slot: 2,
    price: 200,
    teamLock: "CT",
    damage: 35,
    armorPenetration: 0.505,
    rangeModifier: 0.91,
    rpm: 352,
    automatic: false,
    magSize: 12,
    reserveAmmo: 24,
    reloadTime: 1.9,
    moveSpeed: 6.9,
    killReward: 300,
    baseSpread: 6e-3,
    moveInaccuracy: 0.032,
    crouchFactor: 0.72,
    recoilScale: 0.7,
    sprayPattern: [
      [0, 0],
      [1.4, -0.2],
      [2.4, 0.3],
      [3.1, -0.4],
      [3.6, 0.5],
      [4, -0.3],
      [4.2, 0.2],
      [4.3, -0.5],
      [4.4, 0.4],
      [4.4, -0.2]
    ],
    description: "\u0422\u043E\u0447\u043D\u044B\u0439 \u043F\u0438\u0441\u0442\u043E\u043B\u0435\u0442 \u0441\u043F\u0435\u0446\u043D\u0430\u0437\u0430 \u0441 \u0433\u043B\u0443\u0448\u0438\u0442\u0435\u043B\u0435\u043C. \u0421\u043C\u0435\u0440\u0442\u0435\u043B\u0435\u043D \u0432 \u0433\u043E\u043B\u043E\u0432\u0443 \u0431\u0435\u0437 \u0448\u043B\u0435\u043C\u0430.",
    stats: { damage: 35, accuracy: 86, fireRate: 52, mobility: 94 }
  },
  glock: {
    id: "glock",
    name: "G18-S \u041A\u043E\u043C\u043F\u0430\u043A\u0442",
    shortName: "G18-S",
    category: "pistol",
    slot: 2,
    price: 200,
    teamLock: "T",
    damage: 28,
    armorPenetration: 0.47,
    rangeModifier: 0.85,
    rpm: 400,
    automatic: false,
    magSize: 20,
    reserveAmmo: 60,
    reloadTime: 2,
    moveSpeed: 6.95,
    killReward: 300,
    baseSpread: 9e-3,
    moveInaccuracy: 0.025,
    crouchFactor: 0.78,
    recoilScale: 0.65,
    sprayPattern: [
      [0, 0],
      [1.1, 0.2],
      [2, -0.3],
      [2.7, 0.4],
      [3.2, -0.4],
      [3.5, 0.3],
      [3.8, -0.2],
      [4, 0.5],
      [4.1, -0.4],
      [4.2, 0.2]
    ],
    description: "\u0412\u043C\u0435\u0441\u0442\u0438\u0442\u0435\u043B\u044C\u043D\u044B\u0439 \u043C\u0430\u0433\u0430\u0437\u0438\u043D \u0438 \u0432\u044B\u0441\u043E\u043A\u0430\u044F \u043C\u043E\u0431\u0438\u043B\u044C\u043D\u043E\u0441\u0442\u044C \u0434\u043B\u044F \u0430\u0442\u0430\u043A\u0438.",
    stats: { damage: 28, accuracy: 74, fireRate: 60, mobility: 95 }
  },
  p250: {
    id: "p250",
    name: "P250-X \u0422\u0430\u043A\u0442\u0438\u0447\u0435\u0441\u043A\u0438\u0439",
    shortName: "P250-X",
    category: "pistol",
    slot: 2,
    price: 300,
    damage: 38,
    armorPenetration: 0.64,
    rangeModifier: 0.85,
    rpm: 400,
    automatic: false,
    magSize: 13,
    reserveAmmo: 26,
    reloadTime: 2,
    moveSpeed: 6.9,
    killReward: 300,
    baseSpread: 85e-4,
    moveInaccuracy: 0.036,
    crouchFactor: 0.74,
    recoilScale: 0.85,
    sprayPattern: [
      [0, 0],
      [1.8, -0.3],
      [3.1, 0.4],
      [4, -0.5],
      [4.6, 0.4],
      [5, -0.3],
      [5.2, 0.5],
      [5.4, -0.4]
    ],
    description: "\u0411\u044E\u0434\u0436\u0435\u0442\u043D\u044B\u0439 \u0431\u0440\u043E\u043D\u0435\u0431\u043E\u0439\u043D\u044B\u0439 \u043F\u0438\u0441\u0442\u043E\u043B\u0435\u0442 \u0434\u043B\u044F \u044D\u043A\u043E-\u0440\u0430\u0443\u043D\u0434\u043E\u0432.",
    stats: { damage: 42, accuracy: 72, fireRate: 58, mobility: 94 }
  },
  deagle: {
    id: "deagle",
    name: "Deagle-50 \u041C\u0430\u0433\u043D\u0443\u043C",
    shortName: "Deagle-50",
    category: "pistol",
    slot: 2,
    price: 700,
    damage: 58,
    armorPenetration: 0.93,
    rangeModifier: 0.84,
    rpm: 267,
    automatic: false,
    magSize: 7,
    reserveAmmo: 35,
    reloadTime: 2.2,
    moveSpeed: 6.6,
    killReward: 300,
    baseSpread: 55e-4,
    moveInaccuracy: 0.085,
    crouchFactor: 0.65,
    recoilScale: 1.5,
    sprayPattern: [
      [0, 0],
      [4.5, -0.5],
      [7.8, 0.8],
      [10, -1.2],
      [11.5, 1],
      [12.2, -0.9],
      [12.5, 0.7]
    ],
    description: "\u041E\u0434\u0438\u043D \u0442\u043E\u0447\u043D\u044B\u0439 \u0432\u044B\u0441\u0442\u0440\u0435\u043B \u0432 \u0433\u043E\u043B\u043E\u0432\u0443 \u043F\u0440\u043E\u0431\u0438\u0432\u0430\u0435\u0442 \u043B\u044E\u0431\u043E\u0439 \u0448\u043B\u0435\u043C.",
    stats: { damage: 78, accuracy: 82, fireRate: 38, mobility: 88 }
  },
  mp7: {
    id: "mp7",
    name: "MP7-V \u0428\u0442\u0443\u0440\u043C\u043E\u0432\u043E\u0439",
    shortName: "MP7-V",
    category: "smg",
    slot: 1,
    price: 1500,
    damage: 29,
    armorPenetration: 0.625,
    rangeModifier: 0.85,
    rpm: 750,
    automatic: true,
    magSize: 30,
    reserveAmmo: 120,
    reloadTime: 2.4,
    moveSpeed: 6.6,
    killReward: 600,
    baseSpread: 0.011,
    moveInaccuracy: 0.022,
    crouchFactor: 0.78,
    recoilScale: 0.78,
    sprayPattern: [
      [0, 0],
      [0.9, 0.1],
      [1.9, -0.2],
      [2.8, 0.4],
      [3.6, -0.6],
      [4.3, -1.1],
      [4.8, -1.6],
      [5.1, -0.8],
      [5.3, 0.4],
      [5.4, 1.5],
      [5.3, 2.1],
      [5.2, 1.4],
      [5.1, 0.2],
      [5.1, -1],
      [5.2, -1.8]
    ],
    description: "\u041F\u043E\u0432\u044B\u0448\u0435\u043D\u043D\u0430\u044F \u043D\u0430\u0433\u0440\u0430\u0434\u0430 \u0437\u0430 \u0443\u0431\u0438\u0439\u0441\u0442\u0432\u043E ($600) \u0438 \u0443\u0432\u0435\u0440\u0435\u043D\u043D\u0430\u044F \u0441\u0442\u0440\u0435\u043B\u044C\u0431\u0430 \u043D\u0430 \u0445\u043E\u0434\u0443.",
    stats: { damage: 34, accuracy: 68, fireRate: 84, mobility: 90 }
  },
  p90: {
    id: "p90",
    name: "P90-Pro \u0411\u0443\u043B\u043B\u043F\u0430\u043F",
    shortName: "P90-Pro",
    category: "smg",
    slot: 1,
    price: 2350,
    damage: 26,
    armorPenetration: 0.69,
    rangeModifier: 0.86,
    rpm: 857,
    automatic: true,
    magSize: 50,
    reserveAmmo: 100,
    reloadTime: 2.9,
    moveSpeed: 6.65,
    killReward: 300,
    baseSpread: 0.014,
    moveInaccuracy: 0.02,
    crouchFactor: 0.82,
    recoilScale: 0.75,
    sprayPattern: [
      [0, 0],
      [0.8, 0.2],
      [1.6, 0.5],
      [2.4, 0.2],
      [3.2, -0.4],
      [3.9, -1.2],
      [4.4, -1.9],
      [4.7, -1.4],
      [4.8, -0.2],
      [4.9, 1.1],
      [4.9, 2],
      [4.8, 1.8],
      [4.7, 0.6],
      [4.8, -0.8],
      [4.9, -1.6]
    ],
    description: "50 \u043F\u0430\u0442\u0440\u043E\u043D\u043E\u0432 \u0432 \u043C\u0430\u0433\u0430\u0437\u0438\u043D\u0435 \u0438 \u0448\u043A\u0432\u0430\u043B\u044C\u043D\u044B\u0439 \u0442\u0435\u043C\u043F \u0441\u0442\u0440\u0435\u043B\u044C\u0431\u044B \u0432 \u0443\u043F\u043E\u0440.",
    stats: { damage: 31, accuracy: 60, fireRate: 94, mobility: 91 }
  },
  famas: {
    id: "famas",
    name: "FAMAS-R \u0422\u0430\u043A\u0442\u0438\u043A",
    shortName: "FAMAS-R",
    category: "rifle",
    slot: 1,
    price: 2050,
    teamLock: "CT",
    damage: 30,
    armorPenetration: 0.7,
    rangeModifier: 0.96,
    rpm: 666,
    automatic: true,
    magSize: 25,
    reserveAmmo: 90,
    reloadTime: 2.7,
    moveSpeed: 6.45,
    killReward: 300,
    baseSpread: 8e-3,
    moveInaccuracy: 0.068,
    crouchFactor: 0.68,
    recoilScale: 0.9,
    sprayPattern: [
      [0, 0],
      [1.2, -0.2],
      [2.4, 0.3],
      [3.5, -0.5],
      [4.5, -1.1],
      [5.2, -0.4],
      [5.7, 0.9],
      [6, 1.9],
      [6.1, 2.3],
      [6, 1.2],
      [5.9, -0.4],
      [5.9, -1.8],
      [6, -2.5],
      [6.1, -1.7],
      [6.2, -0.3]
    ],
    description: "\u0414\u043E\u0441\u0442\u0443\u043F\u043D\u0430\u044F \u0448\u0442\u0443\u0440\u043C\u043E\u0432\u0430\u044F \u0432\u0438\u043D\u0442\u043E\u0432\u043A\u0430 \u0434\u043B\u044F \u0444\u043E\u0440\u0441-\u0431\u0430\u0435\u0432 \u0437\u0430 \u0437\u0430\u0449\u0438\u0442\u0443.",
    stats: { damage: 50, accuracy: 74, fireRate: 76, mobility: 83 }
  },
  ak47: {
    id: "ak47",
    name: "AK-47M \u0412\u0443\u043B\u043A\u0430\u043D",
    shortName: "AK-47M",
    category: "rifle",
    slot: 1,
    price: 2700,
    teamLock: "T",
    damage: 36,
    armorPenetration: 0.775,
    rangeModifier: 0.98,
    rpm: 600,
    automatic: true,
    magSize: 30,
    reserveAmmo: 90,
    reloadTime: 2.5,
    moveSpeed: 6.3,
    killReward: 300,
    baseSpread: 55e-4,
    moveInaccuracy: 0.088,
    crouchFactor: 0.62,
    recoilScale: 1,
    sprayPattern: [
      [0, 0],
      [1.5, 0.1],
      [3.2, -0.2],
      [4.8, 0.3],
      [6.3, -0.5],
      [7.4, -1.2],
      [8.1, -2.2],
      [8.3, -3.4],
      [8.2, -2.6],
      [8, -0.5],
      [7.9, 1.8],
      [8, 3.6],
      [8.1, 4.4],
      [8.2, 3.1],
      [8.1, 0.9],
      [8, -1.4],
      [8.1, -3.2],
      [8.2, -4],
      [8.2, -2.4],
      [8.1, -0.2]
    ],
    description: "\u041B\u0435\u0433\u0435\u043D\u0434\u0430\u0440\u043D\u044B\u0439 \u043A\u0430\u043B\u0438\u0431\u0440: \u0433\u0430\u0440\u0430\u043D\u0442\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u043E\u0435 \u0443\u0431\u0438\u0439\u0441\u0442\u0432\u043E \u0441 1 \u0432\u044B\u0441\u0442\u0440\u0435\u043B\u0430 \u0432 \u0433\u043E\u043B\u043E\u0432\u0443.",
    stats: { damage: 72, accuracy: 78, fireRate: 70, mobility: 78 }
  },
  m4a4: {
    id: "m4a4",
    name: "M4A4-S \u0421\u043F\u0435\u0446\u043D\u0430\u0437",
    shortName: "M4A4-S",
    category: "rifle",
    slot: 1,
    price: 3e3,
    teamLock: "CT",
    damage: 33,
    armorPenetration: 0.7,
    rangeModifier: 0.97,
    rpm: 666,
    automatic: true,
    magSize: 30,
    reserveAmmo: 90,
    reloadTime: 2.6,
    moveSpeed: 6.45,
    killReward: 300,
    baseSpread: 45e-4,
    moveInaccuracy: 0.075,
    crouchFactor: 0.62,
    recoilScale: 0.85,
    sprayPattern: [
      [0, 0],
      [1.2, 0.1],
      [2.4, -0.1],
      [3.6, 0.2],
      [4.7, -0.4],
      [5.5, -1],
      [6, -1.8],
      [6.2, -2.4],
      [6.2, -1.2],
      [6.1, 0.6],
      [6.1, 2.2],
      [6.2, 3.1],
      [6.3, 2.4],
      [6.2, 0.8],
      [6.1, -0.9],
      [6.1, -2.1],
      [6.2, -2.6],
      [6.3, -1.6],
      [6.2, 0.1],
      [6.1, 1.4]
    ],
    description: "\u0412\u044B\u0441\u043E\u043A\u0430\u044F \u0441\u043A\u043E\u0440\u043E\u0441\u0442\u0440\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u044C \u0438 \u043F\u0440\u0435\u0434\u0441\u043A\u0430\u0437\u0443\u0435\u043C\u044B\u0439 \u043A\u043E\u043D\u0442\u0440\u043E\u043B\u044C \u043E\u0442\u0434\u0430\u0447\u0438.",
    stats: { damage: 64, accuracy: 86, fireRate: 78, mobility: 82 }
  },
  ssg08: {
    id: "ssg08",
    name: "SSG-08 \u0420\u0430\u0437\u0432\u0435\u0434\u0447\u0438\u043A",
    shortName: "SSG-08",
    category: "sniper",
    slot: 1,
    price: 1700,
    damage: 88,
    armorPenetration: 0.85,
    rangeModifier: 0.98,
    rpm: 48,
    automatic: false,
    magSize: 10,
    reserveAmmo: 90,
    reloadTime: 2.8,
    moveSpeed: 6.75,
    killReward: 300,
    baseSpread: 0.042,
    // unscoped
    moveInaccuracy: 0.065,
    crouchFactor: 0.55,
    recoilScale: 1.4,
    sprayPattern: [[0, 0], [4.5, 0.3]],
    hasScope: true,
    scopeFov: [34, 15],
    description: "\u041B\u0451\u0433\u043A\u0430\u044F \u0441\u043D\u0430\u0439\u043F\u0435\u0440\u0441\u043A\u0430\u044F \u0432\u0438\u043D\u0442\u043E\u0432\u043A\u0430. \u0422\u043E\u0447\u043D\u0430 \u0434\u0430\u0436\u0435 \u043F\u0440\u0438 \u043F\u0438\u043A\u0430\u0445 \u043D\u0430 \u0441\u043A\u043E\u0440\u043E\u0441\u0442\u0438.",
    stats: { damage: 85, accuracy: 92, fireRate: 22, mobility: 92 }
  },
  awp: {
    id: "awp",
    name: "AWP-X \u041C\u0430\u0433\u043D\u0443\u043C",
    shortName: "AWP-X",
    category: "sniper",
    slot: 1,
    price: 4750,
    damage: 115,
    armorPenetration: 0.975,
    rangeModifier: 0.99,
    rpm: 41,
    automatic: false,
    magSize: 5,
    reserveAmmo: 30,
    reloadTime: 3.1,
    moveSpeed: 5.75,
    killReward: 100,
    baseSpread: 0.065,
    // unscoped
    moveInaccuracy: 0.12,
    crouchFactor: 0.5,
    recoilScale: 2.2,
    sprayPattern: [[0, 0], [6.5, -0.4]],
    hasScope: true,
    scopeFov: [26, 10],
    description: "\u041B\u0435\u0433\u0435\u043D\u0434\u0430\u0440\u043D\u0430\u044F \u0432\u0438\u043D\u0442\u043E\u0432\u043A\u0430 \u0441 \u0434\u0432\u043E\u0439\u043D\u044B\u043C \u0437\u0443\u043C\u043E\u043C. 1 \u0432\u044B\u0441\u0442\u0440\u0435\u043B \u0432 \u0442\u0435\u043B\u043E \u2014 \u0444\u0440\u0430\u0433.",
    stats: { damage: 100, accuracy: 98, fireRate: 16, mobility: 62 }
  }
};
var GRENADES = {
  he: {
    id: "he",
    name: "\u041E\u0441\u043A\u043E\u043B\u043E\u0447\u043D\u0430\u044F (HE)",
    shortName: "\u041E\u0441\u043A.",
    price: 300,
    description: "\u041D\u0430\u043D\u043E\u0441\u0438\u0442 \u0434\u043E 98 \u0443\u0440\u043E\u043D\u0430 \u043F\u043E \u043F\u043B\u043E\u0449\u0430\u0434\u0438 \u0441 \u043E\u0442\u0431\u0440\u0430\u0441\u044B\u0432\u0430\u043D\u0438\u0435\u043C.",
    color: "#ef4444"
  },
  flash: {
    id: "flash",
    name: "\u0421\u0432\u0435\u0442\u043E\u0448\u0443\u043C\u043E\u0432\u0430\u044F",
    shortName: "\u0424\u043B\u0435\u0448",
    price: 200,
    description: "\u041E\u0441\u043B\u0435\u043F\u043B\u044F\u0435\u0442 \u0432\u0441\u0435\u0445, \u043A\u0442\u043E \u0441\u043C\u043E\u0442\u0440\u0438\u0442 \u043D\u0430 \u0432\u0437\u0440\u044B\u0432.",
    color: "#eab308"
  },
  smoke: {
    id: "smoke",
    name: "\u0414\u044B\u043C\u043E\u0432\u0430\u044F \u0433\u0440\u0430\u043D\u0430\u0442\u0430",
    shortName: "\u0414\u044B\u043C",
    price: 300,
    description: "\u0421\u0442\u0430\u0432\u0438\u0442 \u043F\u043B\u043E\u0442\u043D\u0443\u044E \u0434\u044B\u043C\u043E\u0432\u0443\u044E \u0437\u0430\u0432\u0435\u0441\u0443 \u043D\u0430 14 \u0441\u0435\u043A\u0443\u043D\u0434.",
    color: "#94a3b8"
  }
};
var EQUIPMENT = {
  kevlar: {
    id: "kevlar",
    name: "\u0411\u0440\u043E\u043D\u0435\u0436\u0438\u043B\u0435\u0442",
    price: 650,
    description: "100 \u0435\u0434. \u0437\u0430\u0449\u0438\u0442\u044B \u043A\u043E\u0440\u043F\u0443\u0441\u0430 \u043E\u0442 \u043F\u0443\u043B\u044C \u0438 \u043E\u0441\u043A\u043E\u043B\u043A\u043E\u0432."
  },
  helmet: {
    id: "helmet",
    name: "\u0411\u0440\u043E\u043D\u044F + \u0428\u043B\u0435\u043C",
    price: 1e3,
    description: "\u041F\u043E\u043B\u043D\u0430\u044F \u0437\u0430\u0449\u0438\u0442\u0430 \u0442\u0435\u043B\u0430 \u0438 \u0433\u043E\u043B\u043E\u0432\u044B \u043E\u0442 \u0445\u044D\u0434\u0448\u043E\u0442\u043E\u0432."
  },
  defusekit: {
    id: "defusekit",
    name: "\u041D\u0430\u0431\u043E\u0440 \u0441\u0430\u043F\u0451\u0440\u0430",
    price: 400,
    teamLock: "CT",
    description: "\u0423\u0441\u043A\u043E\u0440\u044F\u0435\u0442 \u043E\u0431\u0435\u0437\u0432\u0440\u0435\u0436\u0438\u0432\u0430\u043D\u0438\u0435 C4 \u0441 10 \u0434\u043E 5 \u0441\u0435\u043A\u0443\u043D\u0434."
  }
};
var ALL_WEAPON_IDS = Object.keys(WEAPONS);
function getDefaultPistol(team) {
  return team === "CT" ? "usp" : "glock";
}
function canTeamBuy(weaponId, team) {
  const w = WEAPONS[weaponId];
  return !w.teamLock || w.teamLock === team;
}

// src/game/ballistics.ts
function calculateDamage(params) {
  const def = WEAPONS[params.weaponId];
  if (!def) return { hpDamage: 0, armorDamage: 0, killedHelmet: false };
  const zoneMult = {
    head: 4,
    chest: 1,
    stomach: 1.25,
    limb: 0.75
  };
  const rangeSteps = Math.max(0, params.distanceMeters / 12.7);
  const falloff = Math.pow(def.rangeModifier, rangeSteps);
  let rawDamage = def.damage * zoneMult[params.hitZone] * falloff;
  const armored = params.targetArmor > 0 && params.hitZone !== "limb" && (params.hitZone !== "head" || params.targetHasHelmet);
  if (!armored) {
    return {
      hpDamage: Math.max(1, Math.round(rawDamage)),
      armorDamage: 0,
      killedHelmet: false
    };
  }
  const healthDmg = rawDamage * def.armorPenetration;
  const absorbed = rawDamage - healthDmg;
  const armorCost = Math.min(params.targetArmor, Math.max(1, Math.round(absorbed * 0.5)));
  const finalHp = armorCost < absorbed * 0.5 ? Math.round(healthDmg + (absorbed - armorCost * 2)) : Math.round(healthDmg);
  return {
    hpDamage: Math.max(1, finalHp),
    armorDamage: armorCost,
    killedHelmet: params.hitZone === "head" && params.targetHasHelmet && finalHp > 0
  };
}
function calculateRoundEconomy(params) {
  const cappedStreak = Math.max(0, Math.min(4, params.lossStreak));
  if (params.won) {
    const base = params.reason === "bomb_exploded" || params.reason === "bomb_defused" ? 3500 : 3250;
    return { reward: base, nextLossStreak: Math.max(0, cappedStreak - 1) };
  }
  let reward = 1400 + cappedStreak * 500;
  if (params.team === "T" && params.plantedBomb) {
    reward += 800;
  }
  return { reward, nextLossStreak: Math.min(4, cappedStreak + 1) };
}
function resolvePlayerAABB(x, y, z, radius, playerHeight, boxes) {
  let rx = x;
  let rz = z;
  let collided = false;
  for (const box of boxes) {
    const boxTop = box.y + box.h / 2;
    const boxBottom = box.y - box.h / 2;
    if (boxTop <= y + 0.72) continue;
    if (boxBottom >= y + playerHeight) continue;
    const minX = box.x - box.w / 2;
    const maxX = box.x + box.w / 2;
    const minZ = box.z - box.d / 2;
    const maxZ = box.z + box.d / 2;
    const closestX = Math.max(minX, Math.min(rx, maxX));
    const closestZ = Math.max(minZ, Math.min(rz, maxZ));
    const dx = rx - closestX;
    const dz = rz - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      collided = true;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        rx += dx / dist * push;
        rz += dz / dist * push;
      } else {
        const penL = Math.abs(rx - minX);
        const penR = Math.abs(maxX - rx);
        const penN = Math.abs(rz - minZ);
        const penS = Math.abs(maxZ - rz);
        const minPen = Math.min(penL, penR, penN, penS);
        if (minPen === penL) rx = minX - radius;
        else if (minPen === penR) rx = maxX + radius;
        else if (minPen === penN) rz = minZ - radius;
        else rz = maxZ + radius;
      }
    }
  }
  return { x: rx, z: rz, collided };
}
function rayIntersectsAABB(ox, oy, oz, dx, dy, dz, box, maxDist = Infinity) {
  const minX = box.x - box.w / 2;
  const maxX = box.x + box.w / 2;
  const minY = box.y - box.h / 2;
  const maxY = box.y + box.h / 2;
  const minZ = box.z - box.d / 2;
  const maxZ = box.z + box.d / 2;
  let tMin = 0;
  let tMax = maxDist;
  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const invD = 1 / dx;
    let t1 = (minX - ox) * invD;
    let t2 = (maxX - ox) * invD;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }
  if (Math.abs(dy) < 1e-8) {
    if (oy < minY || oy > maxY) return null;
  } else {
    const invD = 1 / dy;
    let t1 = (minY - oy) * invD;
    let t2 = (maxY - oy) * invD;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }
  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    const invD = 1 / dz;
    let t1 = (minZ - oz) * invD;
    let t2 = (maxZ - oz) * invD;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }
  return tMin >= 0 && tMin <= maxDist ? tMin : null;
}
function getClosestMapHit(ox, oy, oz, dx, dy, dz, boxes, maxDist = 120) {
  let bestDist = maxDist;
  let bestBox = null;
  for (const box of boxes) {
    const t = rayIntersectsAABB(ox, oy, oz, dx, dy, dz, box, bestDist);
    if (t !== null && t < bestDist) {
      bestDist = t;
      bestBox = box;
    }
  }
  return bestBox ? { distance: bestDist, box: bestBox } : null;
}
function hasLineOfSight(x1, y1, z1, x2, y2, z2, boxes) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const vz = z2 - z1;
  const len = Math.hypot(vx, vy, vz);
  if (len < 0.01) return true;
  const hit = getClosestMapHit(x1, y1, z1, vx / len, vy / len, vz / len, boxes, len - 0.15);
  return hit === null;
}
function rayHitPlayer(ox, oy, oz, dx, dy, dz, px, py, pz, crouching, maxDist) {
  const totalHeight = crouching ? 1.32 : 1.78;
  const headRadius = 0.21;
  const headCenterY = py + totalHeight - 0.16;
  const hx = px - ox;
  const hy = headCenterY - oy;
  const hz = pz - oz;
  const hProj = hx * dx + hy * dy + hz * dz;
  if (hProj >= 0 && hProj <= maxDist) {
    const closestSq = hx * hx + hy * hy + hz * hz - hProj * hProj;
    if (closestSq <= headRadius * headRadius) {
      const dist = Math.max(0, hProj - Math.sqrt(headRadius * headRadius - closestSq));
      if (dist <= maxDist) {
        return { distance: dist, zone: "head" };
      }
    }
  }
  const bodyRadius = 0.34;
  const a = dx * dx + dz * dz;
  const ocx = ox - px;
  const ocz = oz - pz;
  if (a > 1e-6) {
    const b = 2 * (ocx * dx + ocz * dz);
    const c = ocx * ocx + ocz * ocz - bodyRadius * bodyRadius;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      const t = (-b - sqrtDisc) / (2 * a);
      if (t >= 0 && t <= maxDist) {
        const hitY = oy + dy * t;
        if (hitY >= py && hitY <= py + totalHeight - 0.22) {
          const relY = (hitY - py) / totalHeight;
          let zone = "chest";
          if (relY < 0.42) zone = "limb";
          else if (relY < 0.62) zone = "stomach";
          return { distance: t, zone };
        }
      }
    }
  }
  return null;
}

// src/game/simHost.ts
var BOMB_EXPLODE_SECONDS = 40;
var ROUND_LIVE_SECONDS = 115;
var ROUND_BUY_SECONDS = 8;
var ROUND_END_SECONDS = 4;
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function isFiniteNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}
function sanitizeText(raw, maxLen, fallback = "") {
  if (typeof raw !== "string") return fallback;
  return raw.replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLen) || fallback;
}
var SimRoomManager = class {
  constructor(callbacks, source = "ws") {
    this.rooms = /* @__PURE__ */ new Map();
    this.clients = /* @__PURE__ */ new Map();
    this.respawnTimers = /* @__PURE__ */ new Set();
    this.callbacks = callbacks;
    this.source = source;
  }
  dispose() {
    for (const t of this.respawnTimers) clearTimeout(t);
    this.respawnTimers.clear();
    this.rooms.clear();
    this.clients.clear();
  }
  registerClient(clientId, nickname = "\u0411\u043E\u0435\u0446") {
    const existing = this.clients.get(clientId);
    if (existing) return existing;
    const session = {
      id: clientId,
      playerId: null,
      roomId: null,
      nickname: sanitizeText(nickname, 18, "\u0411\u043E\u0435\u0446")
    };
    this.clients.set(clientId, session);
    return session;
  }
  unregisterClient(clientId) {
    const client = this.clients.get(clientId);
    if (!client) return;
    this.leaveCurrentRoom(clientId);
    this.clients.delete(clientId);
  }
  createRoom(options) {
    const id = options.id ?? `room_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
    const room = {
      id,
      code: options.code,
      name: options.name,
      mode: options.mode,
      difficulty: options.difficulty,
      roundsToWin: clamp(options.roundsToWin, 3, 13),
      maxRounds: clamp(options.roundsToWin * 2 - 1, 5, 25),
      round: 1,
      phase: options.mode === "deathmatch" ? "live" : "buy",
      phaseTimer: options.mode === "deathmatch" ? 300 : ROUND_BUY_SECONDS,
      scoreCT: 0,
      scoreT: 0,
      lossStreakCT: 0,
      lossStreakT: 0,
      bombPlantedThisRound: false,
      actors: /* @__PURE__ */ new Map(),
      botBrains: /* @__PURE__ */ new Map(),
      clients: /* @__PURE__ */ new Map(),
      bomb: {
        status: "carried",
        carrierId: null,
        x: 0,
        y: 0,
        z: 0,
        plantTimeLeft: BOMB_EXPLODE_SECONDS,
        defusingBy: null,
        defuseProgress: 0,
        plantingBy: null,
        plantProgress: 0,
        site: null
      },
      grenades: [],
      createdAt: Date.now(),
      isDefault: Boolean(options.isDefault),
      nextId: 0,
      tickCount: 0
    };
    for (let i = 0; i < 5; i++) {
      const ct = this.createBotActor(room, "CT", i, 800);
      room.actors.set(ct.id, ct);
      room.botBrains.set(ct.id, this.createBrain());
      const t = this.createBotActor(room, "T", i, 800);
      room.actors.set(t.id, t);
      room.botBrains.set(t.id, this.createBrain());
    }
    this.assignRoundLoadouts(room, true);
    this.rooms.set(id, room);
    return room;
  }
  getRoomSummaries() {
    return Array.from(this.rooms.values()).map((r) => {
      const actors = Array.from(r.actors.values());
      const realPlayers = actors.filter((a) => !a.isBot).length;
      const botsCount = actors.filter((a) => a.isBot).length;
      return {
        id: r.id,
        name: r.name,
        mode: r.mode,
        difficulty: r.difficulty,
        round: r.round,
        scoreCT: r.scoreCT,
        scoreT: r.scoreT,
        realPlayers,
        maxPlayers: 10,
        botsCount,
        phase: r.phase,
        code: r.code,
        source: this.source
      };
    });
  }
  buildSnapshot(room) {
    return {
      roomId: room.id,
      roomName: room.name,
      mode: room.mode,
      round: room.round,
      maxRounds: room.maxRounds,
      roundsToWin: room.roundsToWin,
      phase: room.phase,
      phaseTimer: Math.max(0, Number(room.phaseTimer.toFixed(1))),
      scoreCT: room.scoreCT,
      scoreT: room.scoreT,
      winTeam: room.winTeam,
      winReason: room.winReason,
      actors: Array.from(room.actors.values()),
      bomb: { ...room.bomb },
      grenades: room.grenades.map((g) => ({ ...g })),
      serverTime: Date.now()
    };
  }
  joinRoom(clientId, roomId, nickname, preferredTeam) {
    const client = this.registerClient(clientId, nickname);
    const room = this.rooms.get(roomId);
    if (!room) {
      this.callbacks.sendToClient(clientId, { type: "error", message: "\u041A\u043E\u043C\u043D\u0430\u0442\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430" });
      return false;
    }
    this.leaveCurrentRoom(clientId);
    const safeName = sanitizeText(nickname, 18, "\u0411\u043E\u0435\u0446");
    client.nickname = safeName;
    const realCT = Array.from(room.actors.values()).filter((a) => a.team === "CT" && !a.isBot).length;
    const realT = Array.from(room.actors.values()).filter((a) => a.team === "T" && !a.isBot).length;
    const team = preferredTeam === "auto" ? realCT <= realT ? "CT" : "T" : preferredTeam;
    const botsOnTeam = Array.from(room.actors.values()).filter((a) => a.team === team && a.isBot);
    if (botsOnTeam.length === 0) {
      this.callbacks.sendToClient(clientId, {
        type: "error",
        message: "\u0412 \u044D\u0442\u043E\u0439 \u043A\u043E\u043C\u0430\u043D\u0434\u0435 \u043D\u0435\u0442 \u0441\u0432\u043E\u0431\u043E\u0434\u043D\u044B\u0445 \u0441\u043B\u043E\u0442\u043E\u0432 (5/5 \u0438\u0433\u0440\u043E\u043A\u043E\u0432)"
      });
      return false;
    }
    const replacedBot = botsOnTeam.find((b) => b.alive) ?? botsOnTeam[0];
    const playerId = `player_${Date.now().toString(36)}_${++room.nextId}`;
    const sp = SPAWN_POINTS[team][Math.floor(Math.random() * SPAWN_POINTS[team].length)];
    const pistol = getDefaultPistol(team);
    const actor = {
      id: playerId,
      name: safeName,
      team,
      isBot: false,
      alive: replacedBot ? replacedBot.alive : true,
      x: replacedBot ? replacedBot.x : sp.x,
      y: replacedBot ? replacedBot.y : sp.y,
      z: replacedBot ? replacedBot.z : sp.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: replacedBot ? replacedBot.yaw : sp.yaw,
      pitch: 0,
      crouching: false,
      hp: replacedBot && replacedBot.alive ? Math.max(80, replacedBot.hp) : 100,
      maxHp: 100,
      armor: replacedBot ? replacedBot.armor : 0,
      hasHelmet: replacedBot ? replacedBot.hasHelmet : false,
      hasDefuseKit: replacedBot ? replacedBot.hasDefuseKit : false,
      hasBomb: replacedBot ? replacedBot.hasBomb : false,
      money: replacedBot ? Math.max(800, replacedBot.money) : 800,
      activeWeapon: replacedBot?.primaryWeapon ?? pistol,
      primaryWeapon: replacedBot?.primaryWeapon ?? null,
      secondaryWeapon: pistol,
      grenades: replacedBot ? { ...replacedBot.grenades } : { he: 0, flash: 0, smoke: 0 },
      ammo: WEAPONS[replacedBot?.primaryWeapon ?? pistol].magSize,
      reserveAmmo: WEAPONS[replacedBot?.primaryWeapon ?? pistol].reserveAmmo,
      reloading: false,
      kills: 0,
      deaths: 0,
      assists: 0,
      headshots: 0,
      mvps: 0,
      ping: 18 + Math.floor(Math.random() * 24),
      flashedTimer: 0,
      lastShotAt: 0,
      hurtFlash: 0
    };
    if (replacedBot) {
      if (room.bomb.carrierId === replacedBot.id) room.bomb.carrierId = playerId;
      room.actors.delete(replacedBot.id);
      room.botBrains.delete(replacedBot.id);
    }
    room.actors.set(playerId, actor);
    room.clients.set(playerId, client);
    client.roomId = room.id;
    client.playerId = playerId;
    this.callbacks.sendToClient(clientId, {
      type: "joined_room",
      playerId,
      team,
      replacedBotName: replacedBot?.name ?? null,
      snapshot: this.buildSnapshot(room)
    });
    this.emitRoomBroadcast(room, {
      type: "announcement",
      text: replacedBot ? `${safeName} \u0432\u043E\u0448\u0451\u043B \u0437\u0430 ${team} (\u0432\u043C\u0435\u0441\u0442\u043E ${replacedBot.name})` : `${safeName} \u043F\u0440\u0438\u0441\u043E\u0435\u0434\u0438\u043D\u0438\u043B\u0441\u044F \u0437\u0430 ${team}`,
      tone: team === "CT" ? "ct" : "t"
    });
    return true;
  }
  leaveCurrentRoom(clientId) {
    const client = this.clients.get(clientId);
    if (!client || !client.roomId || !client.playerId) return;
    const room = this.rooms.get(client.roomId);
    if (!room) {
      client.roomId = null;
      client.playerId = null;
      return;
    }
    const existing = room.actors.get(client.playerId);
    if (existing) {
      const replacementBot = this.createBotActor(room, existing.team, 0, existing.money);
      replacementBot.x = existing.x;
      replacementBot.y = existing.y;
      replacementBot.z = existing.z;
      replacementBot.alive = existing.alive;
      replacementBot.hp = existing.hp;
      replacementBot.hasBomb = existing.hasBomb;
      if (room.bomb.carrierId === client.playerId) {
        room.bomb.carrierId = replacementBot.id;
      }
      room.actors.delete(client.playerId);
      room.actors.set(replacementBot.id, replacementBot);
      room.botBrains.set(replacementBot.id, this.createBrain(0.2));
      this.emitRoomBroadcast(room, {
        type: "announcement",
        text: `${client.nickname} \u0432\u044B\u0448\u0435\u043B \u2014 \u0441\u043B\u043E\u0442 \u0437\u0430\u043D\u044F\u043B ${replacementBot.name}`,
        tone: "neutral"
      });
    }
    room.clients.delete(client.playerId);
    client.roomId = null;
    client.playerId = null;
  }
  handleClientMessage(clientId, msg) {
    const client = this.registerClient(clientId);
    switch (msg.type) {
      case "list_rooms":
        this.callbacks.sendToClient(clientId, {
          type: "rooms_list",
          rooms: this.getRoomSummaries()
        });
        return;
      case "create_room": {
        const name = sanitizeText(msg.name, 26, "\u041C\u0430\u0442\u0447 \u0438\u0433\u0440\u043E\u043A\u043E\u0432");
        this.createRoom({
          name,
          mode: msg.mode === "deathmatch" ? "deathmatch" : "competitive",
          difficulty: ["easy", "normal", "hard"].includes(msg.difficulty) ? msg.difficulty : "normal",
          roundsToWin: clamp(Number(msg.roundsToWin) || 5, 3, 13)
        });
        const list = this.getRoomSummaries();
        this.callbacks.sendToClient(clientId, { type: "rooms_list", rooms: list });
        this.callbacks.onRoomsListChanged?.(list);
        return;
      }
      case "join_room":
        this.joinRoom(clientId, msg.roomId, msg.nickname, msg.preferredTeam);
        return;
      case "leave_room":
        this.leaveCurrentRoom(clientId);
        this.callbacks.sendToClient(clientId, {
          type: "rooms_list",
          rooms: this.getRoomSummaries()
        });
        return;
      case "player_state": {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor || !actor.alive) return;
        if (isFiniteNum(msg.x) && isFiniteNum(msg.y) && isFiniteNum(msg.z)) {
          actor.x = clamp(msg.x, -MAP_HALF_SIZE, MAP_HALF_SIZE);
          actor.y = clamp(msg.y, -1, 12);
          actor.z = clamp(msg.z, -MAP_HALF_SIZE, MAP_HALF_SIZE);
        }
        if (isFiniteNum(msg.vx)) actor.vx = msg.vx;
        if (isFiniteNum(msg.vy)) actor.vy = msg.vy;
        if (isFiniteNum(msg.vz)) actor.vz = msg.vz;
        if (isFiniteNum(msg.yaw)) actor.yaw = msg.yaw;
        if (isFiniteNum(msg.pitch)) actor.pitch = clamp(msg.pitch, -1.52, 1.52);
        actor.crouching = Boolean(msg.crouching);
        if (WEAPONS[msg.activeWeapon]) actor.activeWeapon = msg.activeWeapon;
        actor.activeSkinId = msg.activeSkinId;
        if (isFiniteNum(msg.ammo)) actor.ammo = msg.ammo;
        if (isFiniteNum(msg.reserveAmmo)) actor.reserveAmmo = msg.reserveAmmo;
        actor.reloading = Boolean(msg.reloading);
        return;
      }
      case "player_shoot": {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor || !actor.alive) return;
        if (!WEAPONS[msg.weaponId]) return;
        if (!isFiniteNum(msg.ox) || !isFiniteNum(msg.oy) || !isFiniteNum(msg.oz) || !isFiniteNum(msg.dx) || !isFiniteNum(msg.dy) || !isFiniteNum(msg.dz)) {
          return;
        }
        this.performShot(room, actor, msg.weaponId, msg.ox, msg.oy, msg.oz, msg.dx, msg.dy, msg.dz);
        return;
      }
      case "player_buy": {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor) return;
        const res = this.handleBuy(room, actor, msg.itemId);
        this.callbacks.sendToClient(clientId, {
          type: "buy_result",
          ok: res.ok,
          itemId: msg.itemId,
          reason: res.reason,
          money: actor.money
        });
        return;
      }
      case "player_throw_grenade": {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor || !actor.alive) return;
        if (!["he", "flash", "smoke"].includes(msg.grenadeType)) return;
        if (actor.grenades[msg.grenadeType] <= 0) return;
        actor.grenades[msg.grenadeType]--;
        room.grenades.push({
          id: `gren_${Date.now()}_${Math.random()}`,
          type: msg.grenadeType,
          ownerId: actor.id,
          ownerTeam: actor.team,
          x: msg.ox,
          y: msg.oy,
          z: msg.oz,
          vx: msg.vx,
          vy: msg.vy,
          vz: msg.vz,
          fuse: msg.grenadeType === "flash" ? 1.45 : 1.75,
          detonated: false,
          smokeLeft: 0
        });
        return;
      }
      case "player_plant_state": {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor || !actor.alive || !actor.hasBomb || room.bomb.status !== "carried")
          return;
        const site = isPointInBombSite(actor.x, actor.z);
        if (msg.active && site) {
          room.bomb.plantingBy = actor.id;
          room.bomb.plantProgress += 0.08;
          if (room.bomb.plantProgress >= 1) {
            room.bomb.status = "planted";
            room.bomb.site = site;
            room.bomb.x = actor.x;
            room.bomb.y = actor.y;
            room.bomb.z = actor.z;
            room.bomb.plantTimeLeft = BOMB_EXPLODE_SECONDS;
            room.bomb.plantingBy = null;
            room.bomb.plantProgress = 0;
            actor.hasBomb = false;
            room.bombPlantedThisRound = true;
            room.phase = "planted";
            actor.money = Math.min(16e3, actor.money + 300);
            this.emitRoomBroadcast(room, {
              type: "announcement",
              text: `\u0411\u043E\u043C\u0431\u0430 \u0437\u0430\u043B\u043E\u0436\u0435\u043D\u0430 \u043D\u0430 \u0442\u043E\u0447\u043A\u0435 ${site}!`,
              tone: "t"
            });
          }
        } else if (room.bomb.plantingBy === actor.id) {
          room.bomb.plantingBy = null;
          room.bomb.plantProgress = 0;
        }
        return;
      }
      case "player_defuse_state": {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor || !actor.alive || actor.team !== "CT" || room.bomb.status !== "planted") {
          return;
        }
        const d = Math.hypot(room.bomb.x - actor.x, room.bomb.z - actor.z);
        if (msg.active && d <= 2.8) {
          room.bomb.defusingBy = actor.id;
          const step = actor.hasDefuseKit ? 0.04 : 0.02;
          room.bomb.defuseProgress += step;
          if (room.bomb.defuseProgress >= 1) {
            room.bomb.status = "defused";
            room.bomb.defusingBy = null;
            actor.money = Math.min(16e3, actor.money + 300);
            this.endRound(room, "CT", "bomb_defused");
          }
        } else if (room.bomb.defusingBy === actor.id) {
          room.bomb.defusingBy = null;
          room.bomb.defuseProgress = 0;
        }
        return;
      }
      case "switch_team": {
        if (!client.roomId) return;
        this.joinRoom(clientId, client.roomId, client.nickname, msg.team);
        return;
      }
      case "chat": {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor) return;
        const text = sanitizeText(msg.text, 140);
        if (!text) return;
        this.emitRoomBroadcast(room, { type: "chat", sender: actor.name, team: actor.team, text });
        return;
      }
    }
  }
  tickAll(dt, now = Date.now(), emitSnapshots = true) {
    for (const room of this.rooms.values()) {
      if (room.clients.size > 0 || room.isDefault && now % 3 === 0) {
        this.tickRoom(room, dt, emitSnapshots);
      }
    }
  }
  tickRoom(room, dt, emitSnapshots = true) {
    room.tickCount++;
    room.phaseTimer = Math.max(0, room.phaseTimer - dt);
    for (const a of room.actors.values()) {
      if (a.hurtFlash > 0) a.hurtFlash = Math.max(0, a.hurtFlash - dt);
    }
    if (room.phase === "buy") {
      if (room.phaseTimer <= 0) {
        room.phase = "live";
        room.phaseTimer = ROUND_LIVE_SECONDS;
      }
    } else if (room.phase === "live" || room.phase === "planted") {
      for (const a of room.actors.values()) {
        if (a.isBot) this.updateBotAI(room, a, dt);
      }
      this.updateGrenades(room, dt);
      if (room.mode === "competitive") {
        const aliveCT = Array.from(room.actors.values()).filter((a) => a.team === "CT" && a.alive).length;
        const aliveT = Array.from(room.actors.values()).filter((a) => a.team === "T" && a.alive).length;
        if (room.bomb.status === "planted") {
          room.bomb.plantTimeLeft -= dt;
          if (room.bomb.plantTimeLeft <= 0) {
            room.bomb.status = "exploded";
            this.endRound(room, "T", "bomb_exploded");
          }
        } else if (aliveCT === 0) {
          this.endRound(room, "T", "elim");
        } else if (aliveT === 0) {
          this.endRound(room, "CT", "elim");
        } else if (room.phaseTimer <= 0) {
          this.endRound(room, "CT", "time");
        }
      } else if (room.phaseTimer <= 0) {
        room.phaseTimer = 300;
      }
    } else if (room.phase === "round_end") {
      if (room.phaseTimer <= 0) {
        room.round++;
        room.phase = "buy";
        room.phaseTimer = ROUND_BUY_SECONDS;
        room.winTeam = void 0;
        room.winReason = void 0;
        this.assignRoundLoadouts(
          room,
          room.round === 1 || room.round === Math.floor(room.maxRounds / 2) + 1
        );
      }
    } else if (room.phase === "match_end") {
      if (room.phaseTimer <= 0) {
        room.round = 1;
        room.scoreCT = 0;
        room.scoreT = 0;
        room.lossStreakCT = 0;
        room.lossStreakT = 0;
        room.phase = "buy";
        room.phaseTimer = ROUND_BUY_SECONDS;
        this.assignRoundLoadouts(room, true);
      }
    }
    if (emitSnapshots && room.clients.size > 0) {
      this.emitRoomBroadcast(room, { type: "snapshot", snapshot: this.buildSnapshot(room) });
    }
  }
  emitRoomBroadcast(room, msg) {
    if (room.clients.size === 0) return;
    const clientIds = Array.from(room.clients.values()).map((c) => c.id);
    this.callbacks.broadcastRoom(room.id, clientIds, msg);
  }
  createBrain(retargetTimer = Math.random() * 0.6) {
    return {
      targetWpId: null,
      retargetTimer,
      shootCooldown: 0.6 + Math.random() * 0.5,
      burstLeft: 0,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 1.2,
      planting: false,
      defusing: false,
      lastEnemyId: null,
      acquireTimer: 0.55
    };
  }
  pickBotName(room, team) {
    const pool = team === "CT" ? BOT_NAMES_CT : BOT_NAMES_T;
    const used = new Set(Array.from(room.actors.values()).map((a) => a.name));
    for (const name of pool) {
      if (!used.has(name) && !used.has(`[\u0411\u043E\u0442] ${name}`)) return `[\u0411\u043E\u0442] ${name}`;
    }
    return `[\u0411\u043E\u0442] ${pool[Math.floor(Math.random() * pool.length)]}-${Math.floor(Math.random() * 90 + 10)}`;
  }
  createBotActor(room, team, slotIndex, money = 800) {
    const id = `bot_${team.toLowerCase()}_${++room.nextId}`;
    const sp = SPAWN_POINTS[team][slotIndex % SPAWN_POINTS[team].length];
    const pistol = getDefaultPistol(team);
    const wDef = WEAPONS[pistol];
    return {
      id,
      name: this.pickBotName(room, team),
      team,
      isBot: true,
      alive: true,
      x: sp.x,
      y: sp.y,
      z: sp.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: sp.yaw,
      pitch: 0,
      crouching: false,
      hp: 100,
      maxHp: 100,
      armor: room.mode === "deathmatch" ? 100 : 0,
      hasHelmet: room.mode === "deathmatch",
      hasDefuseKit: false,
      hasBomb: false,
      money: room.mode === "deathmatch" ? 16e3 : money,
      activeWeapon: pistol,
      primaryWeapon: null,
      secondaryWeapon: pistol,
      grenades: { he: 0, flash: 0, smoke: 0 },
      ammo: wDef.magSize,
      reserveAmmo: wDef.reserveAmmo,
      reloading: false,
      kills: 0,
      deaths: 0,
      assists: 0,
      headshots: 0,
      mvps: 0,
      ping: 0,
      flashedTimer: 0,
      lastShotAt: 0,
      hurtFlash: 0
    };
  }
  assignRoundLoadouts(room, isPistolRound) {
    let ctIdx = 0;
    let tIdx = 0;
    const tList = [];
    for (const actor of room.actors.values()) {
      actor.alive = true;
      actor.hp = 100;
      actor.crouching = false;
      actor.reloading = false;
      actor.flashedTimer = 0;
      actor.hurtFlash = 0;
      actor.hasBomb = false;
      const sp = actor.team === "CT" ? SPAWN_POINTS.CT[ctIdx++ % SPAWN_POINTS.CT.length] : SPAWN_POINTS.T[tIdx++ % SPAWN_POINTS.T.length];
      actor.x = sp.x;
      actor.y = sp.y;
      actor.z = sp.z;
      actor.vx = 0;
      actor.vy = 0;
      actor.vz = 0;
      actor.yaw = sp.yaw;
      actor.pitch = 0;
      if (isPistolRound) {
        actor.money = room.mode === "deathmatch" ? 16e3 : 800;
        actor.primaryWeapon = null;
        actor.secondaryWeapon = getDefaultPistol(actor.team);
        actor.armor = room.mode === "deathmatch" ? 100 : 0;
        actor.hasHelmet = room.mode === "deathmatch";
        actor.hasDefuseKit = false;
        actor.grenades = { he: 0, flash: 0, smoke: 0 };
      }
      if (room.mode === "deathmatch") {
        actor.primaryWeapon = actor.team === "CT" ? "m4a4" : "ak47";
        actor.armor = 100;
        actor.hasHelmet = true;
      }
      if (actor.isBot && room.mode === "competitive") {
        this.botAutoBuy(actor);
      }
      const equip = actor.primaryWeapon ?? actor.secondaryWeapon;
      actor.activeWeapon = equip;
      actor.ammo = WEAPONS[equip].magSize;
      actor.reserveAmmo = WEAPONS[equip].reserveAmmo;
      if (actor.team === "T") tList.push(actor);
    }
    room.grenades = [];
    room.bombPlantedThisRound = false;
    room.bomb = {
      status: "carried",
      carrierId: null,
      x: 0,
      y: 0,
      z: 0,
      plantTimeLeft: BOMB_EXPLODE_SECONDS,
      defusingBy: null,
      defuseProgress: 0,
      plantingBy: null,
      plantProgress: 0,
      site: null
    };
    if (room.mode === "competitive" && tList.length > 0) {
      const carrier = tList[Math.floor(Math.random() * tList.length)];
      carrier.hasBomb = true;
      room.bomb.carrierId = carrier.id;
    }
  }
  botAutoBuy(actor) {
    if (actor.money >= 1e3 && (actor.armor < 85 || !actor.hasHelmet)) {
      actor.money -= 1e3;
      actor.armor = 100;
      actor.hasHelmet = true;
    } else if (actor.money >= 650 && actor.armor < 60) {
      actor.money -= 650;
      actor.armor = 100;
    }
    if (!actor.primaryWeapon) {
      if (actor.team === "T" && actor.money >= 2700) {
        actor.primaryWeapon = "ak47";
        actor.money -= 2700;
      } else if (actor.team === "CT" && actor.money >= 3e3) {
        actor.primaryWeapon = "m4a4";
        actor.money -= 3e3;
      } else if (actor.team === "CT" && actor.money >= 2050) {
        actor.primaryWeapon = "famas";
        actor.money -= 2050;
      } else if (actor.money >= 1500) {
        actor.primaryWeapon = "mp7";
        actor.money -= 1500;
      }
    }
    if (actor.team === "CT" && !actor.hasDefuseKit && actor.money >= 400) {
      actor.hasDefuseKit = true;
      actor.money -= 400;
    }
    if (actor.money >= 300 && actor.grenades.he === 0 && Math.random() < 0.5) {
      actor.grenades.he = 1;
      actor.money -= 300;
    }
  }
  endRound(room, winner, reason) {
    if (room.phase === "round_end" || room.phase === "match_end") return;
    room.phase = "round_end";
    room.phaseTimer = ROUND_END_SECONDS;
    room.winTeam = winner;
    if (winner === "CT") room.scoreCT++;
    else room.scoreT++;
    const reasonLabels = {
      elim: winner === "CT" ? "\u0422\u0435\u0440\u0440\u043E\u0440\u0438\u0441\u0442\u044B \u0443\u043D\u0438\u0447\u0442\u043E\u0436\u0435\u043D\u044B" : "\u0421\u043F\u0435\u0446\u043D\u0430\u0437 \u0443\u043D\u0438\u0447\u0442\u043E\u0436\u0435\u043D",
      bomb_exploded: "\u0411\u043E\u043C\u0431\u0430 \u0432\u0437\u043E\u0440\u0432\u0430\u043B\u0430\u0441\u044C",
      bomb_defused: "\u0411\u043E\u043C\u0431\u0430 \u043E\u0431\u0435\u0437\u0432\u0440\u0435\u0436\u0435\u043D\u0430",
      time: "\u0412\u0440\u0435\u043C\u044F \u0440\u0430\u0443\u043D\u0434\u0430 \u0438\u0441\u0442\u0435\u043A\u043B\u043E"
    };
    room.winReason = reasonLabels[reason];
    const ctEco = calculateRoundEconomy({
      won: winner === "CT",
      reason,
      lossStreak: room.lossStreakCT,
      plantedBomb: room.bombPlantedThisRound,
      team: "CT"
    });
    const tEco = calculateRoundEconomy({
      won: winner === "T",
      reason,
      lossStreak: room.lossStreakT,
      plantedBomb: room.bombPlantedThisRound,
      team: "T"
    });
    room.lossStreakCT = ctEco.nextLossStreak;
    room.lossStreakT = tEco.nextLossStreak;
    for (const a of room.actors.values()) {
      const bonus = a.team === "CT" ? ctEco.reward : tEco.reward;
      a.money = Math.min(16e3, a.money + bonus);
    }
    this.emitRoomBroadcast(room, {
      type: "announcement",
      text: `${winner === "CT" ? "\u041F\u043E\u0431\u0435\u0434\u0430 CT" : "\u041F\u043E\u0431\u0435\u0434\u0430 T"} \u2014 ${room.winReason}`,
      tone: winner === "CT" ? "ct" : "t"
    });
    if (room.scoreCT >= room.roundsToWin || room.scoreT >= room.roundsToWin) {
      room.phase = "match_end";
      room.phaseTimer = 7;
    }
  }
  performShot(room, shooter, weaponId, ox, oy, oz, dx, dy, dz) {
    if (!shooter.alive) return;
    const def = WEAPONS[weaponId];
    if (!def) return;
    const len = Math.hypot(dx, dy, dz) || 1;
    const ndx = dx / len;
    const ndy = dy / len;
    const ndz = dz / len;
    const maxDist = weaponId === "knife" ? 2.4 : 110;
    const wallHit = getClosestMapHit(ox, oy, oz, ndx, ndy, ndz, MAP_BOXES, maxDist);
    let bestDist = wallHit ? Math.max(0, wallHit.distance - 0.14) : maxDist;
    let hitActor = null;
    let hitZone = "chest";
    for (const target of room.actors.values()) {
      if (!target.alive || target.id === shooter.id) continue;
      if (room.mode === "competitive" && target.team === shooter.team) continue;
      if (shooter.isBot) {
        const targetCenterY = target.y + (target.crouching ? 0.72 : 1.05);
        if (!hasLineOfSight(ox, oy, oz, target.x, targetCenterY, target.z, MAP_BOXES)) {
          continue;
        }
      }
      const hit = rayHitPlayer(
        ox,
        oy,
        oz,
        ndx,
        ndy,
        ndz,
        target.x,
        target.y,
        target.z,
        target.crouching,
        bestDist
      );
      if (hit && hit.distance < bestDist) {
        bestDist = hit.distance;
        hitActor = target;
        hitZone = hit.zone;
      }
    }
    const tx = ox + ndx * bestDist;
    const ty = oy + ndy * bestDist;
    const tz = oz + ndz * bestDist;
    let damage = 0;
    let kill = false;
    let headshot = hitZone === "head";
    if (hitActor) {
      if (shooter.isBot && !hitActor.isBot && hitZone === "head") {
        hitZone = "chest";
        headshot = false;
      }
      const res = calculateDamage({
        weaponId,
        hitZone,
        distanceMeters: bestDist,
        targetArmor: hitActor.armor,
        targetHasHelmet: hitActor.hasHelmet
      });
      if (shooter.isBot && !hitActor.isBot) {
        damage = Math.min(24, Math.max(8, Math.round(res.hpDamage * 0.45)));
      } else if (shooter.isBot && hitActor.isBot) {
        damage = Math.min(34, Math.round(res.hpDamage * 0.72));
      } else {
        damage = res.hpDamage;
      }
      hitActor.hp = Math.max(0, hitActor.hp - damage);
      hitActor.armor = Math.max(
        0,
        hitActor.armor - Math.round(res.armorDamage * (shooter.isBot ? 0.6 : 1))
      );
      hitActor.hurtFlash = 0.25;
      if (hitActor.hp <= 0) {
        kill = true;
        hitActor.alive = false;
        hitActor.deaths++;
        shooter.kills++;
        if (headshot) shooter.headshots++;
        shooter.money = Math.min(16e3, shooter.money + def.killReward);
        if (hitActor.hasBomb) {
          hitActor.hasBomb = false;
          room.bomb.status = "dropped";
          room.bomb.carrierId = null;
          room.bomb.x = hitActor.x;
          room.bomb.y = getGroundHeightAt(hitActor.x, hitActor.z, hitActor.y);
          room.bomb.z = hitActor.z;
        }
        const entry = {
          id: `kill_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
          killerName: shooter.name,
          killerTeam: shooter.team,
          victimName: hitActor.name,
          victimTeam: hitActor.team,
          weaponId,
          headshot,
          timestamp: Date.now()
        };
        this.emitRoomBroadcast(room, { type: "kill", entry });
        if (room.mode === "deathmatch") {
          const deadActor = hitActor;
          const teamSpawns = SPAWN_POINTS[deadActor.team];
          const sp = teamSpawns[Math.floor(Math.random() * teamSpawns.length)];
          const timer = setTimeout(() => {
            this.respawnTimers.delete(timer);
            if (!room.actors.has(deadActor.id)) return;
            deadActor.alive = true;
            deadActor.hp = 100;
            deadActor.armor = 100;
            deadActor.hasHelmet = true;
            deadActor.x = sp.x;
            deadActor.y = sp.y;
            deadActor.z = sp.z;
            const w = deadActor.primaryWeapon ?? deadActor.secondaryWeapon;
            deadActor.ammo = WEAPONS[w].magSize;
          }, 2200);
          this.respawnTimers.add(timer);
        }
      }
    }
    shooter.lastShotAt = Date.now();
    const shotEvent = {
      shooterId: shooter.id,
      weaponId,
      ox,
      oy,
      oz,
      tx,
      ty,
      tz,
      hitPlayerId: hitActor?.id,
      hitZone: hitActor ? hitZone : void 0,
      damage: hitActor ? damage : void 0,
      kill,
      headshot: hitActor ? headshot : void 0,
      isSurface: !hitActor && wallHit !== null,
      timestamp: Date.now()
    };
    this.emitRoomBroadcast(room, { type: "shot", event: shotEvent });
  }
  handleBuy(room, actor, itemId) {
    if (!actor.alive) return { ok: false, reason: "\u0412\u044B \u043C\u0435\u0440\u0442\u0432\u044B" };
    if (room.mode === "competitive" && room.phase !== "buy" && room.phaseTimer < ROUND_LIVE_SECONDS - 18) {
      return { ok: false, reason: "\u0412\u0440\u0435\u043C\u044F \u0437\u0430\u043A\u0443\u043F\u043A\u0438 \u0438\u0441\u0442\u0435\u043A\u043B\u043E" };
    }
    if (itemId === "kevlar" || itemId === "helmet" || itemId === "defusekit") {
      const eq = EQUIPMENT[itemId];
      if (eq.teamLock && eq.teamLock !== actor.team) {
        return { ok: false, reason: "\u041D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u043E \u0432\u0430\u0448\u0435\u0439 \u043A\u043E\u043C\u0430\u043D\u0434\u0435" };
      }
      if (actor.money < eq.price) return { ok: false, reason: "\u041D\u0435\u0434\u043E\u0441\u0442\u0430\u0442\u043E\u0447\u043D\u043E \u0434\u0435\u043D\u0435\u0433" };
      if (itemId === "kevlar") {
        if (actor.armor >= 100) return { ok: false, reason: "\u0423\u0436\u0435 \u043A\u0443\u043F\u043B\u0435\u043D\u043E" };
        actor.money -= eq.price;
        actor.armor = 100;
        return { ok: true };
      }
      if (itemId === "helmet") {
        if (actor.armor >= 100 && actor.hasHelmet) return { ok: false, reason: "\u0423\u0436\u0435 \u043A\u0443\u043F\u043B\u0435\u043D\u043E" };
        actor.money -= actor.armor >= 100 ? 350 : eq.price;
        actor.armor = 100;
        actor.hasHelmet = true;
        return { ok: true };
      }
      if (itemId === "defusekit") {
        if (actor.hasDefuseKit) return { ok: false, reason: "\u0423\u0436\u0435 \u043A\u0443\u043F\u043B\u0435\u043D\u043E" };
        actor.money -= eq.price;
        actor.hasDefuseKit = true;
        return { ok: true };
      }
    }
    if (itemId === "he" || itemId === "flash" || itemId === "smoke") {
      const g = GRENADES[itemId];
      if (actor.money < g.price) return { ok: false, reason: "\u041D\u0435\u0434\u043E\u0441\u0442\u0430\u0442\u043E\u0447\u043D\u043E \u0434\u0435\u043D\u0435\u0433" };
      if (actor.grenades[itemId] >= 1) return { ok: false, reason: "\u041C\u0430\u043A\u0441\u0438\u043C\u0443\u043C 1 \u0448\u0442." };
      actor.money -= g.price;
      actor.grenades[itemId]++;
      return { ok: true };
    }
    const wDef = WEAPONS[itemId];
    if (!wDef) return { ok: false, reason: "\u041D\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0439 \u043F\u0440\u0435\u0434\u043C\u0435\u0442" };
    if (!canTeamBuy(wDef.id, actor.team)) return { ok: false, reason: "\u041E\u0440\u0443\u0436\u0438\u0435 \u0434\u0440\u0443\u0433\u043E\u0439 \u043A\u043E\u043C\u0430\u043D\u0434\u044B" };
    if (actor.money < wDef.price) return { ok: false, reason: "\u041D\u0435\u0434\u043E\u0441\u0442\u0430\u0442\u043E\u0447\u043D\u043E \u0434\u0435\u043D\u0435\u0433" };
    actor.money -= wDef.price;
    if (wDef.slot === 1) actor.primaryWeapon = wDef.id;
    if (wDef.slot === 2) actor.secondaryWeapon = wDef.id;
    actor.activeWeapon = wDef.id;
    actor.ammo = wDef.magSize;
    actor.reserveAmmo = wDef.reserveAmmo;
    actor.reloading = false;
    return { ok: true };
  }
  updateBotAI(room, actor, dt) {
    if (!actor.alive || !actor.isBot) return;
    let brain = room.botBrains.get(actor.id);
    if (!brain) {
      brain = this.createBrain(0);
      room.botBrains.set(actor.id, brain);
    }
    if (room.phase === "buy") return;
    if (actor.flashedTimer > 0) {
      actor.flashedTimer = Math.max(0, actor.flashedTimer - dt);
      return;
    }
    const eyeY = actor.y + (actor.crouching ? 1.15 : 1.58);
    const diffAccuracy = room.difficulty === "hard" ? 0.115 : room.difficulty === "normal" ? 0.165 : 0.22;
    const diffReaction = room.difficulty === "hard" ? 0.42 : room.difficulty === "normal" ? 0.68 : 0.95;
    const acquireDelay = room.difficulty === "hard" ? 0.38 : room.difficulty === "normal" ? 0.62 : 0.88;
    let bestEnemy = null;
    let bestEnemyDist = 42;
    for (const other of room.actors.values()) {
      if (!other.alive || other.team === actor.team) continue;
      const dist = Math.hypot(other.x - actor.x, other.z - actor.z);
      if (dist > bestEnemyDist) continue;
      const otherChestY = other.y + (other.crouching ? 0.72 : 1.05);
      if (hasLineOfSight(actor.x, eyeY, actor.z, other.x, otherChestY, other.z, MAP_BOXES)) {
        bestEnemyDist = dist;
        bestEnemy = other;
      }
    }
    if (bestEnemy) {
      if (brain.lastEnemyId !== bestEnemy.id) {
        brain.lastEnemyId = bestEnemy.id;
        brain.acquireTimer = acquireDelay + Math.random() * 0.28;
      }
      brain.acquireTimer = Math.max(0, brain.acquireTimer - dt);
      const dx = bestEnemy.x - actor.x;
      const dz = bestEnemy.z - actor.z;
      const targetChestY = bestEnemy.y + (bestEnemy.crouching ? 0.7 : 1.02);
      const dy = targetChestY - eyeY;
      actor.yaw = Math.atan2(-dx, -dz);
      actor.pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.8, 0.8);
      brain.strafeTimer -= dt;
      if (brain.strafeTimer <= 0) {
        brain.strafeDir = -brain.strafeDir;
        brain.strafeTimer = 0.8 + Math.random() * 0.9;
      }
      const moveSpd = bestEnemyDist > 16 ? 1.9 : 2.8;
      const sx = Math.cos(actor.yaw) * brain.strafeDir * moveSpd * dt;
      const sz = -Math.sin(actor.yaw) * brain.strafeDir * moveSpd * dt;
      const col = resolvePlayerAABB(actor.x + sx, actor.y, actor.z + sz, 0.45, 1.78, MAP_BOXES);
      actor.x = col.x;
      actor.z = col.z;
      actor.y = getGroundHeightAt(actor.x, actor.z, actor.y);
      brain.shootCooldown -= dt;
      if (brain.acquireTimer <= 0 && brain.shootCooldown <= 0) {
        const wDef = WEAPONS[actor.activeWeapon] ?? WEAPONS.ak47;
        if (actor.ammo <= 0) {
          actor.ammo = wDef.magSize;
          brain.shootCooldown = wDef.reloadTime;
        } else {
          actor.ammo--;
          const fx = -Math.sin(actor.yaw) * Math.cos(actor.pitch);
          const fy = Math.sin(actor.pitch);
          const fz = -Math.cos(actor.yaw) * Math.cos(actor.pitch);
          const spread = bestEnemy.isBot ? diffAccuracy * 0.75 : diffAccuracy;
          const sdx = fx + (Math.random() - 0.5) * spread;
          const sdy = fy + (Math.random() - 0.5) * (spread * 0.85);
          const sdz = fz + (Math.random() - 0.5) * spread;
          this.performShot(room, actor, actor.activeWeapon, actor.x, eyeY, actor.z, sdx, sdy, sdz);
          brain.shootCooldown = Math.max(
            60 / wDef.rpm,
            diffReaction * (0.85 + Math.random() * 0.6)
          );
        }
      }
      return;
    } else {
      brain.lastEnemyId = null;
    }
    if (actor.team === "T" && actor.hasBomb && room.bomb.status === "carried") {
      const site = isPointInBombSite(actor.x, actor.z);
      if (site) {
        room.bomb.plantingBy = actor.id;
        room.bomb.plantProgress += dt / 3;
        if (room.bomb.plantProgress >= 1) {
          room.bomb.status = "planted";
          room.bomb.site = site;
          room.bomb.x = actor.x;
          room.bomb.y = actor.y;
          room.bomb.z = actor.z;
          room.bomb.plantTimeLeft = BOMB_EXPLODE_SECONDS;
          room.bomb.plantingBy = null;
          room.bomb.plantProgress = 0;
          actor.hasBomb = false;
          room.bombPlantedThisRound = true;
          room.phase = "planted";
          actor.money = Math.min(16e3, actor.money + 300);
          this.emitRoomBroadcast(room, {
            type: "announcement",
            text: `\u0411\u043E\u043C\u0431\u0430 \u0437\u0430\u043B\u043E\u0436\u0435\u043D\u0430 \u043D\u0430 \u0442\u043E\u0447\u043A\u0435 ${site}!`,
            tone: "t"
          });
        }
        return;
      }
    }
    if (actor.team === "CT" && room.bomb.status === "planted") {
      const dBomb = Math.hypot(room.bomb.x - actor.x, room.bomb.z - actor.z);
      if (dBomb < 2.4) {
        room.bomb.defusingBy = actor.id;
        const defuseSec = actor.hasDefuseKit ? 5 : 10;
        room.bomb.defuseProgress += dt / defuseSec;
        if (room.bomb.defuseProgress >= 1) {
          room.bomb.status = "defused";
          room.bomb.defusingBy = null;
          actor.money = Math.min(16e3, actor.money + 300);
          this.endRound(room, "CT", "bomb_defused");
        }
        return;
      }
    }
    brain.retargetTimer -= dt;
    let targetWp = WAYPOINTS.find((w) => w.id === brain.targetWpId) ?? null;
    if (!targetWp || brain.retargetTimer <= 0 || Math.hypot(targetWp.x - actor.x, targetWp.z - actor.z) < 2.2) {
      brain.retargetTimer = 2.5 + Math.random() * 2;
      if (room.bomb.status === "planted") {
        const targetSiteId = room.bomb.site === "A" ? "a_site" : "b_site";
        targetWp = WAYPOINTS.find((w) => w.id === targetSiteId) ?? WAYPOINTS[0];
      } else if (actor.team === "T" && actor.hasBomb) {
        const targetSiteId = Math.random() < 0.5 ? "a_site" : "b_site";
        const goal = WAYPOINTS.find((w) => w.id === targetSiteId);
        targetWp = this.findNextWaypoint(actor.x, actor.z, goal.id);
      } else {
        const goalPool = actor.team === "CT" ? ["a_site", "b_site", "mid_north", "a_conn", "b_conn"] : ["a_site", "b_site", "mid_south", "a_long_n", "b_tun_n"];
        const goalId = goalPool[Math.floor(Math.random() * goalPool.length)];
        targetWp = this.findNextWaypoint(actor.x, actor.z, goalId);
      }
      brain.targetWpId = targetWp?.id ?? null;
    }
    if (targetWp) {
      const dx = targetWp.x - actor.x;
      const dz = targetWp.z - actor.z;
      const dist = Math.hypot(dx, dz) || 1;
      const speed = 4.6;
      const nx = actor.x + dx / dist * speed * dt;
      const nz = actor.z + dz / dist * speed * dt;
      const col = resolvePlayerAABB(nx, actor.y, nz, 0.45, 1.78, MAP_BOXES);
      actor.x = clamp(col.x, -MAP_HALF_SIZE + 1.5, MAP_HALF_SIZE - 1.5);
      actor.z = clamp(col.z, -MAP_HALF_SIZE + 1.5, MAP_HALF_SIZE - 1.5);
      actor.y = getGroundHeightAt(actor.x, actor.z, actor.y);
      actor.yaw = Math.atan2(-dx, -dz);
      actor.pitch = 0;
    }
  }
  findNextWaypoint(x, z, goalId) {
    let closest = WAYPOINTS[0];
    let minD = Infinity;
    for (const w of WAYPOINTS) {
      const d = Math.hypot(w.x - x, w.z - z);
      if (d < minD) {
        minD = d;
        closest = w;
      }
    }
    if (closest.id === goalId) return closest;
    const goal = WAYPOINTS.find((w) => w.id === goalId);
    if (!goal) return closest;
    let best = closest;
    let bestD = Infinity;
    for (const nid of closest.neighbors) {
      const n = WAYPOINTS.find((w) => w.id === nid);
      if (!n) continue;
      const d = Math.hypot(n.x - goal.x, n.z - goal.z);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }
  updateGrenades(room, dt) {
    for (let i = room.grenades.length - 1; i >= 0; i--) {
      const g = room.grenades[i];
      if (!g.detonated) {
        g.vy -= 18 * dt;
        const nx = g.x + g.vx * dt;
        const nz = g.z + g.vz * dt;
        const col = resolvePlayerAABB(nx, g.y, nz, 0.2, 0.3, MAP_BOXES);
        if (col.collided) {
          g.vx *= -0.45;
          g.vz *= -0.45;
        }
        g.x = col.x;
        g.z = col.z;
        g.y += g.vy * dt;
        const ground = getGroundHeightAt(g.x, g.z, g.y);
        if (g.y <= ground + 0.12) {
          g.y = ground + 0.12;
          g.vy = -g.vy * 0.4;
          g.vx *= 0.62;
          g.vz *= 0.62;
        }
        g.fuse -= dt;
        if (g.fuse <= 0) {
          g.detonated = true;
          this.emitRoomBroadcast(room, {
            type: "grenade_explode",
            grenadeId: g.id,
            grenadeType: g.type,
            x: g.x,
            y: g.y,
            z: g.z
          });
          if (g.type === "he") {
            for (const a of room.actors.values()) {
              if (!a.alive) continue;
              const d = Math.hypot(a.x - g.x, a.y + 1 - g.y, a.z - g.z);
              if (d < 9.5) {
                const dmg = Math.round((1 - d / 9.5) * 98);
                a.hp = Math.max(0, a.hp - dmg);
                a.hurtFlash = 0.35;
                if (a.hp <= 0) {
                  a.alive = false;
                  a.deaths++;
                  const owner = room.actors.get(g.ownerId);
                  if (owner && owner.team !== a.team) {
                    owner.kills++;
                    owner.money = Math.min(16e3, owner.money + 300);
                  }
                  this.emitRoomBroadcast(room, {
                    type: "kill",
                    entry: {
                      id: `kill_he_${Date.now()}_${Math.random()}`,
                      killerName: owner?.name ?? "\u0413\u0440\u0430\u043D\u0430\u0442\u0430",
                      killerTeam: g.ownerTeam,
                      victimName: a.name,
                      victimTeam: a.team,
                      weaponId: "he",
                      headshot: false,
                      timestamp: Date.now()
                    }
                  });
                }
              }
            }
          } else if (g.type === "flash") {
            for (const a of room.actors.values()) {
              if (!a.alive) continue;
              const d = Math.hypot(a.x - g.x, a.z - g.z);
              if (d < 20 && hasLineOfSight(a.x, a.y + 1.5, a.z, g.x, g.y + 0.3, g.z, MAP_BOXES)) {
                a.flashedTimer = clamp(3.2 * (1 - d / 24), 0.7, 3.2);
              }
            }
          } else if (g.type === "smoke") {
            g.smokeLeft = 14;
          }
        }
      } else if (g.type === "smoke") {
        g.smokeLeft -= dt;
        if (g.smokeLeft <= 0) room.grenades.splice(i, 1);
      } else {
        room.grenades.splice(i, 1);
      }
    }
  }
};

// server.ts
var PORT = Number(process.env.PORT) || 3e3;
var TICK_RATE = 20;
var SNAPSHOT_INTERVAL_MS = 1e3 / TICK_RATE;
var socketByClientId = /* @__PURE__ */ new Map();
var nextSocketId = 1;
function sendWs(ws, msg) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}
var roomManager = new SimRoomManager(
  {
    sendToClient: (clientId, msg) => {
      sendWs(socketByClientId.get(clientId), msg);
    },
    broadcastRoom: (_roomId, clientIds, msg) => {
      const payload = JSON.stringify(msg);
      for (const cid of clientIds) {
        const ws = socketByClientId.get(cid);
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(payload);
        }
      }
    },
    onRoomsListChanged: (roomsList) => {
      const payload = JSON.stringify({ type: "rooms_list", rooms: roomsList });
      for (const ws of socketByClientId.values()) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(payload);
        }
      }
    }
  },
  "ws"
);
roomManager.createRoom({
  id: "bastion-1",
  name: "\u041F\u0435\u0441\u0447\u0430\u043D\u044B\u0439 \u0431\u0430\u0441\u0442\u0438\u043E\u043D #1",
  mode: "competitive",
  difficulty: "normal",
  roundsToWin: 5,
  isDefault: true
});
roomManager.createRoom({
  id: "warmup-mid",
  name: "\u0420\u0430\u0437\u043C\u0438\u043D\u043A\u0430 Mid 5\xD75",
  mode: "deathmatch",
  difficulty: "easy",
  roundsToWin: 10,
  isDefault: true
});
var lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - lastTick) / 1e3);
  lastTick = now;
  roomManager.tickAll(dt, now, true);
}, SNAPSHOT_INTERVAL_MS);
function getLanUrls(port) {
  const ifaces = os.networkInterfaces();
  const urls = [];
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === "IPv4" && !iface.internal && !iface.address.startsWith("169.254.")) {
        urls.push(`${iface.address}:${port}`);
      }
    }
  }
  return urls;
}
async function bootstrap() {
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    next();
  });
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      rooms: roomManager.rooms.size,
      players: socketByClientId.size,
      lanUrls: getLanUrls(PORT)
    });
  });
  app.get("/api/rooms", (_req, res) => {
    res.json({ rooms: roomManager.getRoomSummaries(), lanUrls: getLanUrls(PORT) });
  });
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (ws) => {
    const clientId = `ws_${Date.now().toString(36)}_${nextSocketId++}`;
    socketByClientId.set(clientId, ws);
    roomManager.registerClient(clientId, "\u0411\u043E\u0435\u0446");
    sendWs(ws, { type: "rooms_list", rooms: roomManager.getRoomSummaries() });
    ws.on("message", (data) => {
      try {
        const parsed = JSON.parse(String(data));
        roomManager.handleClientMessage(clientId, parsed);
      } catch {
      }
    });
    ws.on("close", () => {
      roomManager.unregisterClient(clientId);
      socketByClientId.delete(clientId);
    });
  });
  const isProd = process.env.NODE_ENV === "production";
  const distPath = process.env.DIST_PATH ? path.resolve(process.env.DIST_PATH) : path.resolve(process.cwd(), "dist");
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  const host = process.env.HOST || "0.0.0.0";
  server.listen(PORT, host, () => {
    console.log(
      `STRIKEPOINT server running on http://${host === "0.0.0.0" ? "localhost" : host}:${PORT} (WebSocket /ws)`
    );
  });
}
bootstrap().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
