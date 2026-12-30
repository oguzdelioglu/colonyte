import { TAU } from '../../../../shared/rng.ts';
import { Part, type Point } from './builder.ts';
import { GREEN, mixColors, scaleColor } from './colors.ts';
import { type Plant, spiralAngle } from './plant.ts';

const STAMENS_PER_BLOSSOM = 5;

/** Umbel: a ball of small yellow-green blossoms on stalks. */
export function buildIvy(plant: Plant) {
  const { builder } = plant;
  plant.addStem(0.09, 0.08, [0.1, 0.12, 0.04], [0.14, 0.17, 0.05]);
  builder.addBall({
    center: [0, 0, 0],
    radii: [0.4, 0.36, 0.4],
    columns: 6,
    rows: 4,
    color: () => [0.12, 0.15, 0.04],
    part: Part.green,
  });
  if (plant.isFar) {
    builder.addBall({
      center: [0, 0, 0],
      radii: [0.95, 0.88, 0.95],
      columns: 6,
      rows: 4,
      color: (u, v) => scaleColor(plant.spec.color, 0.6 + 0.6 * ((u * 6 + v * 4.4) % 1)),
      part: Part.core,
      ultraviolet: 0.3,
    });
    return;
  }
  const blossomCount = plant.isNear ? 34 : 18;
  for (let i = 0; i < blossomCount; i++) {
    const y = 1 - (1.9 * (i + 0.5)) / blossomCount;
    const ringRadius = Math.sqrt(1 - y * y);
    const angle = spiralAngle(i);
    addBlossom(plant, [Math.cos(angle) * ringRadius, y * 0.92, Math.sin(angle) * ringRadius]);
  }
}

function addBlossom(plant: Plant, out: Point) {
  const { builder } = plant;
  const at = (distance: number): Point => [out[0] * distance, out[1] * distance, out[2] * distance];
  builder.addSpike({
    from: at(0.2),
    to: at(0.8),
    startRadius: 0.02,
    endRadius: 0.025,
    sides: 3,
    startColor: GREEN,
    endColor: [0.16, 0.2, 0.06],
    part: Part.green,
  });
  builder.addSpike({
    from: at(0.76),
    to: at(0.94),
    startRadius: 0.06,
    endRadius: 0.085,
    sides: plant.isNear ? 6 : 4,
    startColor: [0.2, 0.26, 0.06],
    endColor: mixColors(plant.spec.color, [0.6, 0.56, 0.12], plant.random.next() * 0.5),
    part: Part.core,
    ultraviolet: 0.4,
  });
  if (plant.isNear)
    for (let stamen = 0; stamen < STAMENS_PER_BLOSSOM; stamen++)
      addStamen(plant, out, (stamen / STAMENS_PER_BLOSSOM) * TAU);
}

function addStamen(plant: Plant, out: Point, angle: number) {
  const sideX = Math.cos(angle) * 0.1;
  const sideZ = Math.sin(angle) * 0.1;
  plant.builder.addSpike({
    from: [out[0] * 0.92 + sideX * 0.6, out[1] * 0.92, out[2] * 0.92 + sideZ * 0.6],
    to: [out[0] * 1.02 + sideX * 1.2, out[1] * 1.02 + 0.02, out[2] * 1.02 + sideZ * 1.2],
    startRadius: 0.008,
    endRadius: 0.018,
    sides: 3,
    startColor: [0.4, 0.42, 0.14],
    endColor: plant.spec.pollenColor,
    part: Part.core,
    ultraviolet: 0.5,
  });
}
