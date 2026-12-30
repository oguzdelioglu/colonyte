import { clamp, Rng, TAU } from '../../../../shared/rng.ts';
import type { MeshDetail } from './detail.ts';
import { Material } from './material.ts';
import type { SolidBuilder, Vec3 } from './mesh-builder.ts';
import { addTurnedBody, type Profile } from './shapes.ts';

/** Measures of a leaf or a blossom in the world data. */
export interface WaterLily {
  cx: number;
  cy: number;
  cz: number;
  /** radius */
  r: number;
  seed: number;
}

/** Half width of the notch, as an angle. */
const NOTCH_ANGLE = 0.055;

/** Row of the leaf's outline that is its rim; the rows after it are the upper side. */
const RIM_ROW = 3;

/** Floating leaf with a notch. */
export function addLilyLeaf(builder: SolidBuilder, leaf: WaterLily, detail: MeshDetail) {
  const { cx, cy, cz, r: leafRadius, seed } = leaf;
  const outline: Profile = [
    [-0.12, 0.05],
    [-0.12, leafRadius * 0.6],
    [0.0, leafRadius * 0.97],
    [0.1, leafRadius],
    [0.13, leafRadius * 0.96],
    [0.1, leafRadius * 0.5],
    [0.12, 0.05],
  ];
  const sides = detail.sides(44);
  const notchDirection = seed * TAU;
  const vertexAt = (column: number, row: number) => {
    const angle = notchDirection + NOTCH_ANGLE + (column / sides) * (TAU - NOTCH_ANGLE * 2);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const [y, radius] = outline[row]!;
    const isUpperSide = row >= RIM_ROW;
    const isRim = row === RIM_ROW;
    const waves = isUpperSide ? 0.05 * Math.sin(angle * 7) * (radius / leafRadius) : 0;
    return builder.addVertex({
      position: [cx + cos * radius, cy + y + waves, cz + sin * radius],
      normal: [isRim ? cos : 0, isUpperSide ? 1 : -1, isRim ? sin : 0],
      openness: 1,
      pattern: [cos * radius, y, sin * radius],
      material: Material.lily,
      seed,
      extra: leafRadius / 60,
    });
  };
  builder.addGrid(sides, outline.length - 1, vertexAt);
}

/** A ring of petals. Angles in radians. */
interface PetalLayer {
  count: number;
  length: number;
  /** angle above the water at the root */
  rise: number;
  /** by how much the petal bends upwards until its tip */
  curl: number;
  halfWidth: number;
  /** turn against the other layers, in petals */
  offset: number;
}

/** From the outside to the inside. The middle one follows the bowl of the collision surface. */
const PETAL_LAYERS: PetalLayer[] = [
  { count: 9, length: 4.7, rise: 0.16, curl: 0.5, halfWidth: 1.05, offset: 0 },
  { count: 8, length: 4.35, rise: 0.42, curl: 0.95, halfWidth: 1, offset: 0.4 },
  { count: 6, length: 3.3, rise: 0.85, curl: 0.75, halfWidth: 0.8, offset: 0.15 },
];

const STAMEN_COUNT = 46;
const STAMEN_COUNT_LOW_DETAIL = 20;

/** Blossom with three layers of petals and yellow stamens. */
export function addLilyBlossom(builder: SolidBuilder, blossom: WaterLily, detail: MeshDetail) {
  const isDetailed = detail.density >= 1;
  const random = new Rng(Math.floor(blossom.seed * 9999) + 3);
  PETAL_LAYERS.forEach((layer, layerIndex) => {
    for (let i = 0; i < layer.count; i++) {
      const angle = ((i + layer.offset) / layer.count) * TAU + random.range(-0.07, 0.07);
      const length = layer.length * random.range(0.94, 1.04);
      const rise = layer.rise + random.range(-0.05, 0.05);
      addPetal(builder, blossom, { layer, layerIndex, angle, length, rise, isDetailed });
    }
  });
  const stamenCount = isDetailed ? STAMEN_COUNT : STAMEN_COUNT_LOW_DETAIL;
  for (let i = 0; i < stamenCount; i++) addStamen(builder, blossom, i, random);
}

interface Petal {
  layer: PetalLayer;
  layerIndex: number;
  angle: number;
  length: number;
  rise: number;
  isDetailed: boolean;
}

/** Middle line of a petal: [distance from the centre, height] */
function petalPath({ layer, layerIndex, length, rise }: Petal, rows: number): Profile {
  const path: Profile = [[0.25, layerIndex * 0.1]];
  for (let row = 1; row <= rows; row++) {
    const before = path[row - 1]!;
    const slope = rise + layer.curl * ((row - 0.5) / rows);
    path.push([before[0] + (Math.cos(slope) * length) / rows, before[1] + (Math.sin(slope) * length) / rows]);
  }
  return path;
}

function addPetal(builder: SolidBuilder, blossom: WaterLily, petal: Petal) {
  const { layer, layerIndex, angle, isDetailed } = petal;
  const { halfWidth } = layer;
  const columns = isDetailed ? 6 : 4;
  const rows = isDetailed ? 9 : 5;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const path = petalPath(petal, rows);

  /** across: -1 one edge … 1 the other */
  const pointAt = (across: number, row: number): Vec3 => {
    const v = row / rows;
    const sideways = halfWidth * Math.sin(Math.PI * clamp(0.1 + 0.9 * v ** 0.9)) ** 0.8 * across;
    const [distance, y] = path[row]!;
    const cup = across * across * 0.42 * (1 - 0.5 * v) * halfWidth;
    return [cos * (distance - cup * 0.5) - sin * sideways, y + cup, sin * (distance - cup * 0.5) + cos * sideways];
  };
  const normalAt = (across: number, row: number, facing: number): Vec3 => {
    const left = pointAt(Math.max(-1, across - 0.2), row);
    const right = pointAt(Math.min(1, across + 0.2), row);
    const below = pointAt(across, Math.max(0, row - 1));
    const above = pointAt(across, Math.min(rows, row + 1));
    const ux = right[0] - left[0];
    const uy = right[1] - left[1];
    const uz = right[2] - left[2];
    const vx = above[0] - below[0];
    const vy = above[1] - below[1];
    const vz = above[2] - below[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    // the small values keep the normal from becoming zero at the tip
    const tipFactor = row === rows ? 1e-3 : 1;
    return [nx * facing + tipFactor * 1e-6, ny * facing + 1e-6, nz * facing];
  };

  for (const isBack of [false, true]) {
    const vertexAt = (column: number, row: number) => {
      const across = (column / columns) * 2 - 1;
      const point = pointAt(across, row);
      return builder.addVertex({
        position: [blossom.cx + point[0], blossom.cy + point[1], blossom.cz + point[2]],
        normal: normalAt(across, row, isBack ? 1 : -1),
        openness: 0.55 + 0.45 * (row / rows),
        pattern: [across, row / rows, layerIndex],
        material: Material.petal,
        seed: blossom.seed,
      });
    };
    builder.addGrid(columns, rows, vertexAt, isBack);
  }
}

function addStamen(builder: SolidBuilder, blossom: WaterLily, index: number, random: Rng) {
  const share = Math.sqrt((index + 0.5) / STAMEN_COUNT);
  const angle = index * 2.4;
  const distance = 0.2 + share * 0.95;
  const height = 1.5 - share * 0.45 + random.range(-0.1, 0.1);
  const lean = 0.12 + share * 0.3;
  addTurnedBody(builder, {
    origin: [
      blossom.cx + Math.cos(angle) * distance * 0.6,
      blossom.cy + 0.15,
      blossom.cz + Math.sin(angle) * distance * 0.6,
    ],
    axis: [Math.cos(angle) * lean, 1, Math.sin(angle) * lean],
    profile: [
      [0, 0.05],
      [height * 0.7, 0.045],
      [height * 0.8, 0.09],
      [height, 0.07],
      [height + 0.05, 0.005],
    ],
    sides: 5,
    material: Material.petal,
    seed: blossom.seed,
    tint: 1,
  });
}
