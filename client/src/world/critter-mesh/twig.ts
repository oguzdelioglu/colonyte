// The twig that two bees carry away: bark, cut ends of light wood, a side shoot and three leaves. It lies along the x axis.
import { CARRY } from '../../../../shared/joint.ts';
import { clamp } from '../../../../shared/rng.ts';
import { mix3 } from './helpers.ts';
import { merge, sheet, wire } from './parts.ts';
import type { Model, Paint, Point, Skin } from './types.ts';

const END = CARRY.length / 2;
/** Radius at the thick and at the thin end, in cm. */
const THICK = 0.36;
const THIN = 0.2;
const BARK: Paint = [0.2, 0.11, 0.048, 0.85];
const YOUNG_BARK: Paint = [0.24, 0.2, 0.06, 0.7];
const WOOD: Paint = [0.66, 0.47, 0.26, 0.7];

/** Slightly bent, as a twig grows. */
const WAY: Point[] = [
  [-END, 0, 0],
  [-3.1, 0.1, 0.05],
  [-2, 0.02, -0.12],
  [-0.8, -0.1, 0.02],
  [0.5, 0.02, 0.12],
  [1.8, 0.14, 0],
  [3, 0.04, -0.1],
  [END, -0.06, 0],
];
const SHOOT: Point[] = [
  [-0.75, -0.06, 0.05],
  [-0.3, 0.5, 0.3],
  [0.35, 0.95, 0.5],
  [0.95, 1.2, 0.5],
];

const ROWS = 9;
const COLUMNS = 6;
const LEAF_DARK = [0.1, 0.24, 0.035] as const;
const LEAF_LIGHT = [0.25, 0.42, 0.08] as const;

/** A leaf that grows from `root` into the direction of `angle` (around y, 0 is forwards) and bends down. */
function leaf(root: Point, angle: number, length: number, width: number): Skin {
  const ahead = [Math.cos(angle), Math.sin(angle)] as const;
  const rows = Array.from({ length: ROWS }, (_, row): Point[] => {
    const u = row / (ROWS - 1);
    const half = width * Math.sin(Math.PI * clamp(0.04 + 0.96 * u ** 0.85)) ** 0.9;
    return Array.from({ length: COLUMNS + 1 }, (_, column): Point => {
      const v = (column / COLUMNS) * 2 - 1;
      // the two halves rise a little from the rib
      const height = 0.34 * Math.sin(u * 2.6) * length * 0.4 + Math.abs(v) * half * 0.3;
      return [
        root[0] + ahead[0] * u * length - ahead[1] * v * half,
        root[1] + height,
        root[2] + ahead[1] * u * length + ahead[0] * v * half,
      ];
    });
  });
  const paint = (u: number, v: number, isTop: boolean): Paint => {
    const rib = clamp(1 - Math.abs(v - 0.5) * 11);
    const light = clamp(0.25 + 0.4 * u + 0.6 * rib + (isTop ? 0 : 0.25));
    return [...mix3([...LEAF_DARK], [...LEAF_LIGHT], light), 0.5];
  };
  return sheet(rows, 0.02, () => [0, 0, 1], paint);
}

export function twig(): Model {
  const first = WAY[0]!;
  const last = WAY.at(-1)!;
  const skin = merge([
    wire(WAY, THICK, THIN, 0, BARK),
    // the ends, where it has broken off
    wire([[first[0] - 0.06, first[1], first[2]], first], 0.01, THICK, 0, WOOD),
    wire([last, [last[0] + 0.05, last[1], last[2]]], THIN, 0.01, 0, WOOD),
    wire(SHOOT, 0.15, 0.06, 0, YOUNG_BARK),
    leaf(SHOOT.at(-1)!, 0.35, 1.7, 0.5),
    leaf(SHOOT[2]!, 1.5, 1.2, 0.37),
    leaf([1.9, 0.3, -0.1], -0.9, 1.35, 0.4),
  ]);
  return { skin, rig: { pivot: [[0, 0, 0]], parent: [-1] } };
}
