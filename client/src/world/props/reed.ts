// The reeds in the pond: a stalk, some with a brown head, and long leaves that hang over at their tips.
import { Rng, smoothStep, TAU } from '../../../../shared/rng.ts';
import { POND, type Reed } from '../../../../shared/world.ts';
import type { MeshDetail } from './detail.ts';
import { Material } from './material.ts';
import type { SolidBuilder, Vec3 } from './mesh-builder.ts';
import { addTurnedBody, type Profile } from './shapes.ts';

/** Radius of the stalk at the root and at the tip. It follows the solid body, see shared/world/reeds.ts. */
const STALK_RADIUS = { foot: 0.6, tip: 0.2 } as const;
/** Parts of a reed, as the tint of a vertex: the shader paints by it. */
const Part = { green: 0, head: 1 } as const;

const LEAF = { count: [3, 5], length: [52, 92], halfWidth: [0.5, 0.78], start: [0.05, 0.16], bend: [0.25, 1] } as const;
/** Leaves begin this far below the water. */
const LEAF_ROOT = 7;
/** Some leaves are broken and hang down from there. */
const BROKEN = { share: 0.16, at: [0.5, 0.78], turn: 2 } as const;
/** Sideways movement of a tip in the wind, as a share of the length. */
const SWAY = 0.03;
/** The extra value of a vertex is its share of the way to the tip of the leaf, and at least this: 0 is no leaf. */
const MIN_LEAF_SHARE = 0.01;

export function addReed(builder: SolidBuilder, reed: Reed, seed: number, detail: MeshDetail) {
  const random = new Rng(Math.floor(seed * 99_999) + 11);
  const root: Vec3 = [reed.ax, reed.ay, reed.az];
  const length = Math.hypot(reed.bx - reed.ax, reed.by - reed.ay, reed.bz - reed.az);
  const axis: Vec3 = [(reed.bx - reed.ax) / length, (reed.by - reed.ay) / length, (reed.bz - reed.az) / length];
  addStalk(builder, { root, axis, length, seed, detail });
  if (reed.headRadius > 0) addHead(builder, reed, { root, axis, length, seed, detail });

  const isDetailed = detail.density >= 1;
  const count = Math.round(random.range(...LEAF.count)) - (isDetailed ? 0 : 1);
  const firstAngle = random.range(0, TAU);
  // where the axis leaves the water
  const emerges = (POND.level - LEAF_ROOT - reed.ay) / axis[1];
  const from: Vec3 = [root[0] + axis[0] * emerges, POND.level - LEAF_ROOT, root[2] + axis[2] * emerges];
  for (let i = 0; i < count; i++) {
    const angle = firstAngle + (i / count) * TAU + random.range(-0.4, 0.4);
    addLeaf(builder, from, angle, random, seed, isDetailed);
  }
}

interface Stem {
  root: Vec3;
  axis: Vec3;
  length: number;
  seed: number;
  detail: MeshDetail;
}

function addStalk(builder: SolidBuilder, { root, axis, length, seed, detail }: Stem) {
  const { foot, tip } = STALK_RADIUS;
  addTurnedBody(builder, {
    origin: root,
    axis,
    profile: [
      [0, foot],
      [length * 0.5, (foot + tip) / 2],
      [length - 0.3, tip],
      [length, 0.02],
    ],
    sides: detail.sides(9),
    material: Material.reed,
    seed,
    tint: Part.green,
  });
}

function addHead(builder: SolidBuilder, { headFrom, headTo, headRadius }: Reed, stem: Stem) {
  const { root, axis, length, seed, detail } = stem;
  const from = headFrom * length;
  const to = headTo * length;
  const profile: Profile = [
    [from, 0.2],
    [from + headRadius * 0.12, headRadius * 0.62],
    [from + headRadius * 0.55, headRadius * 0.94],
    [from + headRadius * 1.1, headRadius],
    [to - headRadius * 1.1, headRadius * 0.97],
    [to - headRadius * 0.45, headRadius * 0.86],
    [to - headRadius * 0.08, headRadius * 0.5],
    [to, 0.18],
  ];
  addTurnedBody(builder, {
    origin: root,
    axis,
    profile,
    sides: detail.sides(16),
    material: Material.reed,
    seed,
    tint: Part.head,
  });
}

/** A long blade with a fold along its middle. It is drawn from both sides. */
function addLeaf(
  builder: SolidBuilder,
  [rootX, rootY, rootZ]: Vec3,
  angle: number,
  random: Rng,
  seed: number,
  isDetailed: boolean,
) {
  const columns = isDetailed ? 2 : 1;
  const rows = isDetailed ? 11 : 6;
  const length = random.range(...LEAF.length);
  const halfWidth = random.range(...LEAF.halfWidth);
  const start = random.range(...LEAF.start);
  const bend = random.range(...LEAF.bend);
  const brokenAt = random.chance(BROKEN.share) ? random.range(...BROKEN.at) : 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  // middle line of the leaf: [away from the stalk, height], and its angle from the vertical
  const path: [out: number, up: number, lean: number][] = [[STALK_RADIUS.foot * 0.9, 0, start]];
  for (let row = 1; row <= rows; row++) {
    const share = (row - 0.5) / rows;
    const lean = start + bend * share ** 2.6 + BROKEN.turn * smoothStep(brokenAt, brokenAt + 0.06, share);
    const [out, up] = path[row - 1]!;
    path.push([out + (Math.sin(lean) * length) / rows, up + (Math.cos(lean) * length) / rows, lean]);
  }

  for (const isBack of [false, true]) {
    const vertexAt = (column: number, row: number) => {
      const share = row / rows;
      const across = (column / columns) * 2 - 1;
      const [out, up, lean] = path[row]!;
      const width = halfWidth * (0.55 + 0.45 * smoothStep(0, 0.25, share)) * (1 - share ** 3) + 0.03;
      // the edges stand higher than the middle
      const fold = Math.abs(across) * width * 0.35;
      const distance = out + Math.cos(lean) * -fold;
      const sideways = across * width;
      const facing = isBack ? -1 : 1;
      // the upper side looks to the stalk
      const towards = -Math.cos(lean);
      const tilt = -across * 0.55;
      return builder.addVertex({
        position: [
          rootX + cos * distance - sin * sideways,
          rootY + up + Math.sin(lean) * fold,
          rootZ + sin * distance + cos * sideways,
        ],
        normal: [
          (cos * towards - sin * tilt) * facing,
          Math.sin(lean) * facing + 1e-4,
          (sin * towards + cos * tilt) * facing,
        ],
        openness: 1,
        pattern: [across, up, SWAY * length * share * share],
        material: Material.reed,
        seed: (seed * 7.3 + angle) % 1,
        tint: Part.green,
        extra: Math.max(MIN_LEAF_SHARE, share),
      });
    };
    builder.addGrid(columns, rows, vertexAt, isBack);
  }
}
