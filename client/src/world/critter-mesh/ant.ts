// Wood ant (Formica), 8 mm.
import { valueNoise } from '../../../../shared/rng.ts';
import { completeRig, legPairs, mirrored, SIDES, shaded } from './helpers.ts';
import { limbs, merge, wire } from './parts.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Leg, Model, Paint, Point, Skin } from './types.ts';

/** Six legs with three bones each follow `firstLeg`. */
export const AntBone = {
  chest: 0,
  abdomen: 1,
  head: 2,
  firstLeg: 3,
  rightJaw: 21,
  leftJaw: 22,
  /** drop of honey between the jaws */
  drop: 23,
} as const;

const BONE_COUNT = 24;

export const ANT_LEGS: Leg[] = legPairs(
  [
    [0.14, 0.75, 0.78],
    [0, 1.6, 0.84],
    [-0.1, 2.4, 0.98],
  ],
  -0.02,
  0.06,
  [0.42, 0.42, 0.36],
);

function bodyBlobs(): Blob[] {
  const { chest, abdomen, head, rightJaw, leftJaw } = AntBone;
  const blobs: Blob[] = [
    { bone: chest, a: [0.14, 0.03, 0], ra: 0, e: [0.13, 0.1, 0.09], k: 0.05 },
    { bone: chest, a: [-0.06, 0.01, 0], ra: 0, e: [0.14, 0.08, 0.07], k: 0.06 },
    { bone: chest, a: [-0.21, 0.02, 0], ra: 0.045, k: 0.04 },
    { bone: abdomen, a: [-0.45, 0.03, 0], ra: 0, e: [0.22, 0.17, 0.17], k: 0.03 },
    { bone: head, a: [0.38, 0.05, 0], ra: 0, e: [0.14, 0.11, 0.13], k: 0.04 },
  ];
  for (const side of SIDES)
    blobs.push({
      bone: side > 0 ? rightJaw : leftJaw,
      a: [0.48, 0.02, side * 0.06],
      b: [0.6, 0, side * 0.025],
      ra: 0.025,
      rb: 0.012,
      k: 0.02,
    });
  return blobs;
}

function paintBody(p: Point, _n: Point, bone: number): Paint {
  const noise = 0.85 + 0.3 * valueNoise(p[0] * 22 + 30, p[2] * 22 + 30);
  if (bone === AntBone.abdomen) return shaded([0.035, 0.025, 0.022], noise, 0.3);
  if (bone !== AntBone.head) return shaded([0.3, 0.075, 0.025], noise, 0.32);
  const isEye = Math.hypot(p[0] - 0.4, p[1] - 0.09, Math.abs(p[2]) - 0.11) < 0.03;
  return isEye ? [0.01, 0.01, 0.01, 0.1] : shaded([0.16, 0.045, 0.02], noise, 0.32);
}

function feeler(side: number): Skin {
  const points: Point[] = [
    [0.48, 0.1, side * 0.05],
    [0.6, 0.24, side * 0.14],
    [0.86, 0.16, side * 0.2],
  ];
  return wire(points, 0.012, 0.009, AntBone.head, [0.14, 0.04, 0.02, 0.4]);
}

/** detail: 1 is the full resolution, less is coarser. */
export function ant(detail: number): Model {
  const body = skinMesh(bodyBlobs(), 0.03 / detail, paintBody);
  const legs = limbs(ANT_LEGS, AntBone.firstLeg, [0.024, 0.018, 0.012], () => [0.13, 0.04, 0.02, 0.4], 3, 0.1);
  const dropBlob: Blob = { bone: AntBone.drop, a: [0.72, 0.04, 0], ra: 0.12, k: 0.02 };
  const drop = skinMesh([dropBlob], 0.045 / detail, () => [0.95, 0.5, 0.06, 0.05]);
  const bodyPivots: Point[] = [
    [0, 0, 0],
    [-0.23, 0.02, 0],
    [0.26, 0.04, 0],
  ];
  const rig = completeRig(bodyPivots, [-1, 0, 0], BONE_COUNT);
  const [rightJaw, leftJaw] = mirrored([0.48, 0.02, 0.06]);
  rig.pivot[AntBone.rightJaw] = rightJaw;
  rig.pivot[AntBone.leftJaw] = leftJaw;
  rig.pivot[AntBone.drop] = [0.72, 0.04, 0];
  return { skin: merge([body, ...legs, ...SIDES.map(feeler), drop]), rig };
}
