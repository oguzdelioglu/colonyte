// Garden spider (Araneus), body 1.5 cm.
import { lerp, smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { completeRig, legPairs, mirrored, mix3, SIDES } from './helpers.ts';
import { limbs, merge } from './parts.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Leg, Model, Paint, Point, RGB } from './types.ts';

/** Bones of both spiders. Eight legs with three bones each follow `firstLeg`. */
export const SpiderBone = { chest: 0, abdomen: 1, firstLeg: 2, rightFang: 26, leftFang: 27 } as const;

const BONE_COUNT = 28;

export const SPIDER_LEGS: Leg[] = legPairs(
  [
    [0.24, 0.5, 1.25],
    [0.12, 1.15, 1.08],
    [-0.02, 1.95, 0.8],
    [-0.14, 2.62, 1.12],
  ],
  0.02,
  0.2,
  [0.62, 0.6, 0.62],
);

/** White spots of the cross: x, distance from the middle, radius. */
const CROSS_SPOTS: Point[] = [
  [-0.42, 0, 0.09],
  [-0.55, 0, 0.075],
  [-0.68, 0, 0.065],
  [-0.8, 0, 0.05],
  [-0.55, 0.13, 0.07],
  [-0.55, 0.24, 0.05],
  [-0.3, 0.12, 0.045],
];

const DARK: RGB = [0.11, 0.045, 0.018];
const CREAM: RGB = [0.86, 0.8, 0.66];

function bodyBlobs(): Blob[] {
  const { chest, abdomen, rightFang, leftFang } = SpiderBone;
  const blobs: Blob[] = [
    { bone: chest, a: [0.1, 0, 0], ra: 0, e: [0.36, 0.2, 0.27], k: 0.1 },
    { bone: chest, a: [0.32, 0.05, 0], ra: 0, e: [0.2, 0.15, 0.17], k: 0.12 },
    { bone: abdomen, a: [-0.66, 0.12, 0], ra: 0, e: [0.58, 0.46, 0.5], k: 0.06 },
    { bone: abdomen, a: [-0.45, 0.3, 0.2], ra: 0.14, k: 0.18 },
    { bone: abdomen, a: [-0.45, 0.3, -0.2], ra: 0.14, k: 0.18 },
    { bone: abdomen, a: [-1.2, -0.02, 0], ra: 0.08, k: 0.12 },
  ];
  for (const side of SIDES)
    blobs.push({
      bone: side > 0 ? rightFang : leftFang,
      a: [0.46, -0.04, side * 0.07],
      b: [0.5, -0.24, side * 0.05],
      ra: 0.075,
      rb: 0.03,
      k: 0.04,
    });
  return blobs;
}

/** Dark leaf pattern with a white cross on its back. */
function paintAbdomen(p: Point, n: Point): Paint {
  const x = p[0];
  const z = Math.abs(p[2]);
  const along = (x + 1.2) / 1.05;
  const noise = valueNoise(x * 9 + 40, p[2] * 9 + 40, 3);
  const leaf = smoothStep(0.36, 0.24, z + 0.05 * Math.sin(along * 17)) * smoothStep(-0.1, 0.25, n[1]);
  const spots = CROSS_SPOTS.map(([spotX, spotZ, radius]) =>
    smoothStep(radius, radius * 0.45, Math.hypot(x - spotX, z - spotZ)),
  );
  const cross = Math.max(...spots) * smoothStep(0, 0.3, n[1]);
  const base: RGB = [lerp(0.3, 0.42, noise), lerp(0.135, 0.21, noise), lerp(0.045, 0.085, noise)];
  return [...mix3(mix3(base, DARK, leaf * 0.85), CREAM, cross), 0.5];
}

function paintBody(p: Point, n: Point, bone: number): Paint {
  if (bone === SpiderBone.abdomen) return paintAbdomen(p, n);
  if (bone >= SpiderBone.rightFang) return [0.05, 0.022, 0.012, 0.25];
  const isEye = p[0] > 0.44 && p[1] > 0.08;
  if (isEye) return [0.008, 0.007, 0.006, 0.12];
  return [lerp(0.2, 0.3, valueNoise(p[0] * 12 + 9, p[2] * 12 + 9)), 0.13, 0.065, 0.55];
}

/** Dark rings at the end of the segments; the foot also gets darker towards its tip. */
function paintLeg(t: number, segment: number): Paint {
  const isFoot = segment === 2;
  const ring = smoothStep(0.62, 0.8, t) * (isFoot ? 0.3 : 1) + (isFoot ? smoothStep(0.55, 1, t) * 0.7 : 0);
  return [lerp(0.44, 0.1, ring), lerp(0.26, 0.045, ring), lerp(0.105, 0.02, ring), 0.5];
}

/** detail: 1 is the full resolution, less is coarser. */
export function spider(detail: number): Model {
  const body = skinMesh(bodyBlobs(), 0.055 / detail, paintBody);
  const legs = limbs(SPIDER_LEGS, SpiderBone.firstLeg, [0.062, 0.045, 0.03], paintLeg);
  const chestAndAbdomen: Point[] = [
    [0, 0, 0],
    [-0.22, 0.05, 0],
  ];
  const rig = completeRig(chestAndAbdomen, [-1, 0], BONE_COUNT);
  const [rightFang, leftFang] = mirrored([0.45, -0.02, 0.06]);
  rig.pivot[SpiderBone.rightFang] = rightFang;
  rig.pivot[SpiderBone.leftFang] = leftFang;
  return { skin: merge([body, ...legs]), rig };
}
