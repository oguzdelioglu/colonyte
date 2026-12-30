// Water lilies on the pond.
import { type Rng, TAU } from '../rng.ts';
import type { World } from '../world.ts';
import { POND } from './landmarks.ts';
import { dish } from './sdf.ts';
import { Surface } from './surfaces.ts';

const LILY_ATTEMPTS = 26;
/** Lilies need at least this much water below them. */
const MIN_DEPTH = 2;
/** `ref` of a blossom is this plus the number of its leaf. */
const BLOSSOM_REF = 100;
const BLOSSOM_RADIUS = 3.7;

export function addWaterLilies(world: World, random: Rng) {
  for (let i = 0; i < LILY_ATTEMPTS; i++) {
    const angle = random.range(0, TAU);
    const distance = POND.r * random.range(0.3, 0.86);
    const cx = POND.x + Math.cos(angle) * distance;
    const cz = POND.z + Math.sin(angle) * distance;
    const radius = random.range(8, 15);
    if (world.height(cx, cz) > POND.level - MIN_DEPTH) continue;

    const cy = POND.level + 0.15;
    const nx = random.range(-0.03, 0.03);
    const nz = random.range(-0.03, 0.03);
    const seed = random.next();
    const hasBlossom = random.chance(0.4);
    world.add(
      dish(
        Surface.lily,
        i,
        { cx, cy, cz, nx, ny: 1, nz, radius, curve: 0.02, halfThickness: 0.12 },
        { type: 'lily', cx, cy, cz, r: radius, seed, bloom: hasBlossom ? 1 : 0 },
      ),
    );
    if (hasBlossom) addBlossom(world, BLOSSOM_REF + i, cx, cz, seed);
  }
}

/** The blossom is a dish as well: a bee can land inside. */
function addBlossom(world: World, ref: number, cx: number, cz: number, seed: number) {
  const cy = POND.level + 0.5;
  world.add(
    dish(
      Surface.lily,
      ref,
      { cx, cy, cz, nx: 0, ny: 1, nz: 0, radius: BLOSSOM_RADIUS, curve: 0.86, halfThickness: 0.14 },
      { type: 'lotus', cx, cy, cz, r: BLOSSOM_RADIUS, seed },
    ),
  );
}
