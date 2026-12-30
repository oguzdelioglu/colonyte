// Animation of bee and hornet: feet stay where they stand, legs reach their target, no invalid numbers.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBee } from '../../client/src/bee/anatomy.ts';
import { Animator, AnimInput, BEE_PLAN, HORNET_PLAN } from '../../client/src/bee/animator.ts';
import { buildHornet } from '../../client/src/bee/hornet.ts';
import { legRest, solveLeg } from '../../client/src/bee/ik.ts';
import { ROW } from '../../client/src/bee/rig.ts';
import { Act, Mode } from '../../shared/actions.ts';

const FPS = 60;
/** Bone transforms of one animal, as the animator writes them. */
const newPose = () => new Float32Array(ROW.width * 4);

const COARSE_MODEL = { q: 0.08, hair: 0 };
const bee = buildBee(COARSE_MODEL);
const hornet = buildHornet(COARSE_MODEL);

const hillHeight = (x: number, z: number) =>
  0.3 * Math.sin(x * 0.55) * Math.cos(z * 0.47) + 0.11 * Math.sin(x * 1.7 + z * 1.3);
/** Writes the point of the hilly ground below a position and its normal: x, y, z, nx, ny, nz. */
function sampleGround(x: number, _y: number, z: number, out: number[]) {
  const spacing = 0.02;
  out[0] = x;
  out[1] = hillHeight(x, z);
  out[2] = z;
  const slopeX = hillHeight(x - spacing, z) - hillHeight(x + spacing, z);
  const slopeZ = hillHeight(x, z - spacing) - hillHeight(x, z + spacing);
  const scale = 1 / Math.hypot(slopeX, 2 * spacing, slopeZ);
  out[3] = slopeX * scale;
  out[4] = 2 * spacing * scale;
  out[5] = slopeZ * scale;
}

/** Walks in a circle over the hills. Returns how far a standing foot slipped at most. */
function measureSlip(model: typeof bee, plan: typeof BEE_PLAN, speed: number) {
  const CIRCLE_RADIUS = 2.6;
  const animator = new Animator(model.sk, plan, 1);
  const input = new AnimInput();
  const pose = newPose();
  const ground = [0, 0, 0, 0, 1, 0];
  const standingHeight = plan.stand * plan.scale;
  input.mode = Mode.walk;
  for (let frame = 0; frame < 600; frame++) {
    const time = frame / FPS;
    const angle = (time * speed) / CIRCLE_RADIUS;
    const footX = Math.cos(angle) * CIRCLE_RADIUS;
    const footZ = Math.sin(angle) * CIRCLE_RADIUS;
    sampleGround(footX, 0, footZ, ground);
    const [, groundY, , normalX, normalY, normalZ] = ground as [number, number, number, number, number, number];

    // forward: along the circle, tilted onto the ground
    let forwardX = -Math.sin(angle);
    let forwardZ = Math.cos(angle);
    const intoGround = forwardX * normalX + forwardZ * normalZ;
    forwardX -= normalX * intoGround;
    const forwardY = -normalY * intoGround;
    forwardZ -= normalZ * intoGround;
    const length = Math.hypot(forwardX, forwardY, forwardZ);

    const x = footX + normalX * standingHeight;
    const y = groundY + normalY * standingHeight;
    const z = footZ + normalZ * standingHeight;
    if (frame) {
      input.vx = (x - input.x) * FPS;
      input.vy = (y - input.y) * FPS;
      input.vz = (z - input.z) * FPS;
    }
    Object.assign(input, { x, y, z, ux: normalX, uy: normalY, uz: normalZ });
    Object.assign(input, { fx: forwardX / length, fy: forwardY / length, fz: forwardZ / length });
    animator.update(input, 1 / FPS, time, 0, 0, 0, pose, 0, sampleGround);
  }
  return animator.slip;
}

for (const [name, model, plan] of [
  ['honey bee', bee, BEE_PLAN],
  ['hornet', hornet, HORNET_PLAN],
] as const) {
  test(`${name}: a standing foot does not slip while walking on uneven ground (< 0.02 units)`, () => {
    for (const speed of [1, 2.5, 4]) {
      const slip = measureSlip(model, plan, speed);
      assert.ok(slip < 0.02, `speed ${speed}, slip ${slip.toFixed(4)}`);
    }
  });
}

/** Rotates a vector by the quaternion that starts at `offset`. */
function rotate(quaternions: Float32Array, offset: number, vector: ArrayLike<number>) {
  const x = quaternions[offset]!;
  const y = quaternions[offset + 1]!;
  const z = quaternions[offset + 2]!;
  const w = quaternions[offset + 3]!;
  const a = vector[0]!;
  const b = vector[1]!;
  const c = vector[2]!;
  const tx = 2 * (y * c - z * b);
  const ty = 2 * (z * a - x * c);
  const tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
}

test('leg solver: the tip of the foot sits on every target within reach', () => {
  const SEGMENTS = 5;
  const rotations = new Float32Array(SEGMENTS * 4);
  let randomState = 1;
  const random = () => {
    randomState = (randomState * 16807) % 2147483647;
    return randomState / 2147483647;
  };
  for (const model of [bee, hornet])
    legRest(model.sk).forEach((rest, leg) => {
      const side = leg < 3 ? 1 : -1;
      const [hipX, hipY, hipZ] = rest.hip;
      for (let attempt = 0; attempt < 400; attempt++) {
        const targetX = hipX + (random() * 1.2 - 0.6);
        const targetY = -0.95 + random() * 0.2 - 0.1;
        const targetZ = side * (0.55 + random() * 0.6);
        const stretch = Math.hypot(targetX - hipX, targetY - hipY, targetZ - hipZ) / rest.reach;
        if (stretch > 0.93 || stretch < 0.55) continue;
        solveLeg(rest, [targetX, targetY, targetZ], [0, 1, 0], 1, rotations, 0);
        let tip: number[] = [...rest.hip];
        for (let segment = 0; segment < SEGMENTS; segment++) {
          const direction = rotate(rotations, segment * 4, rest.dir[segment]!);
          tip = tip.map((value, axis) => value + direction[axis]! * rest.len[segment]!);
        }
        const error = Math.hypot(tip[0]! - targetX, tip[1]! - targetY, tip[2]! - targetZ);
        assert.ok(error < 0.02, `leg ${leg} error ${error.toFixed(3)} stretch ${stretch.toFixed(2)}`);
      }
    });
});

test('no movement and no action produces NaN', () => {
  for (const mode of Object.values(Mode))
    for (const act of Object.values(Act)) {
      const animator = new Animator(bee.sk, BEE_PLAN, 3);
      const input = new AnimInput();
      const pose = newPose();
      input.mode = mode;
      input.act = act;
      input.pollen = 0.5;
      for (let frame = 0; frame < 40; frame++) {
        input.actT = frame / FPS;
        input.x += 0.02;
        input.vx = 1.2;
        animator.update(input, 1 / FPS, frame / FPS, 0, 0, 0, pose, 0, sampleGround);
      }
      assert.ok(pose.every(Number.isFinite), `mode ${mode} act ${act}`);
    }
});
