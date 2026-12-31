// What all species share: stem, leaves and petals. The head has the radius 1 and looks towards +y; only the head of the
// lavender is in world units.
import { clamp, lerp, Rng } from '../../../../shared/rng.ts';
import { FLOWERS, type FlowerSpec } from '../../../../shared/world.ts';
import { FlowerBuilder, Part, type Point } from './builder.ts';
import { mixColors, type RGB, scaleColor } from './colors.ts';

/** Level of detail: 0 near, 1 middle, 2 far. */
export const Detail = { near: 0, middle: 1, far: 2 } as const;

/** Angle of a point in an even spiral arrangement, like the seeds of a sunflower. */
export const spiralAngle = (index: number) => index * 2.399963;

/** Direction of the parts of a ball-shaped head: outwards, and two directions across it. */
export interface HeadFrame {
  out: Point;
  side: Point;
  up: Point;
}

/** verticalLimit: above this height of `out` the frame is built on another axis. */
export function headFrame(out: Point, verticalLimit: number): HeadFrame {
  const helper: Point = Math.abs(out[1]) > verticalLimit ? [1, 0, 0] : [0, 1, 0];
  const x = helper[1] * out[2] - helper[2] * out[1];
  const y = helper[2] * out[0] - helper[0] * out[2];
  const z = helper[0] * out[1] - helper[1] * out[0];
  const length = Math.hypot(x, y, z);
  const side: Point = [x / length, y / length, z / length];
  const up: Point = [
    out[1] * side[2] - out[2] * side[1],
    out[2] * side[0] - out[0] * side[2],
    out[0] * side[1] - out[1] * side[0],
  ];
  return { out, side, up };
}

/** Petal that points away from the centre of the head. v runs from its root to its tip, u across it. */
interface Petal {
  angle: number;
  start: number;
  end: number;
  halfWidth: (v: number) => number;
  height: (radius: number, u: number, v: number) => number;
  color: (u: number, v: number) => RGB;
  columns: number;
  rows: number;
  translucency: number;
  ultraviolet: (v: number) => number;
  twist?: number;
}

/** Leaf on the stem. Sizes are shares of the height of the flower. */
interface Leaf {
  /** place on the stem: 0 at the ground, 1 at the head */
  stemPosition: number;
  angle: number;
  length: number;
  width: number;
  rise: number;
  droop: number;
  color: RGB;
  /** below 1 the leaf is widest near the stem, above 1 near its tip */
  shape?: number;
}

/** Flower under construction. */
export class Plant {
  readonly builder = new FlowerBuilder();
  readonly spec: FlowerSpec;
  readonly detail: number;
  /** The order of the random numbers decides how the flower looks. */
  readonly random: Rng;

  constructor(species: number, detail: number) {
    this.spec = FLOWERS[species]!;
    this.detail = detail;
    this.random = new Rng(91 + species * 17);
  }

  get isNear() {
    return this.detail === Detail.near;
  }

  get isFar() {
    return this.detail === Detail.far;
  }

  /** The value for the current level of detail. */
  byDetail(near: number, middle: number, far: number): number {
    if (this.isNear) return near;
    return this.isFar ? far : middle;
  }

  addStem(rootRadius: number, headRadius: number, rootColor: RGB, headColor: RGB, columns = this.byDetail(6, 4, 3)) {
    this.builder.addStem(
      columns,
      this.byDetail(9, 5, 2),
      (t) => lerp(rootRadius, headRadius, t),
      (t) => mixColors(rootColor, headColor, t),
    );
  }

  addLeaf(leaf: Leaf) {
    const { stemPosition, angle, length, width, rise, droop, color, shape = 1 } = leaf;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.builder.addSurface({
      columns: this.isNear ? 4 : 2,
      rows: this.isNear ? 6 : 3,
      point: (u, v) => {
        const across = u * 2 - 1;
        const profile = Math.sin(Math.PI * clamp(v ** shape * 0.97 + 0.02)) ** 0.8;
        const sideways = width * profile * across;
        const out = length * v;
        const height = rise * v - droop * v * v + Math.abs(across) * width * 0.22 * (1 - v);
        return [cos * out - sin * sideways, height, sin * out + cos * sideways];
      },
      color: (u, v) => leafColor(color, u, v),
      part: Part.leaf,
      translucency: 0.7,
      fold: () => 0,
      ultraviolet: () => 0,
      stemPosition,
    });
  }

  addPetal(petal: Petal) {
    const { start, end, twist = 0 } = petal;
    const cos = Math.cos(petal.angle);
    const sin = Math.sin(petal.angle);
    this.builder.addSurface({
      columns: petal.columns,
      rows: petal.rows,
      point: (u, v) => {
        const radius = lerp(start, end, v);
        const across = u * 2 - 1;
        const sideways = across * petal.halfWidth(v);
        const height = petal.height(radius, u, v) + across * twist * v;
        return [cos * radius - sin * sideways, height, sin * radius + cos * sideways];
      },
      color: petal.color,
      part: Part.petal,
      translucency: petal.translucency,
      fold: (_u, v) => lerp(start, end, v),
      ultraviolet: (_u, v) => petal.ultraviolet(v),
    });
  }
}

/** A leaf gets lighter towards its tip and has a bright rib in the middle. */
export function leafColor(color: RGB, u: number, v: number): RGB {
  const rib = Math.abs(u - 0.5) < 0.1 ? 0.25 : 0;
  return scaleColor(color, 0.8 + 0.3 * v + rib);
}
