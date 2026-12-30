// What lies and grows on the ground: stones, fallen logs and mushrooms.
import { type Rng, TAU } from '../rng.ts';
import type { World } from '../world.ts';
import { distanceTo, GARDEN, HIVE, NEST, POND } from './landmarks.ts';
import { capsule, ellipsoid } from './sdf.ts';
import { Surface } from './surfaces.ts';

/** Meaning of `ref` on a stone. */
const DRY_STONE_REF = 0;
const SHORE_STONE_REF = 1;
/** `ref` of a fallen log. */
const LOG_REF = 1;

export function addGroundCover(world: World, random: Rng) {
  addStoneGroups(world, random);
  addShoreStones(world, random);
  addFallenLogs(world, random);
  addMushrooms(world, random);
}

function addStone(world: World, x: number, z: number, radius: number, random: Rng, ref: number) {
  const ry = radius * random.range(0.5, 0.8);
  const cy = world.height(x, z) + ry * random.range(0.05, 0.4);
  const rz = radius * random.range(0.7, 1);
  const yaw = random.range(0, TAU);
  world.add(ellipsoid(Surface.stone, ref, { cx: x, cy, cz: z, rx: radius, ry, rz, yaw }));
}

function addStoneGroups(world: World, random: Rng) {
  for (let i = 0; i < 90; i++) {
    const x = random.range(-1750, 1750);
    const z = random.range(-1750, 1750);
    if (
      distanceTo(HIVE, x, z) < 140 ||
      distanceTo(POND, x, z) < 380 ||
      distanceTo(NEST, x, z) < 130 ||
      distanceTo(GARDEN, x, z) < 260
    )
      continue;
    const count = random.int(4) + 1;
    const largest = random.range(6, 34);
    for (let k = 0; k < count; k++) {
      const stoneX = x + random.range(-1, 1) * largest * 1.7;
      const stoneZ = z + random.range(-1, 1) * largest * 1.7;
      const radius = largest * (k ? random.range(0.2, 0.6) : 1);
      addStone(world, stoneX, stoneZ, radius, random, DRY_STONE_REF);
    }
  }
}

function addShoreStones(world: World, random: Rng) {
  for (let i = 0; i < 34; i++) {
    const angle = random.range(0, TAU);
    const distance = POND.r * random.range(0.94, 1.14);
    const x = POND.x + Math.cos(angle) * distance;
    const z = POND.z + Math.sin(angle) * distance;
    addStone(world, x, z, random.range(4, 17), random, SHORE_STONE_REF);
  }
}

function addFallenLogs(world: World, random: Rng) {
  for (let i = 0; i < 9; i++) {
    const ax = random.range(-1500, 1500);
    const az = random.range(-1500, 1500);
    const length = random.range(50, 95);
    const direction = random.range(0, TAU);
    const radius = random.range(7, 12);
    if (distanceTo(HIVE, ax, az) < 260 || distanceTo(POND, ax, az) < 440 || distanceTo(GARDEN, ax, az) < 360) continue;
    const bx = ax + Math.cos(direction) * length;
    const bz = az + Math.sin(direction) * length;
    const ay = world.height(ax, az) + radius * 0.6;
    const by = world.height(bx, bz) + radius * 0.6;
    world.add(capsule(Surface.wood, LOG_REF, { ax, ay, az, bx, by, bz, ra: radius, rb: radius * 0.8 }));
  }
}

/** Mushrooms grow in turns in the forest and around the hive tree. */
function addMushrooms(world: World, random: Rng) {
  for (let i = 0; i < 46; i++) {
    const inForest = i % 2 === 0;
    const x = inForest ? random.range(700, 1800) : random.range(-130, 130);
    const z = inForest ? random.range(-1800, -900) : HIVE.z + random.range(-130, 130);
    if (distanceTo(HIVE, x, z) < 76 || distanceTo(NEST, x, z) < 90) continue;
    const height = random.range(5, 15);
    const radius = height * random.range(0.42, 0.62);
    addMushroom(world, x, z, height, radius, random.next());
  }
}

function addMushroom(world: World, x: number, z: number, height: number, radius: number, seed: number) {
  const ground = world.height(x, z);
  // Stem and cap share the number of the stem.
  const ref = world.prims.length;
  const capY = ground + height;
  world.add(
    capsule(
      Surface.shroom,
      ref,
      { ax: x, ay: ground - 1, az: z, bx: x, by: capY, bz: z, ra: radius * 0.24, rb: radius * 0.18 },
      { type: 'shroomstem', cx: x, cy: ground, cz: z, h: height, r: radius },
    ),
  );
  world.add(
    ellipsoid(
      Surface.shroom,
      ref,
      { cx: x, cy: capY, cz: z, rx: radius, ry: radius * 0.55, rz: radius, yaw: 0 },
      { type: 'shroomcap', cx: x, cy: capY, cz: z, r: radius, seed },
      radius * 0.17,
    ),
  );
}
