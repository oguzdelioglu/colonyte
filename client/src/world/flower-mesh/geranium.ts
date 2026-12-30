import { clamp, smoothStep, TAU } from '../../../../shared/rng.ts';
import { Part, type Point } from './builder.ts';
import { GREEN, mixColors, scaleColor } from './colors.ts';
import { type HeadFrame, headFrame, type Plant, spiralAngle } from './plant.ts';

const PETALS_PER_BLOSSOM = 5;
const LEAF_COUNT = 4;

/** Loose ball of blossoms with five petals each. */
export function buildGeranium(plant: Plant) {
  const { random } = plant;
  plant.addStem(0.2, 0.16, GREEN, [0.12, 0.17, 0.05]);
  if (plant.isFar) {
    addFarHead(plant);
    return;
  }
  const blossomCount = plant.isNear ? 34 : 20;
  for (let i = 0; i < blossomCount; i++) {
    const distance = random.range(0.7, 0.9);
    const y = 1 - (1.72 * (i + 0.5)) / blossomCount;
    const ringRadius = Math.sqrt(Math.max(0, 1 - y * y));
    const angle = spiralAngle(i);
    const out: Point = [Math.cos(angle) * ringRadius, y * 0.9, Math.sin(angle) * ringRadius];
    addBlossom(plant, headFrame(out, 0.88), distance);
  }
  for (let i = 0; i < LEAF_COUNT; i++)
    plant.addLeaf({
      stemPosition: 0.25 + i * 0.12,
      angle: i * 1.9,
      length: 0.24,
      width: 0.12,
      rise: 0.08,
      droop: 0.06,
      color: [0.06, 0.12, 0.03],
      shape: 0.5,
    });
}

function addFarHead(plant: Plant) {
  plant.builder.addBall({
    center: [0, 0, 0],
    radii: [0.95, 0.85, 0.95],
    columns: 7,
    rows: 5,
    color: (u, v) => scaleColor(plant.spec.color, 0.65 + 0.5 * ((u * 7 + v * 3.3) % 1)),
    part: Part.petal,
    ultraviolet: 0.8,
  });
}

/** distance: from the centre of the head to the blossom */
function addBlossom(plant: Plant, frame: HeadFrame, distance: number) {
  const { builder } = plant;
  const { out } = frame;
  const center: Point = [out[0] * distance, out[1] * distance, out[2] * distance];
  const turn = plant.random.range(0, 1);
  builder.addSpike({
    from: [out[0] * 0.1, out[1] * 0.1 - 0.05, out[2] * 0.1],
    to: center,
    startRadius: 0.018,
    endRadius: 0.03,
    sides: 3,
    startColor: GREEN,
    endColor: [0.2, 0.12, 0.05],
    part: Part.green,
  });
  // blossoms deeper in the head are darker
  const brightness = 0.5 + 0.55 * smoothStep(0.7, 0.9, distance);
  for (let petal = 0; petal < PETALS_PER_BLOSSOM; petal++)
    addPetal(plant, frame, center, (petal / PETALS_PER_BLOSSOM) * TAU + turn, brightness);
  if (!plant.isNear) return;
  const alongAxis = (offset: number): Point => [
    center[0] + out[0] * offset,
    center[1] + out[1] * offset,
    center[2] + out[2] * offset,
  ];
  builder.addSpike({
    from: alongAxis(0.04),
    to: alongAxis(0.13),
    startRadius: 0.02,
    endRadius: 0.026,
    sides: 4,
    startColor: [0.6, 0.2, 0.1],
    endColor: [0.75, 0.42, 0.12],
    part: Part.core,
  });
}

function addPetal(plant: Plant, { out, side, up }: HeadFrame, center: Point, angle: number, brightness: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const along: Point = [side[0] * cos + up[0] * sin, side[1] * cos + up[1] * sin, side[2] * cos + up[2] * sin];
  const across: Point = [-side[0] * sin + up[0] * cos, -side[1] * sin + up[1] * cos, -side[2] * sin + up[2] * cos];
  plant.builder.addSurface({
    columns: 2,
    rows: plant.isNear ? 3 : 1,
    point: (u, v): Point => {
      const length = v * 0.33;
      const sideways = (u * 2 - 1) * 0.135 * Math.sin(Math.PI * clamp(v * 0.72 + 0.12)) ** 0.8;
      const height = 0.05 + 0.1 * v - 0.12 * v * v;
      return [
        center[0] + along[0] * length + across[0] * sideways + out[0] * height,
        center[1] + along[1] * length + across[1] * sideways + out[1] * height,
        center[2] + along[2] * length + across[2] * sideways + out[2] * height,
      ];
    },
    color: (u, v) =>
      scaleColor(
        mixColors([0.5, 0.12, 0.15], plant.spec.color, smoothStep(0, 0.3, v)),
        brightness * (0.86 + 0.2 * Math.cos((u - 0.5) * 9)),
      ),
    part: Part.petal,
    translucency: 0.75,
    fold: () => 0,
    ultraviolet: (_u, v) => v,
  });
}
