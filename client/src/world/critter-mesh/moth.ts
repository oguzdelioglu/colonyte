// Wax moth (Galleria), 1.5 cm.
import { lerp, smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { mirrored, SIDES } from './helpers.ts';
import { merge, sheet, wire } from './parts.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Model, Paint, Point, Skin } from './types.ts';

/** The wings close like a roof; the right one comes first. */
export const MothBone = { body: 0, rightWing: 1, leftWing: 2 } as const;

const BODY: Blob[] = [
  { bone: 0, a: [-0.7, 0, 0], b: [0.25, 0.04, 0], ra: 0.12, rb: 0.17, k: 0.1 },
  { bone: 0, a: [0.46, 0.04, 0], ra: 0.12, k: 0.08 },
  { bone: 0, a: [0.6, 0.02, 0], b: [0.76, 0.06, 0], ra: 0.05, rb: 0.03, k: 0.05 },
];

function paintBody(p: Point): Paint {
  const isEye = Math.hypot(p[0] - 0.5, p[1] - 0.06, Math.abs(p[2]) - 0.1) < 0.05;
  if (isEye) return [0.02, 0.015, 0.01, 0.1];
  const noise = 0.8 + 0.4 * valueNoise(p[0] * 12 + 30, p[2] * 12 + 30);
  return [0.24 * noise, 0.17 * noise, 0.1 * noise, 0.8];
}

const WING_ROWS = 12;
const WING_COLUMNS = 6;

function wingRows(side: number): Point[][] {
  const rows: Point[][] = [];
  for (let row = 0; row <= WING_ROWS; row++) {
    const t = row / WING_ROWS;
    const width = lerp(0.14, 0.5, smoothStep(0, 0.75, t)) * (t > 0.9 ? 1 - (t - 0.9) * 2 : 1);
    const points: Point[] = [];
    for (let column = 0; column <= WING_COLUMNS; column++) {
      const across = column / WING_COLUMNS;
      points.push([
        0.38 - t * 1.5 - 0.08 * across * t,
        0.22 - 0.02 * t - 0.36 * across * smoothStep(0, 0.3, t + 0.15),
        side * (0.01 + across * width),
      ]);
    }
    rows.push(points);
  }
  return rows;
}

/** u: along the wing, v: from the back of the moth to the outer edge. */
function paintWing(u: number, v: number): Paint {
  const patches = valueNoise(u * 14 + 20, v * 9 + 20, 7);
  const dark = smoothStep(0.55, 0.75, patches) * 0.6 + smoothStep(0.8, 0.95, u) * 0.5;
  const inner = smoothStep(0.35, 0.1, v) * smoothStep(0.3, 0.6, u);
  return [
    lerp(lerp(0.2, 0.27, inner), 0.06, dark),
    lerp(lerp(0.155, 0.19, inner), 0.045, dark),
    lerp(0.11, 0.032, dark),
    0.85,
  ];
}

function feeler(side: number): Skin {
  const points: Point[] = [
    [0.52, 0.1, side * 0.05],
    [0.72, 0.24, side * 0.2],
    [0.98, 0.26, side * 0.42],
  ];
  return wire(points, 0.012, 0.005, MothBone.body, [0.32, 0.25, 0.17, 0.7]);
}

function leg(side: number, x: number): Skin {
  const points: Point[] = [
    [x, -0.05, side * 0.1],
    [x + 0.05, -0.12, side * 0.34],
    [x - 0.06, -0.3, side * 0.46],
  ];
  return wire(points, 0.026, 0.012, MothBone.body, [0.36, 0.28, 0.19, 0.7]);
}

/** detail: 1 is the full resolution, less is coarser. */
export function moth(detail: number): Model {
  const parts = [skinMesh(BODY, 0.05 / detail, paintBody)];
  for (const side of SIDES) {
    const wingBone = side > 0 ? MothBone.rightWing : MothBone.leftWing;
    parts.push(
      sheet(wingRows(side), 0.012, () => [wingBone, 0, 1], paintWing),
      feeler(side),
      ...[0.3, 0.12, -0.08].map((x) => leg(side, x)),
    );
  }
  return {
    skin: merge(parts),
    rig: { pivot: [[0, 0, 0], ...mirrored([0.34, 0.2, 0.02])], parent: [-1, 0, 0] },
  };
}
