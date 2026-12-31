import test from 'node:test';
import assert from 'node:assert/strict';
import { computeWalkPose, createRagdollState, stepRagdoll } from './actorMotion';

test('Idle walk pose keeps legs nearly planted with subtle breathing', () => {
  const idle = computeWalkPose(0, false, 1.2, 0.5, 0);
  assert.ok(Math.abs(idle.leftLegPitch) < 0.01);
  assert.ok(Math.abs(idle.rightLegPitch) < 0.01);
  assert.ok(idle.leftKneePitch <= 0, 'Knee flexion must bend backward (negative X)');
  assert.ok(idle.rightKneePitch <= 0, 'Knee flexion must bend backward (negative X)');
  assert.ok(Math.abs(idle.torsoYaw) < 0.01);
});

test('Running walk pose drives asymmetric knee bend, forward torso lean, and counter-twist', () => {
  // At stridePhase = PI/2: left leg swings forward (+), right leg trails behind pushing off (-) with bent knee
  const run = computeWalkPose(5.4, false, Math.PI / 2, 1.0, 0);
  assert.ok(run.leftLegPitch > 0.38, 'Left leg should swing forward (+X)');
  assert.ok(run.leftLegPitch * run.rightLegPitch < 0, 'Legs should swing oppositely');
  assert.ok(run.leftKneePitch <= 0 && run.rightKneePitch <= 0, 'Knees must bend backward (negative X)');
  assert.ok(run.rightKneePitch < run.leftKneePitch, 'Trailing push-off leg bends backward more than forward heel-strike leg');
  assert.ok(run.torsoPitch < -0.08, 'Runner should lean forward (-X)');
  assert.ok(run.torsoYaw > 0.05, 'Torso should counter-rotate against forward left leg');

  // At stridePhase = 0: left leg passes mid-swing with strong backward knee bend while right leg plants straight
  const passing = computeWalkPose(5.4, false, 0, 1.0, 0);
  assert.ok(passing.leftKneePitch < passing.rightKneePitch - 0.3, 'Passing swing leg should lift with deeper backward knee bend');
});

test('Ragdoll falls backward on frontal shot, bounces on ground, and settles flat', () => {
  // Actor faces -Z (yaw = 0); frontal shot travels +Z
  const r = createRagdollState(0, 0, 1, true, 42);
  assert.ok(r.targetPitch > 0, 'Frontal shot should knock actor backward (+PI/2)');
  assert.ok(r.vz > 0, 'Frontal shot should impart +Z knockback velocity');

  let bounced = false;
  for (let i = 0; i < 120; i++) {
    if (stepRagdoll(r, 1 / 60)) bounced = true;
  }
  assert.equal(bounced, true, 'Ragdoll should trigger ground impact at least once');
  assert.equal(r.settled, true, 'Ragdoll should settle flat to rest');
  assert.ok(Math.abs(r.bodyPitch - Math.PI / 2) < 0.05);
  assert.ok(r.offsetZ > 0.2, 'Body should have slid backward from impact impulse');
});

test('Ragdoll falls forward when shot from behind', () => {
  // Actor faces -Z (yaw = 0); rear shot travels -Z
  const r = createRagdollState(0, 0, -1, false, 7);
  assert.ok(r.targetPitch < 0, 'Shot from behind should knock actor forward (-PI/2)');
  assert.ok(r.vz < 0, 'Rear shot should impart -Z knockback velocity');
});
