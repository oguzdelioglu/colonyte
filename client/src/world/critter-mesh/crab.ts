// Crab spider (Misumena), body 1 cm. It takes the colour of its flower, so it is painted almost white here.
import { lerp, smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { completeRig, legPairs, SIDES } from './helpers.ts';
import { limbs, merge } from './parts.ts';
import { skinMesh } from './skin-mesh.ts';
import { SpiderBone } from './spider.ts';
import type { Blob, Leg, Model, Paint, Point } from './types.ts';

const BONE_COUNT = 28;

/** The two pairs in front are long. */
export const CRAB_LEGS: Leg[] = legPairs(
  [
    [0.24, 0.62, 1.02],
    [0.16, 1.02, 0.98],
    [0.02, 1.95, 0.56],
    [-0.08, 2.5, 0.6],
  ],
  0,
  0.17,
  [0.62, 0.56, 0.5],
);

/** Eyes on the right side. */
const EYES: Point[] = [
  [0.375, 0.075, 0.05],
  [0.36, 0.1, 0.13],
  [0.3, 0.13, 0.17],
];
const EYE_RADIUS = 0.034;

function bodyBlobs(): Blob[] {
  const { chest, abdomen, rightFang, leftFang } = SpiderBone;
  const blobs: Blob[] = [
    { bone: chest, a: [0.14, 0, 0], ra: 0, e: [0.27, 0.17, 0.25], k: 0.1 },
    { bone: abdomen, a: [-0.36, 0.08, 0], ra: 0, e: [0.36, 0.27, 0.34], k: 0.06 },
    { bone: abdomen, a: [-0.5, 0.07, 0.17], ra: 0.25, k: 0.2 },
    { bone: abdomen, a: [-0.5, 0.07, -0.17], ra: 0.25, k: 0.2 },
  ];
  for (const side of SIDES)
    blobs.push({
      bone: side > 0 ? rightFang : leftFang,
      a: [0.38, -0.03, side * 0.055],
      b: [0.42, -0.16, side * 0.04],
      ra: 0.055,
      rb: 0.022,
      k: 0.03,
    });
  return blobs;
}

function paintBody(p: Point, n: Point, bone: number): Paint {
  const noise = 0.9 + 0.12 * valueNoise(p[0] * 11 + 30, p[2] * 11 + 30, 3);
  const z = Math.abs(p[2]);
  if (bone === SpiderBone.abdomen) {
    // a red stripe on each side
    const stripe =
      smoothStep(0.055, 0.02, Math.abs(z - 0.3 - 0.05 * p[0])) *
      smoothStep(-0.75, -0.55, p[0]) *
      smoothStep(-0.12, -0.24, p[0]) *
      smoothStep(0, 0.3, n[1]);
    return [lerp(0.64, 0.5, stripe) * noise, lerp(0.64, 0.07, stripe) * noise, lerp(0.62, 0.08, stripe) * noise, 0.42];
  }
  const isEye = EYES.some((eye) => Math.hypot(p[0] - eye[0], p[1] - eye[1], z - eye[2]) < EYE_RADIUS);
  if (isEye) return [0.01, 0.008, 0.008, 0.1];
  const mask = smoothStep(0.12, 0.2, z) * smoothStep(0, 0.4, n[1]);
  return [lerp(0.6, 0.4, mask) * noise, lerp(0.6, 0.3, mask) * noise, lerp(0.57, 0.18, mask) * noise, 0.45];
}

/** The long legs have a brown ring near the end of the thigh and the shin. */
function paintLeg(t: number, segment: number, leg: number): Paint {
  const isLongLeg = leg % 4 < 2;
  const ring = isLongLeg && segment < 2 ? smoothStep(0.72, 0.86, t) * smoothStep(1, 0.92, t) * 0.5 : 0;
  return [lerp(0.6, 0.4, ring), lerp(0.6, 0.18, ring), lerp(0.57, 0.1, ring), 0.42];
}

/** detail: 1 is the full resolution, less is coarser. */
export function crab(detail: number): Model {
  const body = skinMesh(bodyBlobs(), 0.042 / detail, paintBody);
  const legs = limbs(CRAB_LEGS, SpiderBone.firstLeg, [0.055, 0.042, 0.026], paintLeg, 5);
  const chestAndAbdomen: Point[] = [
    [0, 0, 0],
    [-0.08, 0.02, 0],
  ];
  return { skin: merge([body, ...legs]), rig: completeRig(chestAndAbdomen, [-1, 0], BONE_COUNT) };
}
