import { clamp, lerp, smoothStep } from '../../../../shared/rng.ts';
import { Part, type Point } from './builder.ts';
import { GREEN, mixColors, scaleColor } from './colors.ts';
import { type HeadFrame, headFrame, type Plant, spiralAngle } from './plant.ts';

/** Ball of many small tubes; the lower ones are withered and hang down. */
export function buildClover(plant: Plant) {
  const { builder, random } = plant;
  plant.addStem(0.1, 0.085, GREEN, [0.1, 0.15, 0.04]);
  if (plant.isFar) {
    addFarHead(plant);
    return;
  }
  builder.addBall({
    center: [0, 0, 0],
    radii: [0.56, 0.5, 0.56],
    columns: 8,
    rows: 5,
    color: () => [0.22, 0.2, 0.09],
    part: Part.green,
  });
  const floretCount = plant.isNear ? 74 : 34;
  for (let i = 0; i < floretCount; i++) {
    const y = 1 - (2 * (i + 0.5)) / floretCount;
    const ringRadius = Math.sqrt(1 - y * y);
    const angle = spiralAngle(i) + random.range(-0.1, 0.1);
    const withered = smoothStep(-0.1, -0.8, y);
    const x = Math.cos(angle) * ringRadius;
    const height = y * 0.9 - withered * 0.12;
    const z = Math.sin(angle) * ringRadius;
    const length = Math.hypot(x, height, z);
    addFloret(plant, headFrame([x / length, height / length, z / length], 0.95), withered);
  }
}

function addFarHead(plant: Plant) {
  plant.builder.addBall({
    center: [0, 0, 0],
    radii: [0.95, 0.88, 0.95],
    columns: 7,
    rows: 5,
    color: (u, v) => {
      const pattern = 0.75 + 0.35 * ((u * 7 + v * 5) % 1);
      return scaleColor(mixColors([0.8, 0.74, 0.74], [0.5, 0.36, 0.3], smoothStep(0.45, 1, v)), pattern);
    },
    part: Part.petal,
    ultraviolet: 0.8,
  });
}

function addFloret(plant: Plant, { out, side, up }: HeadFrame, withered: number) {
  const { random } = plant;
  const length = random.range(0.92, 1.03);
  const width = plant.isNear ? 0.115 : 0.17;
  const tipColor = mixColors([0.86, 0.81, 0.8], [0.52, 0.34, 0.24], withered * random.range(0.5, 1));
  const rootColor = mixColors([0.5, 0.46, 0.24], [0.62, 0.3, 0.33], random.range(0.2, 0.9));
  plant.builder.addSurface({
    columns: 2,
    rows: plant.isNear ? 3 : 1,
    point: (u, v): Point => {
      const across = u * 2 - 1;
      const radius = lerp(0.42, length, v);
      const sideways = across * width * (0.55 + 0.75 * Math.sin(Math.PI * clamp(v * 0.8 + 0.12)));
      const lift = -Math.abs(across) * 0.075 + 0.1 * v * v - withered * 0.16 * v * v;
      return [
        out[0] * radius + side[0] * sideways + up[0] * lift,
        out[1] * radius + side[1] * sideways + up[1] * lift,
        out[2] * radius + side[2] * sideways + up[2] * lift,
      ];
    },
    color: (_u, v) => mixColors(rootColor, tipColor, smoothStep(0.05, 0.7, v)),
    part: Part.petal,
    translucency: 0.6,
    fold: () => 0,
    ultraviolet: (_u, v) => v,
  });
}
