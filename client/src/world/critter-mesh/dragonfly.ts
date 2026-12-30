// Dragonfly (Anax), 7 cm.
import { smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { mirrored, mix3, SIDES, shaded } from './helpers.ts';
import { merge, sheet, wire } from './parts.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Model, Paint, Point, Skin } from './types.ts';

/** Paired bones have the right side first; the left one follows directly. */
export const DragonflyBone = {
  chest: 0,
  abdomen: 1,
  abdomenEnd: 2,
  head: 3,
  foreWing: 4,
  hindWing: 6,
  /** all legs together */
  legs: 8,
} as const;

function bodyBlobs(): Blob[] {
  const { chest, abdomen, abdomenEnd, head } = DragonflyBone;
  const blobs: Blob[] = [
    { bone: chest, a: [0, 0, 0], ra: 0, e: [0.78, 0.58, 0.48], k: 0.2 },
    { bone: chest, a: [0.4, 0.12, 0], ra: 0.42, k: 0.25 },
    { bone: abdomen, a: [-0.7, 0.08, 0], ra: 0.32, k: 0.25 },
    { bone: abdomen, a: [-0.9, 0.08, 0], b: [-2.7, 0.12, 0], ra: 0.24, rb: 0.16, k: 0.1 },
    { bone: abdomenEnd, a: [-2.75, 0.12, 0], b: [-4.7, 0.05, 0], ra: 0.17, rb: 0.15, k: 0.06 },
    { bone: abdomenEnd, a: [-4.8, 0.05, 0.08], b: [-5.2, 0.05, 0.14], ra: 0.05, rb: 0.03, k: 0.05 },
    { bone: abdomenEnd, a: [-4.8, 0.05, -0.08], b: [-5.2, 0.05, -0.14], ra: 0.05, rb: 0.03, k: 0.05 },
    { bone: head, a: [1.02, 0.02, 0], ra: 0, e: [0.24, 0.3, 0.34], k: 0.08 },
  ];
  for (const side of SIDES)
    blobs.push({ bone: head, a: [1, 0.12, side * 0.27], ra: 0, e: [0.32, 0.33, 0.27], k: 0.05 });
  return blobs;
}

function paintBody(p: Point, n: Point, bone: number): Paint {
  const noise = 0.85 + 0.3 * valueNoise(p[0] * 5 + 40, p[2] * 6 + p[1] * 5 + 40, 4);
  const z = Math.abs(p[2]);
  if (bone === DragonflyBone.head) {
    const isEye = z > 0.1 && p[1] > -0.12;
    return isEye ? [0.03 + 0.05 * smoothStep(0.1, 0.4, p[1]), 0.2, 0.3, 0.06] : [0.42, 0.46, 0.1, 0.3];
  }
  if (bone === DragonflyBone.chest) {
    // two slanting dark stripes on the green chest
    const slant = p[0] * 0.8 + p[1] * 0.4;
    const stripes = smoothStep(0.09, 0.03, Math.abs(slant - 0.15)) + smoothStep(0.09, 0.03, Math.abs(slant + 0.4));
    return shaded(mix3([0.2, 0.42, 0.1], [0.03, 0.05, 0.04], stripes), noise, 0.32);
  }
  // blue abdomen with dark joints and a dark line on the back
  const segment = ((((p[0] + 0.7) / 0.52) % 1) + 1) % 1;
  const joint = smoothStep(0.12, 0.04, Math.min(segment, 1 - segment));
  const backLine = smoothStep(0.12, 0.02, z) * smoothStep(0, 0.4, n[1]);
  return shaded(mix3([0.04, 0.26, 0.52], [0.012, 0.02, 0.03], Math.max(joint, backLine)), noise, 0.24);
}

/** Legs held like a basket under the chest. */
function legs(side: number): Skin[] {
  const pairs: [x: number, size: number][] = [
    [0.55, 0.7],
    [0.3, 0.85],
    [0.05, 1],
  ];
  return pairs.map(([x, size]) => {
    const points: Point[] = [
      [x, -0.4, side * 0.16],
      [x + 0.35 * size, -0.62 * size - 0.1, side * 0.5],
      [x + 0.6 * size, -1.05 * size, side * 0.24],
    ];
    return wire(points, 0.045, 0.02, DragonflyBone.legs, [0.03, 0.028, 0.02, 0.35]);
  });
}

const WING_ROWS = 16;
const WING_COLUMNS = 5;

/** The colour channels of a wing hold its texture coordinates: along, across, 1 for a hind wing. */
function wing(side: number, isHind: boolean): Skin {
  const length = isHind ? 4.4 : 4.7;
  const rows: Point[][] = [];
  for (let row = 0; row <= WING_ROWS; row++) {
    const t = row / WING_ROWS;
    const fullWidth = isHind ? 1.42 * (1 - 0.35 * t) : 1.08;
    const width = fullWidth * Math.sin(Math.PI * Math.min(1, 0.2 + 0.8 * t ** 0.8) * 0.94 + 0.12);
    const frontX = (isHind ? -0.36 : 0.3) - 0.12 * t * t;
    const points: Point[] = [];
    for (let column = 0; column <= WING_COLUMNS; column++)
      points.push([
        frontX - (column / WING_COLUMNS) * width,
        0.48 + 0.02 * Math.sin(column * 2.6 + t * 9),
        side * (0.2 + t * length),
      ]);
    rows.push(points);
  }
  const bone = (isHind ? DragonflyBone.hindWing : DragonflyBone.foreWing) + (side > 0 ? 0 : 1);
  return sheet(
    rows,
    0.004,
    () => [bone, 0, 1],
    (u, v) => [u, v, isHind ? 1 : 0, 1],
  );
}

/** detail: 1 is the full resolution, less is coarser. The wings are a mesh of their own, because they are transparent. */
export function dragonfly(detail: number): Model & { wing: Skin } {
  const body = skinMesh(bodyBlobs(), 0.075 / detail, paintBody);
  return {
    skin: merge([body, ...SIDES.flatMap(legs)]),
    wing: merge(SIDES.flatMap((side) => [wing(side, false), wing(side, true)])),
    rig: {
      pivot: [
        [0, 0, 0],
        [-0.7, 0.08, 0],
        [-2.72, 0.12, 0],
        [0.72, 0.05, 0],
        ...mirrored([0.1, 0.48, 0.2]),
        ...mirrored([-0.5, 0.48, 0.2]),
        [0.3, -0.4, 0],
      ],
      parent: [-1, 0, 1, 0, 0, 0, 0, 0, 0],
    },
  };
}
