import { lerp, TAU } from '../../../../shared/rng.ts';
import { Part, type Point } from './builder.ts';
import { type RGB, scaleColor } from './colors.ts';
import { Detail, type Plant, spiralAngle } from './plant.ts';

const GREY_GREEN: RGB = [0.13, 0.17, 0.1];

/** Height of the ground below the head. */
const ROOT_Y = -34;

/** Ear of flowers. Positions are relative to the centre of the main ear, in world units. */
interface Ear {
  x: number;
  y: number;
  z: number;
  scale: number;
  seed: number;
  detail: number;
}

/** A bush: the ear in the middle holds the nectar, the ones around it are only for the eye. */
export function buildLavender(plant: Plant) {
  const { builder, random } = plant;
  plant.addStem(0.13, 0.11, scaleColor(GREY_GREEN, 0.8), GREY_GREEN);
  addEar(plant, { x: 0, y: 0, z: 0, scale: 1, seed: 0, detail: plant.detail });
  const sideEarCount = plant.byDetail(9, 7, 4);
  for (let i = 0; i < sideEarCount; i++) {
    const angle = spiralAngle(i) + 0.6;
    const distance = 3 + (i % 5) * 1.7;
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    const y = -random.range(6, 14);
    addEar(plant, { x, y, z, scale: 0.78, seed: i, detail: Math.min(Detail.far, plant.detail + 1) });
    builder.addSpike({
      from: [x * 0.25, ROOT_Y, z * 0.25],
      to: [x, y - 3, z],
      startRadius: 0.11,
      endRadius: 0.09,
      sides: 3,
      startColor: scaleColor(GREY_GREEN, 0.6),
      endColor: GREY_GREEN,
      part: Part.petal,
    });
  }
  if (!plant.isFar) addNarrowLeaves(plant);
}

const valueByDetail = (detail: number, near: number, middle: number, far: number) => [near, middle, far][detail]!;

/** Whorls of small flowers above each other. */
function addEar(plant: Plant, ear: Ear) {
  const { random } = plant;
  const { scale } = ear;
  const halfLength = plant.spec.spikeLength / 2;
  const whorlCount = valueByDetail(ear.detail, 13, 7, 3);
  const flowersPerWhorl = valueByDetail(ear.detail, 8, 5, 3);
  for (let whorl = 0; whorl < whorlCount; whorl++) {
    const t = whorl / (whorlCount - 1);
    const whorlY = ear.y + lerp(-halfLength, halfLength * 0.96, t) * scale;
    const whorlRadius = scale * lerp(0.66, 0.36, t * t) * (whorl === 0 ? 0.7 : 1);
    for (let i = 0; i < flowersPerWhorl; i++) {
      const angle = (i / flowersPerWhorl) * TAU + whorl * 0.93 + ear.seed + random.range(-0.22, 0.22);
      const y = whorlY + random.range(-0.32, 0.32) * scale;
      const radius = whorlRadius * random.range(0.72, 1.14);
      addEarFlower(plant, ear, angle, y, radius);
    }
  }
}

function addEarFlower(plant: Plant, ear: Ear, angle: number, y: number, radius: number) {
  const { random } = plant;
  const { scale, detail } = ear;
  const outX = Math.cos(angle);
  const outZ = Math.sin(angle);
  const isFar = detail === Detail.far;
  const tip: Point = [ear.x + outX * radius * 1.75, y + (isFar ? 1.6 : 0.85) * scale, ear.z + outZ * radius * 1.75];
  const brightness = random.range(0.8, 1.15);
  plant.builder.addSpike({
    from: [ear.x + outX * radius * 0.45, y, ear.z + outZ * radius * 0.45],
    to: tip,
    startRadius: 0.16 * scale * (isFar ? 2 : 1),
    endRadius: 0.25 * scale * valueByDetail(detail, 1, 1.35, 1.6),
    sides: detail === Detail.near ? 5 : 3,
    startColor: [0.11, 0.085, 0.17],
    endColor: scaleColor([0.34, 0.19, 0.6], brightness),
    part: Part.petal,
    ultraviolet: 0.35,
  });
  if (detail === Detail.near && random.chance(0.6)) addLips(plant, tip, outX, outZ, brightness);
}

/** The two open lips of a flower, a triangle each. */
function addLips(plant: Plant, [x, y, z]: Point, outX: number, outZ: number, brightness: number) {
  const { builder } = plant;
  const rootColor = scaleColor([0.36, 0.18, 0.7], brightness);
  const tipColor = scaleColor([0.52, 0.34, 0.92], brightness);
  for (const side of [-1, 1]) {
    const sideX = -outZ * side;
    const sideZ = outX * side;
    const root = builder.addVertex({
      position: [x, y, z],
      color: rootColor,
      part: Part.petal,
      ultraviolet: 0.6,
      translucency: 0.6,
    });
    const tip = { color: tipColor, part: Part.petal, ultraviolet: 0.9, translucency: 0.6 };
    builder.addVertex({
      ...tip,
      position: [x + outX * 0.22 + sideX * 0.24, y + 0.2, z + outZ * 0.22 + sideZ * 0.24],
    });
    builder.addVertex({
      ...tip,
      position: [x + outX * 0.42 + sideX * 0.07, y + 0.12, z + outZ * 0.42 + sideZ * 0.07],
    });
    builder.addTriangle(root, root + 1, root + 2);
  }
}

/** Narrow leaves at the foot of the bush. */
function addNarrowLeaves(plant: Plant) {
  const { builder, random } = plant;
  const leafCount = plant.isNear ? 26 : 12;
  for (let i = 0; i < leafCount; i++) {
    const angle = spiralAngle(i);
    const distance = random.range(1.5, 6.5);
    const length = random.range(5, 9);
    const rootY = -random.range(26, 34);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    builder.addSurface({
      columns: 1,
      rows: 2,
      point: (u, v) => {
        const out = distance + v * length * 0.45;
        const profile = Math.sin(Math.PI * (v * 0.85 + 0.1));
        return [
          cos * out - sin * (u - 0.5) * 0.7 * profile,
          rootY + v * length,
          sin * out + cos * (u - 0.5) * 0.7 * profile,
        ];
      },
      color: (_u, v) => scaleColor(GREY_GREEN, 0.6 + 0.6 * v),
      part: Part.petal,
      translucency: 0.5,
      fold: () => 0,
      ultraviolet: () => 0,
    });
  }
}
