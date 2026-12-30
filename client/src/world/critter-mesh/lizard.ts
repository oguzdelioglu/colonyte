// Meadow lizard (Lacerta), 15 cm.
import { lerp, smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { mirrored, mix3, SIDES, shaded } from './helpers.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Model, Paint, Point, RGB } from './types.ts';

/** Paired bones have the right side first; the left one follows directly. */
export const LizardBone = {
  chest: 0,
  hip: 1,
  head: 2,
  jaw: 3,
  /** first of four */
  tail: 4,
  upperArm: 8,
  forefoot: 10,
  thigh: 12,
  hindFoot: 14,
} as const;

/** Directions of the toes. */
const TOE_ANGLES = [-0.7, -0.2, 0.3, 0.8];

const SPOT_COLOR: RGB = [0.05, 0.035, 0.02];
const STRIPE_COLOR: RGB = [0.6, 0.56, 0.3];
const BELLY_COLOR: RGB = [0.68, 0.66, 0.36];

function legBlobs(side: number, index: number): Blob[] {
  const upperArm = LizardBone.upperArm + index;
  const forefoot = LizardBone.forefoot + index;
  const thigh = LizardBone.thigh + index;
  const hindFoot = LizardBone.hindFoot + index;
  const blobs: Blob[] = [
    { bone: upperArm, a: [2.05, -0.15, side * 0.45], b: [1.75, -0.12, side * 1.35], ra: 0.3, rb: 0.19, k: 0.2 },
    { bone: forefoot, a: [1.75, -0.12, side * 1.35], b: [2.2, -0.7, side * 1.65], ra: 0.19, rb: 0.13, k: 0.1 },
    { bone: thigh, a: [-1.6, -0.15, side * 0.4], b: [-0.9, -0.02, side * 1.45], ra: 0.4, rb: 0.24, k: 0.25 },
    { bone: hindFoot, a: [-0.9, -0.02, side * 1.45], b: [-1.75, -0.66, side * 1.75], ra: 0.24, rb: 0.14, k: 0.12 },
  ];
  for (const angle of TOE_ANGLES) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    blobs.push(
      {
        bone: forefoot,
        a: [2.2, -0.74, side * 1.65],
        b: [2.2 + cos * 0.55, -0.78, side * (1.65 + sin * 0.55)],
        ra: 0.075,
        rb: 0.04,
        k: 0.05,
      },
      {
        bone: hindFoot,
        a: [-1.75, -0.7, side * 1.75],
        b: [-1.75 + cos * 0.85, -0.78, side * (1.75 + sin * 0.7)],
        ra: 0.08,
        rb: 0.04,
        k: 0.05,
      },
    );
  }
  return blobs;
}

function bodyBlobs(): Blob[] {
  const { chest, hip, head, jaw, tail } = LizardBone;
  return [
    { bone: chest, a: [0.4, 0, 0], b: [2.2, 0.05, 0], ra: 0.78, rb: 0.62, k: 0.5 },
    { bone: hip, a: [-1.8, -0.02, 0], b: [0, 0, 0], ra: 0.6, rb: 0.78, k: 0.5 },
    { bone: chest, a: [2.2, 0.08, 0], b: [3, 0.14, 0], ra: 0.55, rb: 0.52, k: 0.4 },
    { bone: head, a: [3.6, 0.2, 0], ra: 0, e: [0.85, 0.42, 0.6], k: 0.3 },
    { bone: head, a: [4.3, 0.14, 0], ra: 0, e: [0.52, 0.25, 0.34], k: 0.25 },
    { bone: jaw, a: [3.85, -0.08, 0], ra: 0, e: [0.85, 0.18, 0.42], k: 0.1 },
    { bone: tail, a: [-2.1, -0.05, 0], b: [-4.2, -0.18, 0], ra: 0.55, rb: 0.36, k: 0.4 },
    { bone: tail + 1, a: [-4.2, -0.18, 0], b: [-6.4, -0.3, 0], ra: 0.36, rb: 0.24, k: 0.2 },
    { bone: tail + 2, a: [-6.4, -0.3, 0], b: [-8.6, -0.42, 0], ra: 0.24, rb: 0.15, k: 0.15 },
    { bone: tail + 3, a: [-8.6, -0.42, 0], b: [-11, -0.52, 0], ra: 0.15, rb: 0.07, k: 0.1 },
    ...SIDES.flatMap(legBlobs),
  ];
}

/** Brown back with dark spots and light stripes, green sides, yellowish belly. */
function skinColor([x, y, z]: Point, n: Point): RGB {
  const back = smoothStep(-0.1, 0.45, n[1]);
  const belly = smoothStep(-0.35, -0.75, n[1]);
  const patches = valueNoise(x * 3.2 + 40, z * 4 + y * 3 + 40, 5);
  const spot = smoothStep(0.52, 0.66, patches) * smoothStep(4, 2.6, x) * back;
  const stripe =
    smoothStep(0.1, 0.03, Math.abs(Math.abs(z) - 0.42)) * back * smoothStep(3, 2, x) * smoothStep(-7, -4, x);
  let color: RGB = [lerp(0.14, 0.27, back), lerp(0.36, 0.2, back), lerp(0.06, 0.09, back)];
  color = mix3(color, SPOT_COLOR, spot * 0.85);
  color = mix3(color, STRIPE_COLOR, stripe * 0.6);
  return mix3(color, BELLY_COLOR, belly);
}

function paintBody(p: Point, n: Point, bone: number): Paint {
  const [x, y, z] = p;
  const isHead = bone === LizardBone.head || bone === LizardBone.jaw;
  if (isHead && Math.hypot(x - 3.72, y - 0.34, Math.abs(z) - 0.5) < 0.16) {
    const isPupil = Math.hypot(x - 3.73, y - 0.35) < 0.07;
    return isPupil ? [0.005, 0.005, 0.005, 0.05] : [0.5, 0.3, 0.05, 0.08];
  }
  const isInsideOfMouth = bone === LizardBone.jaw && n[1] > 0.6;
  if (isInsideOfMouth) return [0.6, 0.2, 0.18, 0.3];
  const scales = 0.82 + 0.3 * valueNoise(x * 11 + 60, z * 11 + y * 9 + 60, 6);
  return shaded(skinColor(p, n), scales, 0.42);
}

/** detail: 1 is the full resolution, less is coarser. */
export function lizard(detail: number): Model {
  return {
    skin: skinMesh(bodyBlobs(), 0.135 / detail, paintBody),
    rig: {
      pivot: [
        [0.2, 0, 0],
        [0.2, 0, 0],
        [2.95, 0.12, 0],
        [3.1, 0, 0],
        [-2, -0.05, 0],
        [-4.2, -0.18, 0],
        [-6.4, -0.3, 0],
        [-8.6, -0.42, 0],
        ...mirrored([2.05, -0.15, 0.45]),
        ...mirrored([1.75, -0.12, 1.35]),
        ...mirrored([-1.6, -0.15, 0.4]),
        ...mirrored([-0.9, -0.02, 1.45]),
      ],
      parent: [-1, 0, 0, 2, 1, 4, 5, 6, 0, 0, 8, 9, 1, 1, 12, 13],
    },
  };
}
