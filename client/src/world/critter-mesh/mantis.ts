// Praying mantis, 6 cm.
import { lerp, smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { completeRig, legPairs, mirrored, mix3, SIDES } from './helpers.ts';
import { limbs, merge, sheet, wire } from './parts.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Leg, Model, Paint, Point, RGB, Skin } from './types.ts';

/** Four legs follow `firstLeg` and two arms `firstArm`, with three bones each. */
export const MantisBone = {
  chest: 0,
  abdomen: 1,
  firstLeg: 2,
  /** the long front part of the chest that carries head and arms */
  neck: 14,
  head: 15,
  firstArm: 16,
  rightWing: 22,
  leftWing: 23,
} as const;

const BONE_COUNT = 24;

export const MANTIS_LEGS: Leg[] = legPairs(
  [
    [0.15, 0.95, 1.5],
    [-0.3, 2.35, 1.95],
  ],
  -0.05,
  0.16,
  [0.6, 0.62, 0.3],
);

export const MANTIS_ARMS: Leg[] = SIDES.map((side) => ({
  hip: [1.42, -0.1, side * 0.13],
  dir: 0,
  len: [0.72, 0.92, 0.66],
}));

const BACK_COLOR: RGB = [0.24, 0.42, 0.07];
const BELLY_COLOR: RGB = [0.52, 0.62, 0.2];

/** Centre of the right eye. */
const EYE: Point = [1.94, 0.13, 0.26];

function bodyBlobs(): Blob[] {
  const { chest, abdomen, neck, head } = MantisBone;
  const blobs: Blob[] = [
    { bone: chest, a: [-0.3, 0, 0], b: [0.25, 0.02, 0], ra: 0.23, rb: 0.2, k: 0.15 },
    { bone: abdomen, a: [-0.7, -0.03, 0], b: [-1.9, -0.12, 0], ra: 0.28, rb: 0.27, k: 0.2 },
    { bone: abdomen, a: [-1.9, -0.12, 0], b: [-2.7, -0.08, 0], ra: 0.24, rb: 0.1, k: 0.2 },
    { bone: neck, a: [0.3, 0, 0], b: [1.65, 0, 0], ra: 0.13, rb: 0.17, k: 0.12 },
    { bone: neck, a: [1.42, 0, 0], ra: 0, e: [0.28, 0.14, 0.24], k: 0.1 },
    { bone: head, a: [1.95, 0.02, 0], ra: 0, e: [0.13, 0.2, 0.24], k: 0.08 },
    { bone: head, a: [2.02, -0.16, 0], ra: 0.07, k: 0.1 },
  ];
  for (const side of SIDES) blobs.push({ bone: head, a: [EYE[0], EYE[1], side * EYE[2]], ra: 0.125, k: 0.05 });
  return blobs;
}

function paintBody(p: Point, n: Point, bone: number): Paint {
  const isEye = bone === MantisBone.head && Math.hypot(p[0] - EYE[0], p[1] - EYE[1], Math.abs(p[2]) - EYE[2]) < 0.135;
  if (isEye) {
    const pupilDistance = Math.hypot(p[1] - 0.14, p[0] - 2.03);
    return pupilDistance < 0.045 ? [0.01, 0.01, 0.01, 0.08] : [0.5, 0.56, 0.2, 0.1];
  }
  const noise = 0.8 + 0.4 * valueNoise(p[0] * 5 + 30, p[2] * 7 + p[1] * 5 + 30, 4);
  const color = mix3(BACK_COLOR, BELLY_COLOR, smoothStep(0.1, -0.5, n[1]));
  // rings of the abdomen
  const ringPosition = (((p[0] * 3.4) % 1) + 1) % 1;
  const ring = bone === MantisBone.abdomen ? smoothStep(0.05, 0, Math.abs(ringPosition - 0.5) - 0.4) * 0.25 : 0;
  return [color[0] * noise * (1 - ring), color[1] * noise * (1 - ring), color[2] * noise, 0.4];
}

function paintLeg(t: number, segment: number): Paint {
  return segment === 2 ? [0.3, 0.32, 0.1, 0.5] : [0.26 + 0.1 * t, 0.42, 0.09, 0.45];
}

/** Arm with rows of teeth and a dark spot on the forearm. */
function paintArm(t: number, segment: number): Paint {
  const spot = segment === 1 ? smoothStep(0.12, 0.05, Math.abs(t - 0.32)) : 0;
  const teeth = segment > 0 ? 0.12 * Math.max(0, Math.sin(t * 60)) : 0;
  return [lerp(0.2 + teeth, 0.03, spot), lerp(0.36, 0.03, spot), lerp(0.06, 0.04, spot), 0.4];
}

const WING_ROWS = 10;
const WING_COLUMNS = 5;

/** Wing folded over the abdomen. */
function wing(side: number): Skin {
  const rows: Point[][] = [];
  for (let row = 0; row <= WING_ROWS; row++) {
    const t = row / WING_ROWS;
    const width = 0.34 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.8)) + 0.05;
    const points: Point[] = [];
    for (let column = 0; column <= WING_COLUMNS; column++) {
      const across = column / WING_COLUMNS;
      points.push([-0.1 - t * 2.55, 0.26 - 0.1 * t - 0.16 * across * across, side * (0.02 + across * width)]);
    }
    rows.push(points);
  }
  return sheet(
    rows,
    0.02,
    () => [side > 0 ? MantisBone.rightWing : MantisBone.leftWing, 0, 1],
    (u, v, isTop) => {
      const vein = 0.85 + 0.15 * Math.sin(v * 24 + u * 3);
      return isTop ? [0.2 * vein, 0.42 * vein, 0.08, 0.42] : [0.5, 0.3, 0.16, 0.5];
    },
  );
}

function feeler(side: number): Skin {
  const points: Point[] = [
    [2.02, 0.16, side * 0.07],
    [2.4, 0.5, side * 0.16],
    [3, 0.72, side * 0.34],
    [3.5, 0.72, side * 0.5],
  ];
  return wire(points, 0.016, 0.006, MantisBone.head, [0.3, 0.32, 0.1, 0.5]);
}

/** detail: 1 is the full resolution, less is coarser. */
export function mantis(detail: number): Model {
  const body = skinMesh(bodyBlobs(), 0.06 / detail, paintBody);
  const legs = limbs(MANTIS_LEGS, MantisBone.firstLeg, [0.07, 0.045, 0.028], paintLeg, 6, 0.12);
  const arms = limbs(MANTIS_ARMS, MantisBone.firstArm, [0.06, 0.095, 0.042], paintArm, 9, 0.4);
  const chestAndAbdomen: Point[] = [
    [0, 0, 0],
    [-0.4, 0, 0],
  ];
  const rig = completeRig(chestAndAbdomen, [-1, 0], BONE_COUNT);
  const [rightWing, leftWing] = mirrored([-0.1, 0.24, 0.04]);
  rig.pivot[MantisBone.neck] = [0.2, 0, 0];
  rig.pivot[MantisBone.head] = [1.82, 0, 0];
  rig.parent[MantisBone.head] = MantisBone.neck;
  rig.pivot[MantisBone.rightWing] = rightWing;
  rig.pivot[MantisBone.leftWing] = leftWing;
  return { skin: merge([body, ...legs, ...arms, ...SIDES.map(wing), ...SIDES.map(feeler)]), rig };
}
