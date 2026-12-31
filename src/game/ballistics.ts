import { CASES, OPERATOR_SKINS, RARITY_META, SKINS } from './skins';
import {
  HitZone,
  InventoryItem,
  MapBox,
  Rarity,
  WearTier,
  WeaponId,
} from './types';
import { WEAPONS } from './weapons';

/**
 * Deterministic CS-style spray pattern offset (in radians).
 * Returns [pitchOffsetRad, yawOffsetRad] for a given shot index.
 */
export function getSprayOffset(weaponId: WeaponId, shotIndex: number): [number, number] {
  const def = WEAPONS[weaponId];
  if (!def || def.sprayPattern.length === 0) return [0, 0];
  const idx = Math.max(0, Math.min(shotIndex, def.sprayPattern.length - 1));
  const [pitchDeg, yawDeg] = def.sprayPattern[idx];
  const degToRad = Math.PI / 180;
  return [pitchDeg * degToRad * def.recoilScale, yawDeg * degToRad * def.recoilScale];
}

/**
 * Realistic movement + stance + recoil weapon spread calculation (radians).
 */
export function calculateWeaponSpread(params: {
  weaponId: WeaponId;
  speed: number;
  crouching: boolean;
  airborne: boolean;
  scoped: boolean;
  recoilBloom: number;
}): number {
  const def = WEAPONS[params.weaponId];
  if (!def) return 0.01;
  let spread = def.baseSpread;

  if (def.hasScope && params.scoped) {
    // Scoped snipers are laser-accurate while standing still or crouched
    spread = 0.0009;
  }

  const speedRatio = Math.min(1, params.speed / Math.max(1, def.moveSpeed));
  // Counter-strafing threshold: below 22% max speed grants nearly full accuracy
  const moveFactor = speedRatio < 0.22 ? 0 : Math.pow((speedRatio - 0.22) / 0.78, 1.4);
  spread += moveFactor * def.moveInaccuracy;

  if (params.crouching) {
    spread *= def.crouchFactor;
  }
  if (params.airborne) {
    spread += params.weaponId === 'ssg08' ? 0.012 : 0.095;
  }
  spread += Math.max(0, params.recoilBloom) * 0.025;
  return spread;
}

/**
 * CS-accurate damage calculation with hitzone multipliers, distance falloff,
 * and armor/helmet penetration.
 */
export function calculateDamage(params: {
  weaponId: WeaponId;
  hitZone: HitZone;
  distanceMeters: number;
  targetArmor: number;
  targetHasHelmet: boolean;
}): { hpDamage: number; armorDamage: number; killedHelmet: boolean } {
  const def = WEAPONS[params.weaponId];
  if (!def) return { hpDamage: 0, armorDamage: 0, killedHelmet: false };

  const zoneMult: Record<HitZone, number> = {
    head: 4.0,
    chest: 1.0,
    stomach: 1.25,
    limb: 0.75,
  };

  // Convert meters to Source-style 500u (~12.7m) falloff steps
  const rangeSteps = Math.max(0, params.distanceMeters / 12.7);
  const falloff = Math.pow(def.rangeModifier, rangeSteps);
  let rawDamage = def.damage * zoneMult[params.hitZone] * falloff;

  const armored =
    params.targetArmor > 0 &&
    params.hitZone !== 'limb' &&
    (params.hitZone !== 'head' || params.targetHasHelmet);

  if (!armored) {
    return {
      hpDamage: Math.max(1, Math.round(rawDamage)),
      armorDamage: 0,
      killedHelmet: false,
    };
  }

  const healthDmg = rawDamage * def.armorPenetration;
  const absorbed = rawDamage - healthDmg;
  const armorCost = Math.min(params.targetArmor, Math.max(1, Math.round(absorbed * 0.5)));
  const finalHp =
    armorCost < absorbed * 0.5
      ? Math.round(healthDmg + (absorbed - armorCost * 2))
      : Math.round(healthDmg);

  return {
    hpDamage: Math.max(1, finalHp),
    armorDamage: armorCost,
    killedHelmet: params.hitZone === 'head' && params.targetHasHelmet && finalHp > 0,
  };
}

/**
 * CS:GO competitive economy reward calculator.
 */
export function calculateRoundEconomy(params: {
  won: boolean;
  reason: 'elim' | 'bomb_exploded' | 'bomb_defused' | 'time';
  lossStreak: number; // 0..4
  plantedBomb: boolean;
  team: 'CT' | 'T';
}): { reward: number; nextLossStreak: number } {
  const cappedStreak = Math.max(0, Math.min(4, params.lossStreak));
  if (params.won) {
    const base =
      params.reason === 'bomb_exploded' || params.reason === 'bomb_defused' ? 3500 : 3250;
    return { reward: base, nextLossStreak: Math.max(0, cappedStreak - 1) };
  }
  let reward = 1400 + cappedStreak * 500;
  if (params.team === 'T' && params.plantedBomb) {
    reward += 800;
  }
  return { reward, nextLossStreak: Math.min(4, cappedStreak + 1) };
}

/**
 * Circle-vs-AABB sliding collision resolution in XZ plane.
 * Respects walkable heights so players can walk smoothly up onto platforms and crates.
 */
export function resolvePlayerAABB(
  x: number,
  y: number,
  z: number,
  radius: number,
  playerHeight: number,
  boxes: MapBox[]
): { x: number; z: number; collided: boolean } {
  let rx = x;
  let rz = z;
  let collided = false;

  for (const box of boxes) {
    const boxTop = box.y + box.h / 2;
    const boxBottom = box.y - box.h / 2;
    // Skip boxes completely below feet (with step tolerance) or above head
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
        rx += (dx / dist) * push;
        rz += (dz / dist) * push;
      } else {
        // Center is inside box; push out along shortest axis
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

/**
 * Fast slab-method ray vs AABB intersection test.
 * Returns distance t >= 0 along normalized direction, or null if no hit.
 */
export function rayIntersectsAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: MapBox,
  maxDist = Infinity
): number | null {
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

export function getClosestMapHit(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  boxes: MapBox[],
  maxDist = 120
): { distance: number; box: MapBox } | null {
  let bestDist = maxDist;
  let bestBox: MapBox | null = null;
  for (const box of boxes) {
    const t = rayIntersectsAABB(ox, oy, oz, dx, dy, dz, box, bestDist);
    if (t !== null && t < bestDist) {
      bestDist = t;
      bestBox = box;
    }
  }
  return bestBox ? { distance: bestDist, box: bestBox } : null;
}

export function hasLineOfSight(
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  boxes: MapBox[]
): boolean {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const vz = z2 - z1;
  const len = Math.hypot(vx, vy, vz);
  if (len < 0.01) return true;
  const hit = getClosestMapHit(x1, y1, z1, vx / len, vy / len, vz / len, boxes, len - 0.15);
  return hit === null;
}

/**
 * Ray vs vertical cylinder/capsule check returning exact HitZone (head/chest/stomach/limb).
 */
export function rayHitPlayer(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  px: number,
  py: number,
  pz: number,
  crouching: boolean,
  maxDist: number
): { distance: number; zone: HitZone } | null {
  const totalHeight = crouching ? 1.32 : 1.78;
  const headRadius = 0.21;
  const headCenterY = py + totalHeight - 0.16;

  // Check head sphere first (prioritize crisp headshots!)
  const hx = px - ox;
  const hy = headCenterY - oy;
  const hz = pz - oz;
  const hProj = hx * dx + hy * dy + hz * dz;
  if (hProj >= 0 && hProj <= maxDist) {
    const closestSq = hx * hx + hy * hy + hz * hz - hProj * hProj;
    if (closestSq <= headRadius * headRadius) {
      const dist = Math.max(0, hProj - Math.sqrt(headRadius * headRadius - closestSq));
      if (dist <= maxDist) {
        return { distance: dist, zone: 'head' };
      }
    }
  }

  // Body cylinder check in XZ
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
          let zone: HitZone = 'chest';
          if (relY < 0.42) zone = 'limb';
          else if (relY < 0.62) zone = 'stomach';
          return { distance: t, zone };
        }
      }
    }
  }

  return null;
}

/**
 * CS-style wear condition from float [0..1].
 */
export function getWearFromFloat(floatValue: number): WearTier {
  if (floatValue < 0.07) return 'FN';
  if (floatValue < 0.15) return 'MW';
  if (floatValue < 0.38) return 'FT';
  if (floatValue < 0.45) return 'WW';
  return 'BS';
}

/**
 * Roll a rarity tier using authentic CS drop probabilities (with optional RNG injection for tests).
 */
export function rollRarity(rng: () => number = Math.random): Rarity {
  const r = rng();
  let acc = 0;
  acc += RARITY_META.special.chance;
  if (r < acc) return 'special';
  acc += RARITY_META.covert.chance;
  if (r < acc) return 'covert';
  acc += RARITY_META.classified.chance;
  if (r < acc) return 'classified';
  acc += RARITY_META.restricted.chance;
  if (r < acc) return 'restricted';
  return 'milspec';
}

/**
 * Roll an InventoryItem drop from a specific case.
 */
export function rollCaseDrop(
  caseId: string,
  rng: () => number = Math.random
): InventoryItem {
  const caseDef = CASES.find((c) => c.id === caseId) ?? CASES[0];
  const rarity = rollRarity(rng);

  if (caseDef.isOperatorCase) {
    let opPool: string[] = [];
    if (rarity === 'special') {
      opPool = caseDef.specialSkinIds;
    } else {
      opPool = caseDef.skinIds.filter((id) => OPERATOR_SKINS[id]?.rarity === rarity);
    }
    if (opPool.length === 0) {
      opPool = caseDef.skinIds;
    }
    const opId = opPool[Math.floor(rng() * opPool.length)];
    const op = OPERATOR_SKINS[opId];
    return {
      uid: `op_${Date.now()}_${Math.floor(rng() * 1e9)}`,
      kind: 'operator',
      skinId: op.id,
      operatorSkinId: op.id,
      weaponId: 'knife',
      floatValue: 0,
      wear: 'FN',
      statTrak: false,
      statTrakKills: 0,
      obtainedAt: Date.now(),
    };
  }

  let pool: string[] = [];
  if (rarity === 'special') {
    pool = caseDef.specialSkinIds;
  } else {
    pool = caseDef.skinIds.filter((id) => SKINS[id]?.rarity === rarity);
  }
  if (pool.length === 0) {
    pool = caseDef.skinIds;
  }

  const skinId = pool[Math.floor(rng() * pool.length)];
  const skin = SKINS[skinId];
  const floatValue = Number(
    (skin.minFloat + rng() * (skin.maxFloat - skin.minFloat)).toFixed(4)
  );
  const wear = getWearFromFloat(floatValue);
  const statTrak = rng() < 0.12;

  return {
    uid: `item_${Date.now()}_${Math.floor(rng() * 1e9)}`,
    kind: 'weapon',
    skinId: skin.id,
    weaponId: skin.weaponId,
    floatValue,
    wear,
    statTrak,
    statTrakKills: 0,
    obtainedAt: Date.now(),
  };
}
