import { lerp, TAU } from '../../../../shared/rng.ts';
import { Part } from './builder.ts';
import { GREEN, mixColors, scaleColor } from './colors.ts';
import { type Plant, spiralAngle } from './plant.ts';

const LEAF_COUNT = 6;

/** Many narrow petals that stand close together, and a rosette of leaves on the ground. */
export function buildDandelion(plant: Plant) {
  plant.addStem(0.17, 0.15, [0.13, 0.14, 0.05], [0.15, 0.17, 0.06]);
  addPetals(plant);
  plant.builder.addBall({
    center: [0, -0.06, 0],
    radii: [0.3, 0.3, 0.3],
    columns: 8,
    rows: 3,
    color: () => GREEN,
    part: Part.green,
    top: 0.45,
  });
  if (plant.isFar) return;
  for (let i = 0; i < LEAF_COUNT; i++)
    plant.addLeaf({
      stemPosition: 0.01,
      angle: i * 1.05 + 0.3,
      length: 0.62,
      width: 0.075,
      rise: 0.18,
      droop: 0.2,
      color: [0.065, 0.13, 0.025],
      shape: 1.5,
    });
}

/** Height of the head at a distance from its centre: a dome that runs out into a flat edge. */
function headHeight(plant: Plant, radius: number): number {
  const { domeRadius, curvature } = plant.spec;
  const domeHeight = radius < domeRadius ? domeRadius * 0.62 * Math.sqrt(1 - (radius / domeRadius) ** 2) : -1;
  return Math.max(domeHeight, curvature * radius * radius + 0.03);
}

function addPetals(plant: Plant) {
  const { random, isNear } = plant;
  const petalCount = plant.byDetail(210, 60, 14);
  const width = plant.byDetail(0.034, 0.075, 0.26);
  for (let i = 0; i < petalCount; i++) {
    // from the centre (0) to the edge of the head (1)
    const share = Math.sqrt((i + 0.5) / petalCount);
    const end = 0.12 + 0.88 * share;
    const tipHeight = headHeight(plant, end) + (isNear ? random.range(-0.03, 0.04) : 0);
    const rootHeight = 0.02 * (1 - share);
    const brightness = 0.86 + 0.22 * ((i * 0.37) % 1);
    plant.addPetal({
      angle: spiralAngle(i),
      start: end * 0.25,
      end,
      halfWidth: (v) => width * (0.6 + 0.4 * v),
      height: (_radius, u, v) =>
        lerp(rootHeight, tipHeight, v ** 0.75) +
        0.04 * Math.sin(v * Math.PI) * share +
        (isNear ? 0.012 * Math.abs(u * 2 - 1) : 0),
      color: (u, v) => {
        const groove = isNear ? 0.88 + 0.12 * Math.cos((u - 0.5) * TAU * 2) : 1;
        return scaleColor(mixColors([0.72, 0.28, 0.004], plant.spec.color, v), brightness * groove);
      },
      columns: isNear ? 2 : 1,
      rows: isNear ? 4 : 1,
      translucency: 0.7,
      ultraviolet: (v) => 0.2 + 0.8 * v * share,
      twist: 0.01,
    });
  }
}
