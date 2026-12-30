// Tree frog, 5 cm, sitting.
import { clamp, lerp, smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { mirrored, mix3, SIDES } from './helpers.ts';
import { merge } from './parts.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Model, Paint, Point, RGB } from './types.ts';

/** Paired bones have the right side first; the left one follows directly. */
export const FrogBone = {
  body: 0,
  head: 1,
  jaw: 2,
  upperArm: 3,
  hand: 5,
  thigh: 7,
  shin: 9,
  tongue: 11,
  tongueTip: 12,
} as const;

const EYE: Point = [1.02, 2.02, 0.62];

const BELLY_COLOR: RGB = [0.72, 0.7, 0.55];
const STRIPE_COLOR: RGB = [0.05, 0.03, 0.02];
const STRIPE_EDGE_COLOR: RGB = [0.75, 0.68, 0.35];
const IRIS_COLOR: RGB = [0.72, 0.42, 0.06];
const PUPIL_COLOR: RGB = [0.004, 0.004, 0.004];

/** Three toes with round pads on a hand and on a foot. */
function toeBlobs(side: number, handBone: number, footBone: number): Blob[] {
  const blobs: Blob[] = [];
  for (const [angle, length] of [
    [-0.5, 0.46],
    [0, 0.52],
    [0.5, 0.46],
  ] as const) {
    const handX = 0.98 + Math.cos(angle) * length;
    const handZ = side * (0.98 + Math.sin(angle) * length);
    blobs.push(
      { bone: handBone, a: [0.98, -0.1, side * 0.98], b: [handX, -0.12, handZ], ra: 0.07, rb: 0.05, k: 0.06 },
      { bone: handBone, a: [handX, -0.12, handZ], ra: 0.115, k: 0.04 },
    );
    const footX = 0.12 + Math.cos(angle * 1.1 + 0.15) * length * 1.3;
    const footZ = side * (1.62 + Math.sin(angle * 1.1 + 0.15) * length * 1.3);
    blobs.push(
      { bone: footBone, a: [0.12, -0.1, side * 1.62], b: [footX, -0.13, footZ], ra: 0.075, rb: 0.05, k: 0.06 },
      { bone: footBone, a: [footX, -0.13, footZ], ra: 0.12, k: 0.04 },
    );
  }
  return blobs;
}

function bodyBlobs(): Blob[] {
  const { body, head, jaw } = FrogBone;
  const blobs: Blob[] = [
    { bone: body, a: [-0.7, 0.5, 0], b: [0.35, 1.25, 0], ra: 0.95, rb: 0.95, k: 0.5 },
    { bone: body, a: [-1.3, 0.25, 0], ra: 0.7, k: 0.5 },
    { bone: head, a: [1.1, 1.62, 0], ra: 0, e: [0.95, 0.5, 0.92], k: 0.35 },
    { bone: jaw, a: [1.05, 1.28, 0], ra: 0, e: [0.88, 0.36, 0.84], k: 0.22 },
  ];
  SIDES.forEach((side, i) => {
    const upperArm = FrogBone.upperArm + i;
    const hand = FrogBone.hand + i;
    const thigh = FrogBone.thigh + i;
    const shin = FrogBone.shin + i;
    blobs.push(
      { bone: head, a: [EYE[0], EYE[1], side * EYE[2]], ra: 0.36, k: 0.16 },
      { bone: upperArm, a: [0.62, 0.9, side * 0.72], b: [0.5, 0.42, side * 1.15], ra: 0.27, rb: 0.2, k: 0.2 },
      { bone: hand, a: [0.5, 0.42, side * 1.15], b: [0.98, -0.08, side * 0.98], ra: 0.19, rb: 0.13, k: 0.12 },
      { bone: thigh, a: [-1.15, 0.45, side * 0.62], b: [0.05, 0.42, side * 1.45], ra: 0.46, rb: 0.3, k: 0.28 },
      { bone: shin, a: [0.02, 0.4, side * 1.45], b: [-1.15, 0.02, side * 1.3], ra: 0.3, rb: 0.17, k: 0.16 },
      { bone: shin, a: [-1.1, -0.02, side * 1.3], b: [0.12, -0.1, side * 1.62], ra: 0.15, rb: 0.12, k: 0.12 },
      ...toeBlobs(side, hand, shin),
    );
  });
  return blobs;
}

/** Green back, pale belly, and a dark stripe with a light edge from the eye to the hip. */
function skinColor([x, y, z]: Point, n: Point, bone: number): RGB {
  const patches = valueNoise(x * 2.3 + 30, z * 2.3 + y * 1.7 + 30, 5);
  const grain = 0.82 + 0.36 * valueNoise(x * 7 + 30, z * 7 + y * 5 + 30, 6);
  const back: RGB = [lerp(0.12, 0.2, patches) * grain, lerp(0.23, 0.34, patches) * grain, lerp(0.03, 0.055, patches)];
  const belly = smoothStep(0.05, -0.45, n[1] - 0.25 * smoothStep(0.9, 0.2, y));
  const side = smoothStep(0.35, 0.6, Math.abs(z));
  const stripeY = lerp(1.62, 0.95, clamp((0.6 - x) / 1.7));
  const hasStripe = bone === FrogBone.body || bone === FrogBone.head || bone === FrogBone.jaw;
  const stripe =
    smoothStep(0.17, 0.08, Math.abs(y - stripeY)) *
    smoothStep(-1.5, -0.9, x) *
    smoothStep(1.95, 1.4, x) *
    side *
    (hasStripe ? 1 : 0);
  const hasEdge = bone === FrogBone.body || bone === FrogBone.head;
  const edge =
    smoothStep(0.09, 0.04, Math.abs(y - stripeY - 0.17)) *
    smoothStep(-1.4, -0.8, x) *
    smoothStep(1.8, 1.3, x) *
    side *
    (hasEdge ? 1 : 0);
  let color = mix3(back, BELLY_COLOR, belly);
  color = mix3(color, STRIPE_COLOR, stripe * 0.9);
  return mix3(color, STRIPE_EDGE_COLOR, edge * 0.6);
}

function paintBody(p: Point, n: Point, bone: number): Paint {
  const [x, y, z] = p;
  const color = skinColor(p, n, bone);
  const eyeDistance = Math.hypot(x - EYE[0], y - EYE[1], Math.abs(z) - EYE[2]);
  const isEye = eyeDistance < 0.42 && n[1] > -0.3 && Math.abs(z) > EYE[2];
  if (!isEye) return [...color, 0.34];
  // the pupil is a horizontal slit
  const pupil = smoothStep(0.2, 0.15, Math.hypot(x - 1.02, (y - 2.04) * 2.1));
  const iris = smoothStep(0.34, 0.27, Math.hypot(x - 1.02, y - 2.03));
  return [...mix3(mix3(color, IRIS_COLOR, iris), PUPIL_COLOR, pupil * iris), iris > 0.5 ? 0.06 : 0.34];
}

const paintTongue = (p: Point): Paint => [0.78, 0.2 + 0.05 * valueNoise(p[0] * 9, p[2] * 9 + 9), 0.21, 0.16];

/** detail: 1 is the full resolution, less is coarser. */
export function frog(detail: number): Model {
  const body = skinMesh(bodyBlobs(), 0.105 / detail, paintBody);
  const tongueBlobs: Blob[] = [
    { bone: FrogBone.tongue, a: [1.7, 1.42, 0], b: [2.4, 1.42, 0], ra: 0.11, rb: 0.1, k: 0.05 },
    { bone: FrogBone.tongueTip, a: [2.5, 1.42, 0], ra: 0, e: [0.22, 0.15, 0.19], k: 0.05 },
  ];
  const tongue = skinMesh(tongueBlobs, 0.055 / detail, paintTongue);
  return {
    skin: merge([body, tongue]),
    rig: {
      pivot: [
        [0, 0, 0],
        [0.55, 1.5, 0],
        [0.45, 1.42, 0],
        ...mirrored([0.62, 0.9, 0.72]),
        ...mirrored([0.5, 0.42, 1.15]),
        ...mirrored([-1.15, 0.45, 0.62]),
        ...mirrored([0.02, 0.4, 1.45]),
        [1.7, 1.42, 0],
        [2.4, 1.42, 0],
      ],
      parent: [-1, 0, 1, 0, 0, 3, 4, 0, 0, 7, 8, 1, 1],
    },
  };
}
