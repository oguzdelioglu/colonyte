import { clamp, smoothStep, TAU } from '../../../../shared/rng.ts';
import { Part } from './builder.ts';
import { GREEN, mixColors, scaleColor } from './colors.ts';
import { type Plant, spiralAngle } from './plant.ts';

/** Tiny flowers in the yellow centre, seen from near by. */
const CENTRE_FLORETS = 150;

/** White petals around a yellow dome. */
export function buildDaisy(plant: Plant) {
  plant.addStem(0.15, 0.12, GREEN, [0.1, 0.16, 0.035]);
  addPetals(plant);
  addCentre(plant);
  if (plant.isFar) return;
  plant.addLeaf({ stemPosition: 0.12, angle: 1, length: 0.2, width: 0.035, rise: 0.08, droop: 0.1, color: GREEN });
  plant.addLeaf({ stemPosition: 0.05, angle: 3.2, length: 0.24, width: 0.04, rise: 0.06, droop: 0.12, color: GREEN });
  plant.addLeaf({ stemPosition: 0.3, angle: 4.7, length: 0.12, width: 0.02, rise: 0.08, droop: 0.05, color: GREEN });
}

function addPetals(plant: Plant) {
  const { random, isNear } = plant;
  const { domeRadius, curvature, color: petalColor } = plant.spec;
  const petalCount = plant.byDetail(30, 22, 9);
  const width = plant.byDetail(0.098, 0.13, 0.3);
  for (let i = 0; i < petalCount; i++) {
    const angle = (i / petalCount) * TAU + random.range(-0.05, 0.05);
    const end = random.range(0.9, 1);
    const layerHeight = (i % 2) * 0.03;
    const droop = random.range(-0.05, 0.04);
    // two grooves run along every petal
    const groove = (u: number) => Math.cos((u - 0.5) * TAU * 2);
    plant.addPetal({
      angle,
      start: domeRadius * 0.7,
      end,
      halfWidth: (v) => width * Math.sin(Math.PI * clamp(v * 0.86 + 0.1)) ** 0.45,
      height: (radius, u, v) =>
        curvature * radius * radius +
        0.02 +
        layerHeight +
        droop * v * v -
        0.02 * groove(u) * (isNear ? smoothStep(0, 0.25, v) : 0),
      color: (u, v) => {
        const shade = isNear ? 0.84 + 0.16 * groove(u) : 0.9;
        return scaleColor(mixColors([0.6, 0.62, 0.36], petalColor, smoothStep(0, 0.28, v)), shade * (0.9 + 0.1 * v));
      },
      columns: plant.byDetail(6, 2, 1),
      rows: plant.byDetail(9, 2, 1),
      translucency: 0.62,
      ultraviolet: (v) => smoothStep(0.05, 0.3, v),
      twist: random.range(-0.02, 0.02),
    });
  }
}

function addCentre(plant: Plant) {
  const { builder, isNear } = plant;
  const { domeRadius } = plant.spec;
  builder.addBall({
    center: [0, 0.02, 0],
    radii: [domeRadius, domeRadius * 0.62, domeRadius],
    columns: isNear ? 14 : 7,
    rows: isNear ? 5 : 3,
    color: (_u, v) => mixColors([0.8, 0.62, 0.04], [0.78, 0.42, 0.015], v),
    part: Part.core,
    ultraviolet: 0.05,
    bottom: 0.52,
  });
  if (isNear) for (let i = 0; i < CENTRE_FLORETS; i++) addCentreFloret(plant, i);
  builder.addBall({
    center: [0, 0.0, 0],
    radii: [domeRadius * 0.9, 0.16, domeRadius * 0.9],
    columns: 8,
    rows: 3,
    color: () => GREEN,
    part: Part.green,
    top: 0.5,
  });
}

function addCentreFloret(plant: Plant, index: number) {
  const { domeRadius } = plant.spec;
  const share = Math.sqrt((index + 0.5) / CENTRE_FLORETS);
  const angle = spiralAngle(index);
  const radius = share * domeRadius * 0.97;
  const y = 0.02 + domeRadius * 0.62 * Math.sqrt(1 - share * share * 0.94);
  // the outer ones are open and yellow, the inner ones still buds
  const isOpen = share > 0.45;
  plant.builder.addSpike({
    from: [Math.cos(angle) * radius, y - 0.012, Math.sin(angle) * radius],
    to: [Math.cos(angle) * radius * 1.05, y + 0.018 + (isOpen ? 0.016 : 0), Math.sin(angle) * radius * 1.05],
    startRadius: 0.017,
    endRadius: isOpen ? 0.02 : 0.01,
    sides: 4,
    startColor: [0.5, 0.25, 0.01],
    endColor: isOpen ? [1, 0.72, 0.04] : [0.8, 0.72, 0.1],
    part: Part.core,
    ultraviolet: 0.05,
  });
}
