// Wood mouse (Apodemus): 8 cm without its tail. It comes into the hive in the cold season.
import { clamp, lerp, smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { mirrored, mix3, SIDES, shaded } from './helpers.ts';
import { merge, sheet, wire } from './parts.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Model, Paint, Point, RGB, Skin } from './types.ts';

/** Paired bones have the right side first; the left one follows directly. */
export const MouseBone = {
  chest: 0,
  hip: 1,
  head: 2,
  jaw: 3,
  /** first of five */
  tail: 4,
  ear: 9,
  upperArm: 11,
  paw: 13,
  thigh: 15,
  foot: 17,
} as const;

/** The joints of the tail. */
const TAIL: readonly Point[] = [
  [-2.75, -0.35, 0],
  [-4.2, -0.62, 0],
  [-5.7, -0.82, 0],
  [-7.2, -0.94, 0],
  [-8.6, -1, 0],
  [-9.9, -1.02, 0],
];
const TAIL_RADIUS = [0.27, 0.19, 0.15, 0.12, 0.09, 0.045] as const;
/** Sideways positions of the toes. */
const TOES = [-0.16, -0.05, 0.06, 0.17] as const;

const BACK: RGB = [0.085, 0.046, 0.021];
const FLANK: RGB = [0.128, 0.067, 0.027];
const BELLY: RGB = [0.25, 0.225, 0.19];
const PINK: RGB = [0.29, 0.145, 0.11];
const EAR_OUTSIDE: RGB = [0.11, 0.064, 0.04];
const EAR_INSIDE: RGB = [0.24, 0.122, 0.092];
const WHISKER: Paint = [0.2, 0.17, 0.14, 0.5];

const EYE: Point = [3.5, 0.5, 0.56];
const EYE_RADIUS = 0.19;

function legBlobs(side: number, index: number): Blob[] {
  const upperArm = MouseBone.upperArm + index;
  const paw = MouseBone.paw + index;
  const thigh = MouseBone.thigh + index;
  const foot = MouseBone.foot + index;
  return [
    { bone: upperArm, a: [1.5, -0.32, side * 0.6], b: [1.45, -0.82, side * 0.72], ra: 0.4, rb: 0.2, k: 0.3 },
    { bone: paw, a: [1.45, -0.84, side * 0.72], b: [1.9, -1.12, side * 0.7], ra: 0.18, rb: 0.11, k: 0.1 },
    { bone: thigh, a: [-1.35, -0.2, side * 0.72], b: [-0.75, -0.72, side * 0.98], ra: 0.78, rb: 0.4, k: 0.35 },
    { bone: foot, a: [-0.75, -0.78, side * 0.98], b: [-1.5, -1.05, side * 1], ra: 0.28, rb: 0.15, k: 0.15 },
    { bone: foot, a: [-1.5, -1.09, side * 1], b: [-0.45, -1.15, side * 1], ra: 0.13, rb: 0.13, k: 0.08 },
    ...TOES.flatMap((across): Blob[] => [
      {
        bone: paw,
        a: [1.95, -1.15, side * 0.7 + across * 0.7],
        b: [2.28, -1.2, side * 0.7 + across * 1.2],
        ra: 0.055,
        rb: 0.035,
        k: 0.04,
      },
      {
        bone: foot,
        a: [-0.42, -1.16, side + across],
        b: [-0.02, -1.2, side + across * 1.5],
        ra: 0.065,
        rb: 0.04,
        k: 0.04,
      },
    ]),
  ];
}

function bodyBlobs(): Blob[] {
  const { chest, hip, head, jaw, tail } = MouseBone;
  return [
    { bone: chest, a: [0.2, 0.06, 0], b: [1.7, -0.05, 0], ra: 1.13, rb: 0.86, k: 0.6 },
    { bone: hip, a: [-1.75, -0.1, 0], b: [0, 0.08, 0], ra: 1.08, rb: 1.16, k: 0.6 },
    { bone: chest, a: [1.8, 0.02, 0], b: [2.6, 0.2, 0], ra: 0.8, rb: 0.72, k: 0.5 },
    { bone: head, a: [3.1, 0.26, 0], ra: 0, e: [0.92, 0.7, 0.69], k: 0.4 },
    { bone: head, a: [3.65, 0.12, 0], b: [4.52, -0.05, 0], ra: 0.46, rb: 0.19, k: 0.35 },
    { bone: head, a: [4.72, 0, 0], ra: 0.105, k: 0.06 },
    // the cheeks with the whiskers
    ...SIDES.map((side): Blob => ({ bone: head, a: [4.3, -0.1, side * 0.16], ra: 0.17, k: 0.12 })),
    ...SIDES.map((side): Blob => ({ bone: head, a: [EYE[0], EYE[1], side * EYE[2]], ra: EYE_RADIUS, k: 0.03 })),
    { bone: jaw, a: [3.72, -0.28, 0], ra: 0, e: [0.62, 0.15, 0.27], k: 0.12 },
    ...TAIL.slice(1).map(
      (end, i): Blob => ({
        bone: tail + i,
        a: TAIL[i]!,
        b: end,
        ra: TAIL_RADIUS[i]!,
        rb: TAIL_RADIUS[i + 1]!,
        k: i ? 0.1 : 0.3,
      }),
    ),
    ...SIDES.flatMap(legBlobs),
  ];
}

/** Brown back, ochre flanks, white belly; the fur lies in streaks. */
function furColor([x, y, z]: Point, n: Point): RGB {
  const streaks = valueNoise(x * 2.2 + 50, (z * 6 + y * 5) * 1.3 + 50, 9);
  const height = y + 0.25 * (streaks - 0.5) + 0.35 * n[1];
  const flank = mix3(FLANK, BACK, smoothStep(0.15, 0.95, height));
  const color = mix3(BELLY, flank, smoothStep(-0.62, -0.38, height));
  const shade = 0.72 + 0.56 * streaks;
  return [color[0] * shade, color[1] * shade, color[2] * shade];
}

const SKIN_BONES: ReadonlySet<number> = new Set([MouseBone.paw, MouseBone.paw + 1, MouseBone.foot, MouseBone.foot + 1]);

function paintBody(p: Point, n: Point, bone: number): Paint {
  const [x, y, z] = p;
  if (Math.hypot(x - EYE[0], y - EYE[1], Math.abs(z) - EYE[2]) < EYE_RADIUS * 1.06) return [0.012, 0.008, 0.007, 0.04];
  if (x > 4.66) return [0.26, 0.11, 0.09, 0.3];
  const isInsideOfMouth = bone === MouseBone.jaw && n[1] > 0.55;
  if (isInsideOfMouth) return [0.5, 0.16, 0.14, 0.35];
  const isBare = (SKIN_BONES.has(bone) && y < -0.98) || x < TAIL[0]![0] - 0.35;
  if (isBare) {
    const rings = 0.86 + 0.14 * Math.sin(x * 22);
    return shaded(x < -2.75 ? mix3(PINK, BACK, 0.55 + 0.25 * n[1]) : PINK, rings, 0.55);
  }
  return [...furColor(p, n), 0.85];
}

// ---- ears ----

const EAR_ROWS = 11;
const EAR_COLUMNS = 10;
const EAR_LENGTH = 1.3;
const EAR_WIDTH = 0.66;
const EAR_ROOT: Point = [2.62, 0.56, 0.4];
/** Directions of the right ear: from its root to its tip, out of its opening, and across it. They lean backwards and open
 *  forwards and to the side. */
const EAR_UP: Point = [-0.5, 0.82, 0.28];
const EAR_OPENING: Point = [0.728, 0.222, 0.649];
const EAR_ACROSS: Point = [0.47, 0.528, -0.708];

/** Round shells, closed at the root. */
function earRows(side: number): Point[][] {
  return Array.from({ length: EAR_ROWS + 1 }, (_, row) => {
    const t = row / EAR_ROWS;
    const halfWidth = EAR_WIDTH * Math.sin(Math.PI * lerp(0.05, 0.955, t)) ** 0.55;
    return Array.from({ length: EAR_COLUMNS + 1 }, (_, column): Point => {
      const across = side * ((column / EAR_COLUMNS) * 2 - 1);
      const bent = across * across * lerp(0.26, 0.1, t) * Math.sin(Math.PI * clamp(t, 0.08, 0.85));
      const point = (axis: 0 | 1 | 2) =>
        EAR_ROOT[axis] +
        EAR_UP[axis] * EAR_LENGTH * t +
        EAR_ACROSS[axis] * across * halfWidth +
        EAR_OPENING[axis] * bent;
      return [point(0), point(1), side * point(2)];
    });
  });
}

function paintEar(u: number, v: number, isInside: boolean): Paint {
  if (!isInside) return [...EAR_OUTSIDE, 0.8];
  const edge = smoothStep(0.7, 1, Math.max(Math.abs(v * 2 - 1), u));
  const depth = smoothStep(0.5, 0.05, u) * (1 - Math.abs(v * 2 - 1));
  return shaded(mix3(EAR_INSIDE, EAR_OUTSIDE, edge * 0.85), 1 - 0.75 * depth, 0.7);
}

// ---- whiskers and teeth ----

/** Angles of the whiskers to the side and upwards. */
const WHISKERS = [
  [0.35, 0.42],
  [0.7, 0.24],
  [0.95, 0.02],
  [0.8, -0.2],
  [0.45, -0.34],
] as const;
const WHISKER_LENGTH = 1.55;

function whisker(side: number, aside: number, upwards: number): Skin {
  const root: Point = [4.32, -0.06 + upwards * 0.22, side * 0.3];
  const points = [0, 0.35, 0.7, 1].map((t): Point => {
    const length = t * WHISKER_LENGTH;
    return [
      root[0] + length * 0.3 * (1 - aside) - 0.35 * t * t,
      root[1] + length * upwards - 0.12 * t * t,
      root[2] + side * length * (0.45 + 0.5 * aside),
    ];
  });
  return wire(points, 0.009, 0.003, MouseBone.head, WHISKER);
}

const tooth = (side: number): Skin =>
  wire(
    [
      [4.48, -0.1, side * 0.035],
      [4.51, -0.2, side * 0.035],
      [4.47, -0.29, side * 0.03],
    ],
    0.032,
    0.02,
    MouseBone.head,
    [0.4, 0.3, 0.12, 0.25],
  );

/** detail: 1 is the full resolution, less is coarser. */
export function mouse(detail: number): Model {
  const parts = [skinMesh(bodyBlobs(), 0.12 / detail, paintBody)];
  SIDES.forEach((side, index) => {
    parts.push(
      sheet(earRows(side), 0.045, () => [MouseBone.ear + index, MouseBone.head, 1], paintEar, [
        EAR_OPENING[0],
        EAR_OPENING[1],
        side * EAR_OPENING[2],
      ]),
      tooth(side),
      ...WHISKERS.map(([aside, upwards]) => whisker(side, aside, upwards)),
    );
  });
  return {
    skin: merge(parts),
    rig: {
      pivot: [
        [-0.9, -0.2, 0],
        [0.1, 0, 0],
        [2.45, 0.15, 0],
        [3.3, -0.12, 0],
        ...TAIL.slice(0, 5),
        ...mirrored(EAR_ROOT),
        ...mirrored([1.5, -0.3, 0.6]),
        ...mirrored([1.45, -0.84, 0.72]),
        ...mirrored([-1.35, -0.2, 0.72]),
        ...mirrored([-0.75, -0.78, 0.98]),
      ],
      parent: [-1, 0, 0, 2, 1, 4, 5, 6, 7, 2, 2, 0, 0, 11, 12, 1, 1, 15, 16],
    },
  };
}
