// Plants the flowers: meadows, rows of lavender, sunflowers, the pots in the garden and ivy on old trunks.
import { WORLD_HALF } from '../constants.ts';
import { type Rng, rand, TAU } from '../rng.ts';
import type { World } from '../world.ts';
import { FLOWERS, type Flower, Species } from './flowers.ts';
import { distanceTo, GARDEN, HIVE, POND } from './landmarks.ts';
import { capsule, dish, ellipsoid } from './sdf.ts';
import { Hit, Surface } from './surfaces.ts';
import { oakRadius, treeRadius } from './trees.ts';

/** Third number of the hash that gives every flower its seed. */
const FLOWER_SEED = 77;
/** `ref` of the stem of a sunflower, which is the only stem that is solid. */
const STEM_REF = 900;
/** No flower grows closer than this to the edge of the world. */
const EDGE_MARGIN = 80;

/** A round field of one species. */
interface Patch {
  species: number;
  x: number;
  z: number;
  radius: number;
  count: number;
  /** Free space around a flower. */
  gap: number;
  /** Flowers that stand together in a clump. */
  clump: number;
}
const patch = (
  species: number,
  x: number,
  z: number,
  radius: number,
  count: number,
  gap: number,
  clump = 1,
): Patch => ({ species, x, z, radius, count, gap, clump });

const MEADOWS: Patch[] = [
  patch(Species.clover, 0, -230, 390, 900, 4.6, 7),
  patch(Species.clover, -520, 760, 280, 260, 5, 6),
  patch(Species.clover, 480, 1300, 240, 160, 5, 6),
  patch(Species.dandelion, 60, -330, 480, 260, 7, 3),
  patch(Species.dandelion, 330, 420, 560, 170, 7, 3),
  patch(Species.dandelion, -900, -700, 420, 120, 7, 3),
  patch(Species.crocus, 30, -480, 320, 260, 5, 6),
  patch(Species.crocus, -420, -150, 360, 130, 5, 5),
  patch(Species.daisy, 330, 560, 310, 420, 9, 5),
  patch(Species.daisy, -330, -80, 350, 150, 9, 4),
  patch(Species.daisy, 180, -420, 300, 60, 10, 3),
  patch(Species.poppy, 720, -160, 350, 420, 10, 5),
  patch(Species.poppy, 250, 80, 280, 80, 11, 3),
  patch(Species.poppy, -1150, 500, 260, 90, 11, 4),
];
const SUNFLOWERS: Patch[] = [
  patch(Species.sunflower, -240, 1250, 300, 56, 34),
  patch(Species.sunflower, GARDEN.x + 90, GARDEN.z + 190, 90, 6, 34),
];

/** Every step uses the same sequence of random numbers, so the order matters. */
export function plantFlowers(world: World, random: Rng) {
  for (const meadow of MEADOWS) plantPatch(world, meadow, random);
  plantLavender(world, random);
  for (const field of SUNFLOWERS) plantPatch(world, field, random);
  plantPots(world, random);
  plantIvy(world, random);
}

// ---- places ----

const scratch = new Hit();

/** True where a flower has enough space and stands on dry ground. */
function isFree(world: World, x: number, z: number, gap: number): boolean {
  world.nearest(x, world.height(x, z) + 2, z, scratch);
  if (scratch.prim >= 0 && scratch.d < gap) return false;
  for (const other of world.flowers) {
    const isNear = Math.abs(other.rootX - x) < gap * 4;
    if (isNear && Math.hypot(other.rootX - x, other.rootZ - z) < gap + other.radius * 0.8) return false;
  }
  return world.height(x, z) > POND.level + 2 || distanceTo(POND, x, z) > 420;
}

function plantPatch(world: World, { species, x, z, radius, count, gap, clump }: Patch, random: Rng) {
  const maxAttempts = count * 9;
  const limit = WORLD_HALF - EDGE_MARGIN;
  let planted = 0;
  for (let attempt = 0; planted < count && attempt < maxAttempts; attempt++) {
    const angle = random.range(0, TAU);
    const distance = radius * random.next() ** 0.62;
    const clumpX = x + Math.cos(angle) * distance;
    const clumpZ = z + Math.sin(angle) * distance;
    for (let i = 0; i < clump && planted < count; i++) {
      const px = clumpX + (i ? random.range(-1, 1) * gap * 3.2 : 0);
      const pz = clumpZ + (i ? random.range(-1, 1) * gap * 3.2 : 0);
      if (Math.abs(px) > limit || Math.abs(pz) > limit || !isFree(world, px, pz, gap)) continue;
      addFlower(world, species, px, pz, random);
      planted++;
    }
  }
}

/** Eleven parallel rows, slightly turned. */
function plantLavender(world: World, random: Rng) {
  for (let row = -5; row <= 5; row++) {
    for (let i = -21; i <= 21; i++) {
      const along = i * 16 + random.range(-4, 4);
      const across = row * 58 + random.range(-7, 7);
      const x = -780 + along * 0.94 - across * 0.34;
      const z = 280 + along * 0.34 + across * 0.94;
      if (Math.hypot(along, across) > 350 || random.chance(0.08) || !isFree(world, x, z, 5)) continue;
      addFlower(world, Species.lavender, x, z, random);
    }
  }
}

/** Geraniums in the pots of the garden. */
function plantPots(world: World, random: Rng) {
  const perPot = 5;
  for (const pot of world.prims.filter((prim) => prim.tag === Surface.pot)) {
    const { cx, cy, cz, R, hh } = pot.draw!;
    for (let i = 0; i < perPot; i++) {
      const angle = (i / perPot) * TAU + random.range(-0.3, 0.3);
      const distance = R * random.range(0.25, 0.72);
      const x = cx + Math.cos(angle) * distance;
      const z = cz + Math.sin(angle) * distance;
      addFlower(world, Species.geranium, x, z, random, cy + hh - 0.5);
    }
  }
}

// ---- flowers ----

/** @param rootY height of the root, by default the ground */
function addFlower(world: World, species: number, x: number, z: number, random: Rng, rootY = world.height(x, z)) {
  const spec = FLOWERS[species]!;
  const isSunflower = species === Species.sunflower;
  const height = random.range(spec.heightRange[0], spec.heightRange[1]);
  const radius = random.range(spec.radiusRange[0], spec.radiusRange[1]);
  // Sunflowers all face roughly the same way.
  const direction = isSunflower ? random.range(-0.5, 0.5) : random.range(0, TAU);
  const tilt = spec.tilt * (isSunflower ? random.range(0.8, 1.15) : random.range(0.2, 1));
  const nx = Math.sin(tilt) * Math.cos(direction);
  const nz = Math.sin(tilt) * Math.sin(direction);
  const ny = Math.cos(tilt);
  const lean = height * 0.13;
  const id = world.flowers.length;
  const flower: Flower = {
    id,
    species,
    rootX: x,
    rootY,
    rootZ: z,
    x: x + nx * lean,
    y: rootY + height,
    z: z + nz * lean,
    nx,
    ny,
    nz,
    radius,
    seed: rand(id, species, FLOWER_SEED),
    zone: world.zone(x, z),
  };
  world.flowers.push(flower);
  if (spec.shape === 'ball') addBallHead(world, flower, 0.9);
  else if (spec.shape === 'spike') addSpikeHead(world, flower);
  else addDishHead(world, flower);
  if (isSunflower) addStem(world, flower);
}

/** @param flattening vertical radius as a fraction of the horizontal one */
function addBallHead(world: World, { id, x, y, z, radius }: Flower, flattening: number) {
  const measures = { cx: x, cy: y, cz: z, rx: radius, ry: radius * flattening, rz: radius, yaw: 0 };
  world.add(ellipsoid(Surface.flower, id, measures, { type: 'flower' }));
}

function addSpikeHead(world: World, { id, species, x, y, z, nx, ny, nz, radius }: Flower) {
  const half = FLOWERS[species]!.spikeLength / 2 + radius * 0.6;
  const measures = {
    ax: x - nx * half,
    ay: y - ny * half,
    az: z - nz * half,
    bx: x + nx * half,
    by: y + ny * half,
    bz: z + nz * half,
    ra: radius,
    rb: radius * 0.72,
  };
  world.add(capsule(Surface.flower, id, measures, { type: 'flower' }));
}

/** Height of the dome in the middle, as a fraction of its radius. */
function domeHeight(species: number): number {
  if (species === Species.poppy) return 1.1;
  return species === Species.crocus ? 2 : 0.62;
}

function addDishHead(world: World, { id, species, x, y, z, nx, ny, nz, radius }: Flower) {
  const spec = FLOWERS[species]!;
  const halfThickness = species === Species.sunflower ? 0.7 : 0.16;
  const petals = { cx: x, cy: y, cz: z, nx, ny, nz, radius, curve: spec.curvature, halfThickness };
  world.add(dish(Surface.flower, id, petals, { type: 'flower' }));
  if (!spec.domeRadius) return;
  const domeRadius = radius * spec.domeRadius;
  const dome = {
    cx: x + nx * 0.1,
    cy: y + ny * 0.1,
    cz: z + nz * 0.1,
    rx: domeRadius,
    ry: domeRadius * domeHeight(species),
    rz: domeRadius,
    yaw: 0,
  };
  world.add(ellipsoid(Surface.flower, id, dome, { type: 'flower' }));
}

function addStem(world: World, { rootX, rootY, rootZ, x, y, z, nx, ny, nz }: Flower) {
  const measures = {
    ax: rootX,
    ay: rootY,
    az: rootZ,
    bx: x - nx * 2.5,
    by: y - ny * 2.5 - 1.5,
    bz: z - nz * 2.5,
    ra: 1.5,
    rb: 1.05,
  };
  world.add(capsule(Surface.wood, STEM_REF, measures, { type: 'flower' }));
}

// ---- ivy ----

const TREES_WITH_IVY = 7;

/** A trunk with ivy on its sunny side. */
interface IvyTrunk {
  x: number;
  z: number;
  count: number;
  /** Middle of the side that is covered (radians). */
  direction: number;
  maxHeight: number;
  radiusAt: (height: number) => number;
}

function plantIvy(world: World, random: Rng) {
  const hiveTree: IvyTrunk = {
    x: HIVE.x,
    z: HIVE.z,
    count: 26,
    direction: 2.6,
    maxHeight: 60,
    radiusAt: oakRadius,
  };
  const otherTrees = world.trees
    .filter((tree) => !tree.pine)
    .slice(0, TREES_WITH_IVY)
    .map(({ x, z, r, h }): IvyTrunk => {
      return { x, z, count: 11, direction: 1.57, maxHeight: 120, radiusAt: (height) => treeRadius(r, h, height) };
    });
  for (const trunk of [hiveTree, ...otherTrees])
    for (let i = 0; i < trunk.count; i++) addIvyFlower(world, trunk, random);
}

function addIvyFlower(world: World, trunk: IvyTrunk, random: Rng) {
  const angle = trunk.direction + random.range(-0.9, 0.9);
  const height = random.range(8, trunk.maxHeight);
  const ground = world.height(trunk.x, trunk.z);
  const trunkRadius = trunk.radiusAt(height);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const x = trunk.x + cos * trunkRadius;
  const z = trunk.z + sin * trunkRadius;
  const radius = random.range(1.6, 2.1);
  const fromTrunk = radius + random.range(1, 2.4);
  const id = world.flowers.length;
  const flower: Flower = {
    id,
    species: Species.ivy,
    rootX: x,
    rootY: ground + height - 1,
    rootZ: z,
    x: x + cos * fromTrunk,
    y: ground + height + 1.4,
    z: z + sin * fromTrunk,
    nx: cos * 0.7,
    ny: 0.71,
    nz: sin * 0.7,
    radius,
    seed: rand(id, Species.ivy, FLOWER_SEED),
    zone: world.zone(x, z),
  };
  world.flowers.push(flower);
  addBallHead(world, flower, 0.92);
}
