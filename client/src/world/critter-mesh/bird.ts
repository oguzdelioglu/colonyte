// Bee-eater (Merops apiaster), wingspan about 38 cm.
import { lerp, smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { mirrored, mix3, SIDES, shaded } from './helpers.ts';
import { merge, sheet } from './parts.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Model, Paint, Point, RGB, Skin } from './types.ts';

/** Paired bones have the right side first; the left one follows directly. */
export const BirdBone = {
  body: 0,
  head: 1,
  upperBeak: 2,
  lowerBeak: 3,
  innerWing: 4,
  outerWing: 6,
  tail: 8,
} as const;

const CHESTNUT: RGB = [0.42, 0.14, 0.035];
const GOLD: RGB = [0.72, 0.42, 0.09];
const BLUE: RGB = [0.05, 0.42, 0.45];
const GREEN: RGB = [0.1, 0.27, 0.12];
const BLACK: RGB = [0.01, 0.01, 0.012];
const YELLOW: RGB = [0.8, 0.58, 0.03];
const FOREHEAD: RGB = [0.72, 0.68, 0.5];

const PLUMAGE_ROUGHNESS = 0.62;
const FEATHER_ROUGHNESS = 0.6;

function bodyBlobs(): Blob[] {
  const { body, head, upperBeak, lowerBeak } = BirdBone;
  return [
    { bone: body, a: [0, 0, 0], ra: 0, e: [5.2, 2.3, 2.3], k: 1.4 },
    { bone: body, a: [-3.6, 0.35, 0], b: [-6, 0.6, 0], ra: 1.3, rb: 0.7, k: 1.4 },
    { bone: body, a: [3, 0.6, 0], b: [4.8, 1.2, 0], ra: 1.75, rb: 1.5, k: 1.2 },
    { bone: head, a: [5.6, 1.6, 0], ra: 0, e: [1.8, 1.5, 1.42], k: 0.9 },
    { bone: upperBeak, a: [6.9, 1.55, 0], b: [10.6, 0.75, 0], ra: 0.42, rb: 0.06, k: 0.3 },
    { bone: lowerBeak, a: [6.8, 1.22, 0], b: [10.2, 0.6, 0], ra: 0.34, rb: 0.05, k: 0.1 },
  ];
}

/** Chestnut crown, yellow throat, black band through the eye and a pale forehead. */
function headColor(x: number, y: number): RGB {
  const crown = smoothStep(1.6, 2.2, y);
  const throat = smoothStep(1.5, 0.9, y);
  const eyeBand = smoothStep(0.34, 0.16, Math.abs(y - 1.62 + 0.09 * (x - 5.6))) * smoothStep(4, 4.7, x);
  const collar = smoothStep(0.3, 0.12, Math.abs(x - 3.7 - 0.25 * y)) * throat;
  let color = mix3(CHESTNUT, YELLOW, throat);
  color = mix3(color, CHESTNUT, crown);
  color = mix3(color, BLACK, eyeBand);
  color = mix3(color, BLACK, collar);
  return mix3(color, FOREHEAD, smoothStep(6.7, 7.1, x) * (1 - eyeBand));
}

function paintBody([x, y, z]: Point, n: Point, bone: number): Paint {
  if (bone >= BirdBone.upperBeak) return [0.02, 0.018, 0.016, 0.3];
  const noise = 0.82 + 0.36 * valueNoise(x * 1.9 + 50, z * 2.6 + y * 2 + 50, 4);
  if (x > 3.2) {
    const isEye = Math.hypot(x - 6, y - 1.72, Math.abs(z) - 1.3) < 0.3;
    return isEye ? [0.3, 0.015, 0.01, 0.05] : shaded(headColor(x, y), noise, PLUMAGE_ROUGHNESS);
  }
  const back = mix3(CHESTNUT, GOLD, smoothStep(1, -3, x));
  let color = mix3(BLUE, back, smoothStep(-0.25, 0.35, n[1]));
  if (x < -4.4) color = mix3(color, GREEN, 0.6);
  return shaded(color, noise, PLUMAGE_ROUGHNESS);
}

const WING_ROWS = 14;
const WING_COLUMNS = 7;
const WING_LENGTH = 18.5;

/** Points of a wing from the shoulder to the tip, each row from the front edge to the back. */
function wingRows(side: number): Point[][] {
  const rows: Point[][] = [];
  for (let row = 0; row <= WING_ROWS; row++) {
    const t = row / WING_ROWS;
    const z = side * (1.6 + t * WING_LENGTH);
    const frontX = 2.6 - 0.4 * t - 5.2 * t * t;
    const width = lerp(6.6, 1.0, t ** 1.5) * (1 + 0.05 * Math.sin(row * 1.9));
    const points: Point[] = [];
    for (let column = 0; column <= WING_COLUMNS; column++) {
      const arch = 0.55 * Math.sin((column / WING_COLUMNS) * Math.PI) * (1 - t);
      const y = 0.9 + arch + 0.02 * Math.sin(column * 9 + row * 5);
      points.push([frontX - (width * column) / WING_COLUMNS, y, z]);
    }
    rows.push(points);
  }
  return rows;
}

/** u: along the wing, v: from the front edge to the back. */
function paintWing(u: number, v: number, isTop: boolean): Paint {
  const feathers = 0.86 + 0.14 * Math.sin((u * 34 + v * 2) * Math.PI);
  const darkEdge = smoothStep(0.72, 0.98, v) * smoothStep(0.1, 0.3, u);
  const inner = mix3(CHESTNUT, GOLD, smoothStep(0.35, 0.75, v) * (1 - u));
  const color = isTop
    ? mix3(inner, [0.08, 0.36, 0.36], smoothStep(0.28, 0.55, u))
    : mix3([0.55, 0.34, 0.18], [0.3, 0.3, 0.27], u);
  return shaded(mix3(color, BLACK, darkEdge * 0.9), feathers, FEATHER_ROUGHNESS);
}

function wing(side: number, index: number): Skin {
  const innerWing = BirdBone.innerWing + index;
  const outerWing = BirdBone.outerWing + index;
  return sheet(
    wingRows(side),
    0.12,
    (u) =>
      u < 0.42
        ? [innerWing, BirdBone.body, smoothStep(0, 0.1, u) * 0.6 + 0.4]
        : [outerWing, innerWing, smoothStep(0.36, 0.52, u)],
    paintWing,
  );
}

const TAIL_ROWS = 10;
const TAIL_COLUMNS = 6;

/** The two feathers in the middle are longer. */
function tail(): Skin {
  const rows: Point[][] = [];
  for (let row = 0; row <= TAIL_ROWS; row++) {
    const t = row / TAIL_ROWS;
    const points: Point[] = [];
    for (let column = 0; column <= TAIL_COLUMNS; column++) {
      const across = (column / TAIL_COLUMNS) * 2 - 1;
      const length = 8.2 + 3.2 * smoothStep(0.35, 0, Math.abs(across));
      points.push([-5.4 - t * length, 0.62 + 0.12 * t, across * lerp(0.75, 1.75, t)]);
    }
    rows.push(points);
  }
  return sheet(
    rows,
    0.1,
    (u) => [BirdBone.tail, BirdBone.body, smoothStep(0, 0.25, u)],
    (u, v, isTop) => {
      const feathers = 0.86 + 0.14 * Math.sin(v * 5 * Math.PI);
      const color = isTop ? mix3(GREEN, [0.06, 0.2, 0.18], u) : mix3([0.3, 0.26, 0.2], [0.16, 0.16, 0.15], u);
      return shaded(color, feathers, FEATHER_ROUGHNESS);
    },
  );
}

/** detail: 1 is the full resolution, less is coarser. */
export function bird(detail: number): Model {
  const body = skinMesh(bodyBlobs(), 0.36 / detail, paintBody);
  return {
    skin: merge([body, ...SIDES.map(wing), tail()]),
    rig: {
      pivot: [
        [0, 0, 0],
        [4.6, 1.2, 0],
        [6.8, 1.5, 0],
        [6.8, 1.3, 0],
        ...mirrored([1, 0.9, 1.7]),
        ...mirrored([0.4, 1.1, 9.4]),
        [-5.4, 0.62, 0],
      ],
      parent: [-1, 0, 1, 1, 0, 0, 4, 5, 0],
    },
  };
}
