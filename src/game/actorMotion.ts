export interface ActorAnimState {
  prevX: number;
  prevZ: number;
  smoothSpeed: number;
  stridePhase: number;
  wasAlive: boolean;
  ragdoll: RagdollState | null;
}

export interface WalkPose {
  bodyY: number;
  bodyX: number;
  torsoY: number;
  torsoPitch: number;
  torsoRoll: number;
  torsoYaw: number;
  leftLegPitch: number;
  rightLegPitch: number;
  leftKneePitch: number;
  rightKneePitch: number;
  weaponBobY: number;
  weaponRoll: number;
}

export interface RagdollState {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  vx: number;
  vy: number;
  vz: number;
  bodyPitch: number;
  pitchVel: number;
  targetPitch: number; // +PI/2 falls backward, -PI/2 falls forward
  bodyRoll: number;
  rollVel: number;
  targetRoll: number;
  torsoYaw: number;
  torsoYawVel: number;
  headPitch: number;
  headPitchVel: number;
  leftLeg: number;
  leftLegVel: number;
  leftLegTarget: number;
  rightLeg: number;
  rightLegVel: number;
  rightLegTarget: number;
  leftKnee: number;
  rightKnee: number;
  weaponPitch: number;
  weaponRoll: number;
  weaponVel: number;
  hitGroundOnce: boolean;
  settled: boolean;
  age: number;
}

export function createActorAnimState(x: number, z: number, alive: boolean): ActorAnimState {
  return {
    prevX: x,
    prevZ: z,
    smoothSpeed: 0,
    stridePhase: Math.random() * Math.PI * 2,
    wasAlive: alive,
    ragdoll: null,
  };
}

/**
 * Computes a realistic biomechanical tactical walk/run/crouch/idle pose
 * driven by measured ground speed so feet match real world displacement.
 */
export function computeWalkPose(
  smoothSpeed: number,
  crouching: boolean,
  stridePhase: number,
  time: number,
  phaseSeed: number
): WalkPose {
  const refSpeed = crouching ? 3.0 : 5.4;
  const moveBlend = Math.min(1, Math.max(0, smoothSpeed / refSpeed));
  const breath = Math.sin(time * 2.1 + phaseSeed);

  const s = Math.sin(stridePhase);
  const sOpp = Math.sin(stridePhase + Math.PI);
  const c = Math.cos(stridePhase);

  // Right-hand rule around +X on a -Y hanging leg: +rotation.x swings FORWARD (-Z), -rotation.x swings BACKWARD (+Z).
  // Therefore knees bend anatomically BACKWARD with NEGATIVE rotation.x.
  const legAmp = crouching ? 0.28 : 0.44;
  const baseCrouchHip = crouching ? 0.52 : 0;

  const leftLegPitch = baseCrouchHip + s * legAmp * moveBlend;
  const rightLegPitch = baseCrouchHip + sOpp * legAmp * moveBlend;

  // Peak knee flexion happens on lift/push-off (s < 0) and passing mid-swing (c > 0);
  // front leg extends cleanly for heel strike (s > 0, c = 0) while stance leg stays planted.
  const leftSwingLift = Math.max(0, c * 0.82 - s * 0.35 + 0.08);
  const rightSwingLift = Math.max(0, -c * 0.82 - sOpp * 0.35 + 0.08);
  const baseCrouchKnee = crouching ? -0.88 : -0.05;
  const leftKneePitch = baseCrouchKnee - leftSwingLift * (crouching ? 0.34 : 0.68) * moveBlend;
  const rightKneePitch = baseCrouchKnee - rightSwingLift * (crouching ? 0.34 : 0.68) * moveBlend;

  // Double-frequency vertical center-of-mass bob (2 dips per stride cycle)
  const strideBob = -Math.abs(s) * (crouching ? 0.025 : 0.044) * moveBlend;
  // Lateral weight shift over planted foot
  const bodyX = Math.sin(stridePhase) * 0.024 * moveBlend;

  const bodyY = (crouching ? -0.22 : 0) + strideBob;
  const torsoY = 0.86 + breath * 0.01 + Math.abs(c) * 0.016 * moveBlend;

  // Torso extends upward along +Y, so forward lean (-Z) is NEGATIVE rotation.x
  const torsoPitch = -(crouching ? 0.22 : 0.1) * moveBlend - (crouching ? 0.1 : 0);
  const torsoRoll = -Math.sin(stridePhase) * 0.032 * moveBlend;
  // Contralateral counter-twist: right shoulder (+X) moves forward (-Z) when left leg swings forward (s > 0)
  const torsoYaw = s * 0.085 * moveBlend;

  // Weapon feels weighty and lags subtly behind torso bob
  const weaponBobY = Math.sin(stridePhase * 2 - 0.5) * 0.014 * moveBlend + breath * 0.005;
  const weaponRoll = Math.sin(stridePhase - 0.4) * 0.036 * moveBlend;

  return {
    bodyY,
    bodyX,
    torsoY,
    torsoPitch,
    torsoRoll,
    torsoYaw,
    leftLegPitch,
    rightLegPitch,
    leftKneePitch,
    rightKneePitch,
    weaponBobY,
    weaponRoll,
  };
}

/**
 * Initializes a physics-driven articulated ragdoll state on death.
 * Impulse vector is in world space (unit or scaled hit direction).
 */
export function createRagdollState(
  actorYaw: number,
  impulseX: number,
  impulseZ: number,
  headshot: boolean,
  seed: number
): RagdollState {
  // Deterministic-friendly pseudo-random jitter from seed
  const r1 = Math.sin(seed * 12.9898) * 43758.5453;
  const j1 = r1 - Math.floor(r1) - 0.5;
  const r2 = Math.sin(seed * 78.233) * 43758.5453;
  const j2 = r2 - Math.floor(r2) - 0.5;

  // Determine if hit came from front or back relative to actor's forward vector (-sin yaw, -cos yaw)
  const fwdX = -Math.sin(actorYaw);
  const fwdZ = -Math.cos(actorYaw);
  const impLen = Math.hypot(impulseX, impulseZ);
  const nx = impLen > 0.01 ? impulseX / impLen : -fwdX;
  const nz = impLen > 0.01 ? impulseZ / impLen : -fwdZ;
  const dotFront = nx * fwdX + nz * fwdZ;

  // Shot from front (dotFront < 0) knocks backward (+PI/2); shot from behind knocks forward (-PI/2)
  const fallBackward = dotFront < 0.15;
  const targetPitch = fallBackward ? Math.PI / 2 : -Math.PI / 2;
  const pushSpeed = headshot ? 2.45 : 1.75;

  return {
    offsetX: 0,
    offsetY: 0.02,
    offsetZ: 0,
    vx: nx * pushSpeed + j1 * 0.45,
    vy: headshot ? 1.55 : 0.85,
    vz: nz * pushSpeed + j2 * 0.45,
    bodyPitch: fallBackward ? 0.08 : -0.08,
    pitchVel: (fallBackward ? 1 : -1) * (headshot ? 3.8 : 2.3),
    targetPitch,
    bodyRoll: 0,
    rollVel: j1 * 2.2,
    targetRoll: j1 * 0.55 + (fallBackward ? 0.16 : -0.14),
    torsoYaw: 0,
    torsoYawVel: j2 * 3.4,
    headPitch: 0,
    headPitchVel: (fallBackward ? -1 : 1) * (headshot ? 8.0 : 4.2),
    leftLeg: 0,
    leftLegVel: (fallBackward ? 1.1 : 0.7) + j1 * 0.8,
    leftLegTarget: fallBackward ? 0.24 + j1 * 0.2 : 0.14 + j1 * 0.16,
    rightLeg: 0,
    rightLegVel: (fallBackward ? 0.6 : 1.1) + j2 * 0.8,
    rightLegTarget: fallBackward ? 0.1 + j2 * 0.22 : 0.24 + j2 * 0.18,
    leftKnee: fallBackward ? -(0.32 + Math.abs(j1) * 0.42) : -(0.2 + Math.abs(j1) * 0.28),
    rightKnee: fallBackward ? -(0.18 + Math.abs(j2) * 0.34) : -(0.38 + Math.abs(j2) * 0.34),
    weaponPitch: 0,
    weaponRoll: 0,
    weaponVel: (fallBackward ? -1 : 1) * 3.8,
    hitGroundOnce: false,
    settled: false,
    age: 0,
  };
}

/**
 * Advances articulated ragdoll physics with gravity torque, ground bounce,
 * and sliding floor friction. Returns true on the frame the body slams the ground.
 */
export function stepRagdoll(r: RagdollState, rawDt: number): boolean {
  const dt = Math.min(rawDt, 0.05);
  r.age += dt;
  if (r.settled) return false;

  let justHitGround = false;

  // 1. Center-of-mass ballistic drift + floor bounce + friction
  r.vy -= 18.0 * dt;
  r.offsetX += r.vx * dt;
  r.offsetY += r.vy * dt;
  r.offsetZ += r.vz * dt;

  const restY = 0.16;
  if (r.offsetY <= restY) {
    r.offsetY = restY;
    if (r.vy < -1.1) {
      r.vy = -r.vy * 0.22;
      if (!r.hitGroundOnce) {
        r.hitGroundOnce = true;
        justHitGround = true;
      }
    } else {
      r.vy = 0;
    }
    const friction = Math.exp(-7.5 * dt);
    r.vx *= friction;
    r.vz *= friction;
  }

  // 2. Gravity-driven torque collapse (accelerates naturally as body tips!)
  const dir = r.targetPitch >= 0 ? 1 : -1;
  const gravTorque = Math.sin(r.bodyPitch) * 14.5;
  r.pitchVel += (gravTorque + dir * 2.2) * dt;
  r.pitchVel *= Math.exp(-1.15 * dt);
  r.bodyPitch += r.pitchVel * dt;

  // Hard floor collision + soft realistic bounce at ±PI/2
  if (dir > 0 && r.bodyPitch >= r.targetPitch) {
    r.bodyPitch = r.targetPitch;
    if (r.pitchVel > 1.2) {
      r.pitchVel = -r.pitchVel * 0.26;
      if (!r.hitGroundOnce) {
        r.hitGroundOnce = true;
        justHitGround = true;
      }
    } else {
      r.pitchVel = 0;
    }
  } else if (dir < 0 && r.bodyPitch <= r.targetPitch) {
    r.bodyPitch = r.targetPitch;
    if (r.pitchVel < -1.2) {
      r.pitchVel = -r.pitchVel * 0.26;
      if (!r.hitGroundOnce) {
        r.hitGroundOnce = true;
        justHitGround = true;
      }
    } else {
      r.pitchVel = 0;
    }
  }

  // 3. Secondary roll, torso twist, head whip, legs buckling, and weapon drop
  const rollSpring = (r.targetRoll - r.bodyRoll) * 11 - r.rollVel * 4.5;
  r.rollVel += rollSpring * dt;
  r.bodyRoll += r.rollVel * dt;

  r.torsoYawVel *= Math.exp(-4.2 * dt);
  r.torsoYaw += r.torsoYawVel * dt;
  r.torsoYaw = Math.max(-0.55, Math.min(0.55, r.torsoYaw));

  const headTarget = dir > 0 ? -0.35 : 0.42;
  r.headPitchVel += ((headTarget - r.headPitch) * 16 - r.headPitchVel * 5.2) * dt;
  r.headPitch += r.headPitchVel * dt;

  r.leftLegVel += ((r.leftLegTarget - r.leftLeg) * 14 - r.leftLegVel * 4.8) * dt;
  r.leftLeg += r.leftLegVel * dt;
  r.rightLegVel += ((r.rightLegTarget - r.rightLeg) * 14 - r.rightLegVel * 4.8) * dt;
  r.rightLeg += r.rightLegVel * dt;

  const wTarget = dir > 0 ? -0.7 : 0.8;
  r.weaponVel += ((wTarget - r.weaponPitch) * 12 - r.weaponVel * 4.0) * dt;
  r.weaponPitch += r.weaponVel * dt;
  r.weaponRoll += (0.55 * dir - r.weaponRoll) * Math.min(1, dt * 4.5);

  // Settle cleanly after bouncing to rest so idle dead bodies cost near-zero CPU
  const energy =
    Math.abs(r.vx) +
    Math.abs(r.vy) +
    Math.abs(r.vz) +
    Math.abs(r.pitchVel) +
    Math.abs(r.rollVel) +
    Math.abs(r.headPitchVel);
  if (r.age > 2.4 || (r.age > 0.7 && Math.abs(r.bodyPitch - r.targetPitch) < 0.02 && energy < 0.08)) {
    r.bodyPitch = r.targetPitch;
    r.offsetY = restY;
    r.settled = true;
  }

  return justHitGround;
}
