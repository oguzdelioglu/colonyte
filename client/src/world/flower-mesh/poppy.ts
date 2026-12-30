import { lerp, smoothStep, TAU } from '../../../../shared/rng.ts';
import { Part, type Point } from './builder.ts';
import { GREEN, mixColors, type RGB, scaleColor } from './colors.ts';
import { type Plant, spiralAngle } from './plant.ts';

const PETAL_COUNT = 5;
const STAMEN_COUNT = 90;

/** Wide crumpled petals with a black spot, a ring of dark stamens and the seed capsule in the middle. */
export function buildPoppy(plant: Plant) {
  const { builder } = plant;
  plant.addStem(0.17, 0.12, GREEN, [0.12, 0.16, 0.05]);
  for (let i = 0; i < PETAL_COUNT; i++) addPetal(plant, i);
  addCapsule(plant);
  if (plant.isNear) for (let i = 0; i < STAMEN_COUNT; i++) addStamen(plant, i);
  else
    builder.addBall({
      center: [0, 0.1, 0],
      radii: [0.3, 0.1, 0.3],
      columns: 8,
      rows: 3,
      color: () => [0.03, 0.02, 0.04],
      part: Part.core,
    });
  if (plant.isFar) return;
  const leaf = { color: GREEN, shape: 0.8 };
  plant.addLeaf({ ...leaf, stemPosition: 0.18, angle: 0.4, length: 0.2, width: 0.045, rise: 0.1, droop: 0.08 });
  plant.addLeaf({ ...leaf, stemPosition: 0.3, angle: 2.6, length: 0.16, width: 0.035, rise: 0.1, droop: 0.06 });
  plant.addLeaf({ ...leaf, stemPosition: 0.1, angle: 4.4, length: 0.22, width: 0.05, rise: 0.08, droop: 0.1 });
}

function addPetal(plant: Plant, index: number) {
  const { curvature, color: petalColor } = plant.spec;
  const middleAngle = (index / PETAL_COUNT) * TAU;
  const isInner = index % 2;
  const seed = index * 1.7;
  plant.builder.addSurface({
    columns: plant.byDetail(10, 5, 2),
    rows: plant.byDetail(7, 3, 1),
    point: (u, v): Point => {
      const across = u * 2 - 1;
      // wavy edge
      const radius = lerp(0.05, 1, v) * (1 - 0.1 * across * across * v - 0.035 * Math.sin(across * 11 + seed) * v);
      const angle = middleAngle + across * 0.84 * lerp(0.75, 1, v);
      const crumple = v * v * (0.07 * Math.sin(across * 7 + seed * 2) + 0.035 * Math.sin(across * 17 + seed));
      const height = curvature * radius * radius + crumple + isInner * 0.05 * (0.4 + v) + 0.02;
      return [Math.cos(angle) * radius, height, Math.sin(angle) * radius];
    },
    color: (u, v): RGB => {
      const isSpot = v < 0.3 && Math.abs(u - 0.5) < 0.36;
      if (isSpot) return mixColors([0.018, 0.008, 0.02], petalColor, smoothStep(0.16, 0.3, v));
      const wrinkles = 0.85 + 0.2 * Math.sin(u * 61 + seed) * Math.sin(v * 9);
      return scaleColor(mixColors(petalColor, [0.78, 0.05, 0.012], v * 0.6), wrinkles);
    },
    part: Part.petal,
    translucency: 0.85,
    fold: (_u, v) => v,
    ultraviolet: (_u, v) => smoothStep(0.28, 0.45, v),
  });
}

/** Seed capsule with dark rays on its lid. */
function addCapsule(plant: Plant) {
  const { domeRadius } = plant.spec;
  plant.builder.addBall({
    center: [0, 0.02 + domeRadius * 0.35, 0],
    radii: [domeRadius * 0.62, domeRadius * 0.95, domeRadius * 0.62],
    columns: plant.isNear ? 12 : 6,
    rows: plant.isNear ? 7 : 3,
    color: (u, v) => {
      if (v >= 0.22) return [0.2, 0.25, 0.11];
      return Math.floor(u * 20) % 2 ? [0.05, 0.03, 0.05] : [0.24, 0.27, 0.12];
    },
    part: Part.green,
    ultraviolet: 0.1,
  });
}

/** A thread with a grain of pollen on its end. */
function addStamen(plant: Plant, index: number) {
  const { builder, random } = plant;
  const angle = spiralAngle(index);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const radius = random.range(0.15, 0.34);
  const y = 0.05 + random.range(0.09, 0.22);
  builder.addSpike({
    from: [cos * 0.1, 0.03, sin * 0.1],
    to: [cos * radius, y, sin * radius],
    startRadius: 0.004,
    endRadius: 0.004,
    sides: 3,
    startColor: [0.03, 0.015, 0.04],
    endColor: [0.03, 0.015, 0.04],
    part: Part.core,
  });
  builder.addSpike({
    from: [cos * radius, y - 0.012, sin * radius],
    to: [cos * radius, y + 0.022, sin * radius],
    startRadius: 0.013,
    endRadius: 0.009,
    sides: 4,
    startColor: [0.04, 0.03, 0.055],
    endColor: [0.1, 0.08, 0.12],
    part: Part.core,
    ultraviolet: 0.1,
  });
}
