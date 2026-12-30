import { clamp, lerp, smoothStep, TAU } from '../../../../shared/rng.ts';
import { Part, type Point } from './builder.ts';
import { mixColors, type RGB, scaleColor } from './colors.ts';
import { leafColor, type Plant, spiralAngle } from './plant.ts';

const STEM_GREEN: RGB = [0.1, 0.15, 0.045];
const LEAF_GREEN: RGB = [0.07, 0.125, 0.028];

/** Radius of the disc with the seeds. */
const DISC_RADIUS = 0.6;
const SEED_COUNT = 760;
const SEPAL_COUNT = 26;
const LEAF_COUNT = 7;

/** Share of a leaf that is only stalk. */
const LEAF_STALK = 0.24;

/** Look of the seeds in the three rings of the disc, from the middle to the edge. */
interface SeedRing {
  height: number;
  /** thickness of the tip as a share of the width */
  tip: number;
  startColor: RGB;
  endColor: RGB;
  ultraviolet: number;
}
const SEED_WIDTH = 0.0135;
const SEED_RINGS: SeedRing[] = [
  { height: 0.03, tip: 0.55, startColor: [0.09, 0.1, 0.025], endColor: [0.24, 0.25, 0.06], ultraviolet: 0.05 },
  { height: 0.036, tip: 0.8, startColor: [0.07, 0.035, 0.01], endColor: [0.2, 0.085, 0.014], ultraviolet: 0.05 },
  { height: 0.05, tip: 1.05, startColor: [0.13, 0.055, 0.01], endColor: [0.8, 0.36, 0.012], ultraviolet: 0.25 },
];

const seedRing = (distance: number) => {
  if (distance < 0.42) return 0;
  return distance < 0.7 ? 1 : 2;
};

/** Height of the slightly curved head at a distance from its centre. */
const headHeight = (plant: Plant, radius: number) => plant.spec.curvature * radius * radius;

export function buildSunflower(plant: Plant) {
  plant.addStem(1.5, 1.05, scaleColor(STEM_GREEN, 0.8), STEM_GREEN);
  addPetals(plant);
  addDisc(plant);
  if (plant.isNear) for (let i = 0; i < SEED_COUNT; i++) addSeed(plant, i);
  addBack(plant);
  if (!plant.isFar) for (let i = 0; i < SEPAL_COUNT; i++) addSepal(plant, i);
  for (let i = 0; i < LEAF_COUNT; i++) addHeartLeaf(plant, i);
}

function addPetals(plant: Plant) {
  const { random } = plant;
  const petalCount = plant.isFar ? 11 : 21;
  const layerCount = plant.isFar ? 1 : 2;
  const width = plant.isFar ? 0.16 : 0.088;
  for (let layer = 0; layer < layerCount; layer++)
    for (let i = 0; i < petalCount; i++) {
      const angle = ((i + layer * 0.5) / petalCount) * TAU + random.range(-0.06, 0.06);
      const end = random.range(0.92, 1.02) - layer * 0.03;
      const curl = random.range(-0.05, 0.1);
      plant.addPetal({
        angle,
        start: 0.5,
        end,
        halfWidth: (v) => width * Math.sin(Math.PI * clamp(v ** 0.85 * 0.9 + 0.08)) ** 0.75,
        height: (radius, u, v) =>
          headHeight(plant, radius) - layer * 0.022 + curl * v * v + 0.02 * Math.abs(u * 2 - 1) - 0.004,
        color: (u, v) =>
          scaleColor(
            mixColors([0.8, 0.27, 0.005], plant.spec.color, smoothStep(0, 0.35, v)),
            0.9 + 0.12 * Math.cos((u - 0.5) * 20),
          ),
        columns: plant.byDetail(4, 2, 1),
        rows: plant.byDetail(7, 3, 1),
        translucency: 0.75,
        ultraviolet: (v) => smoothStep(0.3, 0.6, v),
        twist: random.range(-0.03, 0.03),
      });
    }
}

/** Colour of the disc; from near by the seeds cover it. */
function discColor(plant: Plant, distance: number): RGB {
  if (plant.isNear) return [0.05, 0.026, 0.008];
  if (distance < 0.4) return [0.17, 0.15, 0.03];
  return distance < 0.72 ? [0.13, 0.06, 0.012] : [0.36, 0.15, 0.012];
}

function addDisc(plant: Plant) {
  plant.builder.addSurface({
    columns: plant.byDetail(28, 14, 8),
    rows: plant.isNear ? 5 : 2,
    point: (u, v): Point => {
      const angle = u * TAU;
      const radius = v * DISC_RADIUS;
      const y = headHeight(plant, radius) + 0.032 - 0.02 * smoothStep(0.3, 0, v);
      return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
    },
    color: (_u, v) => discColor(plant, v),
    part: Part.core,
    translucency: 0,
    fold: () => 0,
    ultraviolet: (_u, v) => 0.1 * v,
  });
}

function addSeed(plant: Plant, index: number) {
  const distance = Math.sqrt((index + 0.5) / SEED_COUNT);
  const angle = spiralAngle(index);
  const radius = distance * DISC_RADIUS;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  const ringNumber = seedRing(distance);
  const ring = SEED_RINGS[ringNumber]!;
  const y = headHeight(plant, radius) + 0.026 - 0.014 * smoothStep(0.3, 0, distance);
  const variation = plant.random.range(0.8, 1.2);
  const lean = 1 + 0.01 * ringNumber;
  plant.builder.addSpike({
    from: [x, y, z],
    to: [x * lean, y + ring.height * variation, z * lean],
    startRadius: SEED_WIDTH * 0.75,
    endRadius: SEED_WIDTH * ring.tip,
    sides: 5,
    startColor: ring.startColor,
    endColor: scaleColor(ring.endColor, variation),
    part: Part.core,
    ultraviolet: ring.ultraviolet,
  });
}

/** Green back of the head. */
function addBack(plant: Plant) {
  plant.builder.addSurface({
    columns: plant.isNear ? 24 : 10,
    rows: plant.isNear ? 5 : 2,
    point: (u, v): Point => {
      const angle = u * TAU;
      const radius = lerp(0.64, 0.08, v);
      const y = headHeight(plant, radius) - 0.012 - 0.16 * Math.sin((v * Math.PI) / 2);
      return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
    },
    color: (u) => scaleColor(STEM_GREEN, 0.8 + 0.2 * Math.sin(u * 60)),
    part: Part.green,
    translucency: 0.1,
    fold: () => 0,
    ultraviolet: () => 0,
  });
}

/** Pointed green leaf behind the petals. */
function addSepal(plant: Plant, index: number) {
  const { random } = plant;
  plant.addPetal({
    angle: spiralAngle(index),
    start: 0.42,
    end: random.range(0.68, 0.84),
    halfWidth: (v) => 0.075 * (1 - v) ** 0.7 + 0.004,
    // a new random number for every vertex makes the surface uneven
    height: (radius, _u, v) => headHeight(plant, radius) - 0.05 - 0.05 * v * random.range(0.9, 1.1),
    color: (_u, v) => scaleColor(STEM_GREEN, 0.8 + 0.4 * v),
    columns: 2,
    rows: 3,
    translucency: 0.4,
    ultraviolet: () => 0,
  });
}

/** Large heart-shaped leaf on a stalk of its own, with a toothed edge. */
function addHeartLeaf(plant: Plant, index: number) {
  const { isNear } = plant;
  const angle = index * 2.3 + 0.5;
  const length = 0.27 - index * 0.022;
  const width = 0.095 - index * 0.007;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rows = plant.byDetail(13, 7, 4);
  // these rows form the stalk, the others share the blade
  const stalkRows = isNear ? 2 : 1;
  const alongLeaf = (v: number) => {
    const row = Math.round(v * rows);
    if (row <= stalkRows) return (LEAF_STALK * row) / stalkRows;
    return LEAF_STALK + ((1 - LEAF_STALK) * (row - stalkRows)) / (rows - stalkRows);
  };
  plant.builder.addSurface({
    columns: isNear ? 6 : 2,
    rows,
    point: (u, v): Point => {
      const across = u * 2 - 1;
      const along = alongLeaf(v);
      const alongBlade = clamp((along - LEAF_STALK) / (1 - LEAF_STALK));
      const profile = Math.sin(Math.PI * clamp(alongBlade ** 0.62 * 0.97 + 0.02)) ** 0.8;
      const teeth = isNear ? 1 + 0.07 * Math.sin(v * rows * Math.PI) : 1;
      const halfWidth = alongBlade <= 0 ? length * 0.018 : width * profile * teeth;
      const sideways = halfWidth * across;
      const out = length * along;
      const waves = isNear ? 0.006 * Math.sin(v * 9 + across * 4) * profile : 0;
      const y = 0.09 * along - 0.17 * along * along + Math.abs(across) * width * 0.22 * profile + waves;
      // the two lobes beside the stalk reach back
      const hasLobe = alongBlade > 0 && alongBlade < 0.25;
      const lobeAt = (direction: number) =>
        hasLobe ? direction * Math.abs(across) * width * 0.35 * (1 - alongBlade * 4) : 0;
      return [cos * out - sin * sideways - lobeAt(cos), y, sin * out + cos * sideways - lobeAt(sin)];
    },
    color: (u, v) => leafColor(LEAF_GREEN, u, v),
    part: Part.leaf,
    translucency: 0.7,
    fold: () => 0,
    ultraviolet: () => 0,
    stemPosition: 0.16 + index * 0.105,
  });
}
