import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDamage,
  calculateRoundEconomy,
  calculateWeaponSpread,
  getSprayOffset,
  getWearFromFloat,
  hasLineOfSight,
  rayHitPlayer,
  resolvePlayerAABB,
  rollCaseDrop,
  rollRarity,
} from './ballistics';
import { MAP_BOXES, isPointInBombSite } from './mapData';
import { CASES, OPERATOR_SKINS } from './skins';

test('AK-47M one-shots through helmet at rifle range', () => {
  const dmg = calculateDamage({
    weaponId: 'ak47',
    hitZone: 'head',
    distanceMeters: 15,
    targetArmor: 100,
    targetHasHelmet: true,
  });
  assert.ok(dmg.hpDamage >= 100, `Expected lethal headshot >=100, got ${dmg.hpDamage}`);
  assert.ok(dmg.armorDamage > 0);
});

test('AWP-X one-shots armored chest', () => {
  const dmg = calculateDamage({
    weaponId: 'awp',
    hitZone: 'chest',
    distanceMeters: 25,
    targetArmor: 100,
    targetHasHelmet: true,
  });
  assert.ok(dmg.hpDamage >= 100, `Expected lethal AWP body shot >=100, got ${dmg.hpDamage}`);
});

test('USP-T kills unarmored head in one shot but not helmeted head', () => {
  const unarmored = calculateDamage({
    weaponId: 'usp',
    hitZone: 'head',
    distanceMeters: 10,
    targetArmor: 0,
    targetHasHelmet: false,
  });
  const helmeted = calculateDamage({
    weaponId: 'usp',
    hitZone: 'head',
    distanceMeters: 10,
    targetArmor: 100,
    targetHasHelmet: true,
  });
  assert.ok(unarmored.hpDamage >= 100);
  assert.ok(helmeted.hpDamage < 100);
});

test('Movement and airborne states increase weapon spread; crouching reduces it', () => {
  const still = calculateWeaponSpread({
    weaponId: 'ak47',
    speed: 0,
    crouching: false,
    airborne: false,
    scoped: false,
    recoilBloom: 0,
  });
  const crouch = calculateWeaponSpread({
    weaponId: 'ak47',
    speed: 0,
    crouching: true,
    airborne: false,
    scoped: false,
    recoilBloom: 0,
  });
  const running = calculateWeaponSpread({
    weaponId: 'ak47',
    speed: 6.3,
    crouching: false,
    airborne: false,
    scoped: false,
    recoilBloom: 0,
  });
  const jumping = calculateWeaponSpread({
    weaponId: 'ak47',
    speed: 2,
    crouching: false,
    airborne: true,
    scoped: false,
    recoilBloom: 0,
  });
  assert.ok(crouch < still);
  assert.ok(running > still * 5);
  assert.ok(jumping > running);
});

test('Spray pattern climbs upward over consecutive shots', () => {
  const [p0] = getSprayOffset('ak47', 0);
  const [p5] = getSprayOffset('ak47', 5);
  assert.equal(p0, 0);
  assert.ok(p5 > 0.08, `Expected upward recoil kick > 0.08 rad, got ${p5}`);
});

test('Round economy calculates loss streak bonus and bomb plant bonus', () => {
  const firstLoss = calculateRoundEconomy({
    won: false,
    reason: 'elim',
    lossStreak: 0,
    plantedBomb: true,
    team: 'T',
  });
  assert.equal(firstLoss.reward, 2200);
  assert.equal(firstLoss.nextLossStreak, 1);

  const maxLoss = calculateRoundEconomy({
    won: false,
    reason: 'elim',
    lossStreak: 4,
    plantedBomb: false,
    team: 'CT',
  });
  assert.equal(maxLoss.reward, 3400);
  assert.equal(maxLoss.nextLossStreak, 4);

  const bombWin = calculateRoundEconomy({
    won: true,
    reason: 'bomb_defused',
    lossStreak: 2,
    plantedBomb: false,
    team: 'CT',
  });
  assert.equal(bombWin.reward, 3500);
  assert.equal(bombWin.nextLossStreak, 1);
});

test('Collision pushes player smoothly outside solid walls', () => {
  const res = resolvePlayerAABB(33.2, 0, 0, 0.45, 1.78, MAP_BOXES);
  assert.equal(res.collided, true);
  assert.ok(res.x <= 32.56, `Expected player pushed inside east wall, got x=${res.x}`);
});

test('Ray hit detection distinguishes head vs chest', () => {
  const headHit = rayHitPlayer(0, 1.62, 0, 0, 0, -1, 0, 0, -10, false, 30);
  assert.equal(headHit?.zone, 'head');

  const chestHit = rayHitPlayer(0, 1.25, 0, 0, 0, -1, 0, 0, -10, false, 30);
  assert.equal(chestHit?.zone, 'chest');
});

test('Bomb site detection and mid line-of-sight work on map data', () => {
  assert.equal(isPointInBombSite(22.5, -8), 'A');
  assert.equal(isPointInBombSite(-22.5, -8.5), 'B');
  assert.equal(isPointInBombSite(0, 0), null);
  assert.equal(hasLineOfSight(0, 1.5, -18, 0, 1.5, 10, MAP_BOXES), true);
  // Wall between mid and B site blocks LOS
  assert.equal(hasLineOfSight(-5, 1.5, 12, -20, 1.5, 12, MAP_BOXES), false);
});

test('Case drop rarity tiers and wear labels map correctly', () => {
  assert.equal(getWearFromFloat(0.03), 'FN');
  assert.equal(getWearFromFloat(0.11), 'MW');
  assert.equal(getWearFromFloat(0.25), 'FT');
  assert.equal(getWearFromFloat(0.41), 'WW');
  assert.equal(getWearFromFloat(0.65), 'BS');

  assert.equal(rollRarity(() => 0.001), 'special');
  assert.equal(rollRarity(() => 0.005), 'covert');
  assert.equal(rollRarity(() => 0.5), 'milspec');

  const drop = rollCaseDrop('sandstone', () => 0.0005);
  assert.equal(drop.weaponId, 'knife');
  assert.equal(drop.wear, 'FN');
});

test('Operator case costs 10000, has sprites on all cases, and drops operator skins', () => {
  for (const c of CASES) {
    assert.ok(c.spriteUrl && c.spriteUrl.startsWith('/src/assets/images/'), `Missing spriteUrl on ${c.id}`);
  }
  const opCase = CASES.find((c) => c.id === 'operators');
  assert.ok(opCase, 'operators case missing');
  assert.equal(opCase.price, 10000);
  assert.equal(opCase.keyPrice, 0);
  assert.equal(opCase.isOperatorCase, true);

  const normalOp = rollCaseDrop('operators', () => 0.5);
  assert.equal(normalOp.kind, 'operator');
  assert.ok(normalOp.operatorSkinId && OPERATOR_SKINS[normalOp.operatorSkinId]);

  const specialOp = rollCaseDrop('operators', () => 0.0005);
  assert.equal(specialOp.kind, 'operator');
  assert.equal(specialOp.operatorSkinId, 'op_sovereign');
});
