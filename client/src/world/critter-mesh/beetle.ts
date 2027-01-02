// Hive beetle (Aethina), 6 mm: flat and oval, with a hard shell.
import { smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { completeRig, legPairs, mix3, SIDES } from './helpers.ts';
import { limbs, merge, wire } from './parts.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Leg, Model, Paint, Point, RGB, Skin } from './types.ts';

/** Six legs with three bones each follow `firstLeg`. */
export const BeetleBone = { body: 0, head: 1, firstLeg: 2 } as const;

const BONE_COUNT = 20;

export const BEETLE_LEGS: Leg[] = legPairs(
  [
    [0.17, 0.72, 0.58],
    [0.01, 1.55, 0.6],
    [-0.14, 2.35, 0.68],
  ],
  -0.05,
  0.11,
  [0.36, 0.34, 0.3],
);

/** The neck shield ends and the wing cases begin here, and there the last rings of the abdomen show. */
const SHIELD_EDGE = 0.1;
const CASE_END = -0.3;

const BODY: Blob[] = [
  { bone: BeetleBone.body, a: [-0.1, 0.02, 0], ra: 0, e: [0.27, 0.14, 0.2], k: 0.03 },
  { bone: BeetleBone.body, a: [0.17, 0.01, 0], ra: 0, e: [0.14, 0.115, 0.185], k: 0.02 },
  { bone: BeetleBone.body, a: [-0.34, 0, 0], ra: 0, e: [0.09, 0.07, 0.12], k: 0.03 },
  { bone: BeetleBone.head, a: [0.33, -0.01, 0], ra: 0, e: [0.08, 0.06, 0.1], k: 0.02 },
  // the clubs at the ends of its antennae
  ...SIDES.map((side): Blob => ({ bone: BeetleBone.head, a: [0.53, 0.06, side * 0.15], ra: 0.028, k: 0.01 })),
];

const SHELL: RGB = [0.085, 0.032, 0.014];
const EDGE: RGB = [0.24, 0.09, 0.03];
const SEAM: RGB = [0.018, 0.009, 0.006];

function paintBody([x, y, z]: Point, normal: Point): Paint {
  const isEye = Math.hypot(x - 0.36, y - 0.02, Math.abs(z) - 0.085) < 0.024;
  if (isEye) return [0.008, 0.008, 0.008, 0.1];
  const pits = 0.72 + 0.5 * valueNoise(x * 46 + 30, z * 46 + 30, 5);
  const isOnTop = smoothStep(0.1, 0.5, normal[1]);
  const isCase = x < SHIELD_EDGE && x > CASE_END;
  // the line between the two wing cases, and the one behind the shield
  const middle = isCase ? smoothStep(0.018, 0.006, Math.abs(z)) : 0;
  const seam = isOnTop * Math.max(middle, smoothStep(0.02, 0.008, Math.abs(x - SHIELD_EDGE)));
  const rim = smoothStep(0.55, 0.15, Math.abs(normal[1])) * 0.7;
  const color = mix3(mix3(SHELL, EDGE, rim), SEAM, seam);
  return [color[0] * pits, color[1] * pits, color[2] * pits, 0.24 + 0.3 * seam];
}

function feeler(side: number): Skin {
  const points: Point[] = [
    [0.38, 0.02, side * 0.05],
    [0.46, 0.07, side * 0.11],
    [0.53, 0.06, side * 0.15],
  ];
  return wire(points, 0.011, 0.009, BeetleBone.head, [0.2, 0.08, 0.03, 0.4]);
}

/** detail: 1 is the full resolution, less is coarser. */
export function beetle(detail: number): Model {
  const body = skinMesh(BODY, 0.024 / detail, paintBody);
  const legs = limbs(BEETLE_LEGS, BeetleBone.firstLeg, [0.03, 0.024, 0.013], () => [0.17, 0.065, 0.025, 0.4], 3, 0.25);
  const pivots: Point[] = [
    [0, 0, 0],
    [0.26, 0, 0],
  ];
  return { skin: merge([body, ...legs, ...SIDES.map(feeler)]), rig: completeRig(pivots, [-1, 0], BONE_COUNT) };
}
