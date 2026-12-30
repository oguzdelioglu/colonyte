import { clamp, smoothStep, TAU } from '../../../../shared/rng.ts';
import { Part } from './builder.ts';
import { mixColors, scaleColor } from './colors.ts';
import type { Plant } from './plant.ts';

const PETAL_COUNT = 6;
const STAMEN_COUNT = 3;
const LEAF_COUNT = 5;

/** Goblet of six petals with orange stamens, and leaves like grass. */
export function buildCrocus(plant: Plant) {
  plant.addStem(0.2, 0.26, [0.6, 0.58, 0.6], scaleColor(plant.spec.color, 1.2));
  for (let i = 0; i < PETAL_COUNT; i++) addPetal(plant, i);
  for (let i = 0; i < STAMEN_COUNT; i++) addStamens(plant, (i / STAMEN_COUNT) * TAU + 0.5);
  if (plant.isFar) return;
  for (let i = 0; i < LEAF_COUNT; i++)
    plant.addLeaf({
      stemPosition: 0.01,
      angle: i * 1.26,
      length: 0.55,
      width: 0.022,
      rise: 0.75,
      droop: 0.42,
      color: [0.05, 0.11, 0.025],
    });
}

function addPetal(plant: Plant, index: number) {
  const { curvature, color: petalColor } = plant.spec;
  const isInner = index % 2;
  plant.addPetal({
    angle: (index / PETAL_COUNT) * TAU,
    start: 0.02,
    end: 1 - isInner * 0.06,
    halfWidth: (v) => 0.4 * Math.sin(Math.PI * clamp(v ** 0.8 * 0.86 + 0.08)) ** 0.75,
    height: (radius, u, v) => curvature * radius * radius + isInner * 0.05 + 0.1 * (u - 0.5) ** 2 * v,
    color: (u, v) => {
      const veins = 0.75 + 0.25 * Math.cos((u - 0.5) * 34) * smoothStep(0, 0.4, v);
      const color = mixColors([0.62, 0.58, 0.66], petalColor, smoothStep(0.02, 0.35, v));
      return scaleColor(color, veins + 0.15 * (1 - v));
    },
    columns: plant.byDetail(6, 3, 1),
    rows: plant.byDetail(7, 3, 1),
    translucency: 0.75,
    ultraviolet: (v) => smoothStep(0.15, 0.5, v),
  });
}

/** One orange stigma, and a yellow stamen beside it. */
function addStamens(plant: Plant, angle: number) {
  plant.builder.addSpike({
    from: [0, 0, 0],
    to: [Math.cos(angle) * 0.12, 0.4, Math.sin(angle) * 0.12],
    startRadius: 0.02,
    endRadius: 0.05,
    sides: 4,
    startColor: [0.85, 0.4, 0.05],
    endColor: [0.92, 0.24, 0.005],
    part: Part.core,
    ultraviolet: 0.1,
  });
  if (plant.isFar) return;
  const cos = Math.cos(angle + 1);
  const sin = Math.sin(angle + 1);
  plant.builder.addSpike({
    from: [cos * 0.08, 0.1, sin * 0.08],
    to: [cos * 0.15, 0.32, sin * 0.15],
    startRadius: 0.03,
    endRadius: 0.022,
    sides: 4,
    startColor: [0.85, 0.5, 0.03],
    endColor: [0.9, 0.55, 0.03],
    part: Part.core,
    ultraviolet: 0.1,
  });
}
