// Meshes of the single bodies in the world data: stones, fallen logs, garden, mushrooms, pond, hornet comb.
import { lerp, rand, smoothStep, TAU, valueNoise } from '../../../../shared/rng.ts';
import type { DrawMeasures, Prim, Reed, World } from '../../../../shared/world.ts';
import { addBracketFungus } from './bracket-fungus.ts';
import type { MeshDetail } from './detail.ts';
import type { BuilderAt } from './forest.ts';
import { Material } from './material.ts';
import type { SolidBuilder, Vec3 } from './mesh-builder.ts';
import { addReed } from './reed.ts';
import { addEllipsoid, addRoundedBox, addTurnedBody, Grain, type Profile, UP } from './shapes.ts';
import { addLilyBlossom, addLilyLeaf, type WaterLily } from './water-lily.ts';

/** A body of the world data and what is needed to build its mesh. */
interface Job {
  builder: SolidBuilder;
  prim: Prim;
  /** measures; the names depend on the type */
  shape: DrawMeasures;
  /** 0..1, the same in every game */
  seed: number;
  world: World;
  detail: MeshDetail;
}

/** Shape with a centre. */
interface Centered extends DrawMeasures {
  cx: number;
  cy: number;
  cz: number;
}
interface Stone extends Centered {
  rx: number;
  ry: number;
  rz: number;
  yaw: number;
}
interface Block extends Centered {
  hx: number;
  hy: number;
  hz: number;
  yaw: number;
}
/** Log from a to b with the radius at both ends. */
interface Capsule extends DrawMeasures {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  ra: number;
  rb: number;
}
/** R: radius, hh: half height */
interface Cylinder extends Centered {
  R: number;
  hh: number;
  seed: number;
}
interface Bath extends Centered {
  R: number;
}
/** r: radius of the cap, h: height */
interface MushroomStem extends Centered {
  r: number;
  h: number;
}
interface MushroomCap extends Centered {
  r: number;
  seed: number;
}
interface Pedicel extends DrawMeasures {
  cx: number;
  cz: number;
  y0: number;
  y1: number;
  r: number;
}
interface Fungus extends DrawMeasures {
  n: Vec3;
}

/** Stones wider than this get more triangles. */
const LARGE_STONE = 16;

/** Planks higher above the ground than this are painted: the fence, but not the raised beds. */
const PAINTED_PLANK_HEIGHT = 14;

/** The mushrooms of the forest, behind this x, are red; those around the hive are not. */
const RED_MUSHROOMS_X = 400;

const centerOf = (shape: Centered): Vec3 => [shape.cx, shape.cy, shape.cz];

function addStone({ builder, shape, seed, world, detail }: Job) {
  const stone = shape as Stone;
  const isLarge = stone.rx > LARGE_STONE;
  addEllipsoid(builder, {
    center: centerOf(stone),
    radii: [stone.rx, stone.ry, stone.rz],
    yaw: stone.yaw,
    columns: detail.sides(isLarge ? 34 : 22),
    rows: detail.sides(isLarge ? 20 : 13),
    material: Material.stone,
    seed,
    roughness: 0.05,
    patternY: world.height(stone.cx, stone.cz),
  });
}

function addFallenLog({ builder, prim, shape, seed, detail }: Job) {
  const { ax, ay, az, bx, by, bz, ra: startRadius, rb: endRadius } = shape as Capsule;
  const length = Math.hypot(bx - ax, by - ay, bz - az);
  const profile: Profile = [
    [-startRadius, 0.05],
    [-startRadius * 0.86, startRadius * 0.5],
    [-startRadius * 0.5, startRadius * 0.86],
  ];
  for (let position = 0; position <= length; position += 3.5)
    profile.push([position, lerp(startRadius, endRadius, position / length)]);
  profile.push(
    [length + endRadius * 0.5, endRadius * 0.86],
    [length + endRadius * 0.86, endRadius * 0.5],
    [length + endRadius, 0.05],
  );
  addTurnedBody(builder, {
    origin: [ax, ay, az],
    axis: [(bx - ax) / length, (by - ay) / length, (bz - az) / length],
    profile,
    sides: detail.sides(26),
    material: Material.log,
    seed,
    // thin branches are smooth
    relief: (angle, position, radius) =>
      0.4 * smoothStep(0.5, 0.9, valueNoise(((angle / TAU) * 14) % 14, position / 9, prim.id)) * (radius > 3 ? 1 : 0),
  });
}

/** The grain runs along the longest side. */
function plankGrain({ hx, hy, hz }: Block): number {
  if (hy > hx && hy > hz) return Grain.y;
  return hz > hx ? Grain.z : Grain.x;
}

function addPlank({ builder, shape, seed, world }: Job) {
  const plank = shape as Block;
  const isPainted = plank.cy - world.height(plank.cx, plank.cz) > PAINTED_PLANK_HEIGHT;
  addRoundedBox(builder, {
    center: centerOf(plank),
    halfSize: [plank.hx, plank.hy, plank.hz],
    round: Math.min(0.8, plank.hy * 0.4, plank.hx * 0.4, plank.hz * 0.4),
    yaw: plank.yaw,
    material: Material.plank,
    seed,
    tint: isPainted ? 0.55 : 0,
    segments: 2,
    grain: plankGrain(plank),
  });
}

function addSoil({ builder, shape, seed }: Job) {
  const soil = shape as Block;
  addRoundedBox(builder, {
    center: centerOf(soil),
    halfSize: [soil.hx, soil.hy, soil.hz],
    round: 1,
    material: Material.soil,
    seed,
    segments: 12,
    openness: 0.9,
    relief: (_x, y) => (y > 0 ? -0.12 : 0),
  });
}

/** Flower pot with a rim, and the soil in it. */
function addPot({ builder, shape, detail }: Job) {
  const pot = shape as Cylinder;
  const { R: radius, hh: halfHeight, seed } = pot;
  const origin = centerOf(pot);
  addTurnedBody(builder, {
    origin,
    axis: UP,
    profile: [
      [-halfHeight, 0.1],
      [-halfHeight, radius * 0.9],
      [-halfHeight + 1.2, radius - 0.25],
      [halfHeight * 0.55, radius - 0.1],
      [halfHeight * 0.58, radius],
      [halfHeight - 1.3, radius],
      [halfHeight - 0.35, radius - 0.5],
      [halfHeight, radius - 1.6],
      [halfHeight - 0.5, radius - 2.4],
    ],
    sides: detail.sides(48),
    material: Material.clay,
    seed,
  });
  addTurnedBody(builder, {
    origin,
    axis: UP,
    profile: [
      [halfHeight - 0.5, radius - 2.4],
      [halfHeight - 0.28, radius * 0.6],
      [halfHeight - 0.2, 0.05],
    ],
    sides: detail.sides(24),
    material: Material.soil,
    seed,
    hasFlatPattern: true,
  });
}

function addBathStem({ builder, shape, detail }: Job) {
  const stem = shape as Cylinder;
  const { R: radius, hh: halfHeight } = stem;
  addTurnedBody(builder, {
    origin: centerOf(stem),
    axis: UP,
    profile: [
      [-halfHeight, radius + 1],
      [-halfHeight + 5, radius + 0.6],
      [-halfHeight + 6, radius],
      [0, radius - 0.4],
      [halfHeight, radius],
    ],
    sides: detail.sides(32),
    material: Material.stone,
    seed: 0.4,
  });
}

const BASIN_RINGS = 8;
const BASIN_HALF_THICKNESS = 1.4;

/** Basin of the bird bath: outside from the middle to the rim, inside back to the middle. */
function addBathBasin({ builder, shape, detail }: Job) {
  const bath = shape as Bath;
  const { R: radius } = bath;
  const bowlHeight = (distance: number) => (0.12 * distance * distance) / radius;
  const profile: Profile = [[-BASIN_HALF_THICKNESS, 0.05]];
  for (let ring = 1; ring <= BASIN_RINGS; ring++) {
    const distance = (radius * ring) / BASIN_RINGS;
    profile.push([bowlHeight(distance) - BASIN_HALF_THICKNESS, distance]);
  }
  profile.push([bowlHeight(radius), radius + 1.4]);
  for (let ring = BASIN_RINGS; ring >= 1; ring--) {
    const distance = (radius * ring) / BASIN_RINGS;
    profile.push([bowlHeight(distance) + BASIN_HALF_THICKNESS, distance]);
  }
  profile.push([BASIN_HALF_THICKNESS, 0.05]);
  addTurnedBody(builder, {
    origin: centerOf(bath),
    axis: UP,
    profile,
    sides: detail.sides(48),
    material: Material.stone,
    seed: 0.7,
  });
}

function addMushroomStem({ builder, shape, seed, detail }: Job) {
  const stem = shape as MushroomStem;
  const { r: capRadius, h: height } = stem;
  addTurnedBody(builder, {
    origin: centerOf(stem),
    axis: UP,
    profile: [
      [-1, capRadius * 0.27],
      [0.6, capRadius * 0.25],
      [height * 0.5, capRadius * 0.2],
      [height * 0.62, capRadius * 0.2],
      [height, capRadius * 0.18],
    ],
    sides: detail.sides(16),
    material: Material.stem,
    seed,
  });
}

function addMushroomCap({ builder, shape, detail }: Job) {
  const cap = shape as MushroomCap;
  const { r: radius, seed } = cap;
  addEllipsoid(builder, {
    center: centerOf(cap),
    radii: [radius, radius * 0.55, radius],
    lowerRadius: radius * 0.17,
    columns: detail.sides(34),
    rows: detail.sides(18),
    material: Material.cap,
    seed,
    tint: cap.cx > RED_MUSHROOMS_X ? 1 : 0,
  });
}

/** Round comb of the hornets. */
function addPaperComb({ builder, prim, seed, detail }: Job) {
  const { x0, x1, y0, y1, z0, z1 } = prim;
  const radius = (x1 - x0) / 2 - 1;
  addTurnedBody(builder, {
    origin: [x0 + (x1 - x0) / 2, (y0 + y1) / 2, z0 + (z1 - z0) / 2],
    axis: UP,
    profile: [
      [-0.8, 0.05],
      [-0.8, radius * 0.5],
      [-0.8, radius],
      [-0.4, radius + 0.7],
      [0.3, radius + 0.75],
      [0.8, radius + 0.1],
      [0.8, radius * 0.5],
      [0.8, 0.05],
    ],
    sides: detail.sides(44),
    material: Material.paper,
    seed,
    hasFlatPattern: true,
    extra: (x1 - x0) / 60,
  });
}

/** Stalk between two paper combs, wide at both ends. */
function addPedicel({ builder, prim, shape, seed, detail }: Job) {
  const { cx, cz, y0, y1, r: radius } = shape as Pedicel;
  const length = y1 - y0;
  addTurnedBody(builder, {
    origin: [cx, y0, cz],
    axis: UP,
    profile: [
      [0, radius * 2.6],
      [0.35, radius * 1.9],
      [1, radius * 1.3],
      [length * 0.3, radius],
      [length * 0.7, radius],
      [length - 1, radius * 1.3],
      [length - 0.35, radius * 1.9],
      [length, radius * 2.6],
    ],
    sides: detail.sides(16),
    material: Material.paper,
    seed,
    relief: (angle, position) => 0.18 * valueNoise(Math.abs(((angle / TAU) * 8) % 8), position * 1.3, prim.id),
  });
}

/** Types without an entry here (flowers, wax combs, …) are drawn elsewhere. */
const SHAPE_BUILDERS: Partial<Record<string, (job: Job) => void>> = {
  stone: addStone,
  capsule: addFallenLog,
  plank: addPlank,
  soil: addSoil,
  pot: addPot,
  bathstem: addBathStem,
  bath: addBathBasin,
  shroomstem: addMushroomStem,
  shroomcap: addMushroomCap,
  lily: ({ builder, shape, detail }) => addLilyLeaf(builder, shape as DrawMeasures & WaterLily, detail),
  lotus: ({ builder, shape, detail }) => addLilyBlossom(builder, shape as DrawMeasures & WaterLily, detail),
  reed: ({ builder, shape, seed, detail }) => addReed(builder, shape as DrawMeasures & Reed, seed, detail),
  paper: addPaperComb,
  pedicel: addPedicel,
  fungus: ({ builder, prim, shape, seed, world, detail }) =>
    addBracketFungus(builder, prim, (shape as Fungus).n, seed, world, detail),
};

export function addObjects(world: World, detail: MeshDetail, builderAt: BuilderAt) {
  for (const prim of world.prims) {
    const shape = prim.draw;
    if (!shape || shape.type === 'limb') continue;
    const x = shape.cx ?? (prim.x0 + prim.x1) / 2;
    const z = shape.cz ?? (prim.z0 + prim.z1) / 2;
    // asked for every body, also for those without a mesh: it fixes the order in which the parts are drawn
    const builder = builderAt(x, z);
    SHAPE_BUILDERS[shape.type]?.({ builder, prim, shape, seed: rand(prim.id, 3, 1), world, detail });
  }
}
