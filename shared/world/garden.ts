// The garden: fence, raised beds, flower pots and the birdbath.
import type { Rng } from '../rng.ts';
import type { World } from '../world.ts';
import { GARDEN } from './landmarks.ts';
import { box, cylinder, dish } from './sdf.ts';
import { Surface } from './surfaces.ts';

const PLANK_REF = 50;
const SOIL_REF = 1;
const BATH_STEM_REF = 60;
const BATH_REF = 61;

/** Position of the birdbath relative to the garden; stem and basin measures. */
const BATH = { x: 190, z: -120, stemRadius: 7, stemHalfHeight: 26, radius: 26, waterY: 54.2, waterRadius: 20 } as const;
/** Heights of the two rails of the fence above the ground. */
const RAIL_HEIGHTS = [20, 52] as const;
const POST_HEIGHT = 34;
/** Half sizes of a raised bed and the thickness of its planks. */
const BED = { x: 66, z: 42, plank: 2.4 } as const;

export function addGarden(world: World, random: Rng) {
  const ground = world.height(GARDEN.x, GARDEN.z);
  addNorthFence(world, ground);
  addWestFence(world, ground);
  addRaisedBed(world, GARDEN.x - 90, ground, GARDEN.z + 60);
  addRaisedBed(world, GARDEN.x - 90 + 170, ground, GARDEN.z + 60);
  addPots(world, ground, random);
  addBirdbath(world, ground);
}

/** @param hx, hy, hz half sizes */
function addPlank(world: World, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number) {
  const size = { cx, cy, cz, hx, hy, hz, yaw: 0 };
  const round = Math.min(0.8, hy * 0.4, hx * 0.4, hz * 0.4);
  world.add(box(Surface.wood, PLANK_REF, { ...size, round }, { type: 'plank', ...size, kind: 0 }));
}

function addNorthFence(world: World, ground: number) {
  const posts = 9;
  const z = GARDEN.z - 235;
  for (let i = 0; i < posts; i++) {
    const x = GARDEN.x - 250 + i * 62;
    addPlank(world, x, ground + POST_HEIGHT, z, 4, 40, 4);
    if (i === posts - 1) continue;
    for (const height of RAIL_HEIGHTS) addPlank(world, x + 31, ground + height, z, 31, 5, 1.4);
  }
}

function addWestFence(world: World, ground: number) {
  const x = GARDEN.x - 252;
  for (let i = 0; i < 4; i++) {
    const z = GARDEN.z - 235 + 58 * (i + 1);
    addPlank(world, x, ground + POST_HEIGHT, z, 4, 40, 4);
    for (const height of RAIL_HEIGHTS) addPlank(world, x, ground + height, z - 29, 1.4, 5, 29);
  }
}

function addRaisedBed(world: World, x: number, ground: number, z: number) {
  const plankY = ground + 9;
  addPlank(world, x, plankY, z - BED.z, BED.x, 10, BED.plank);
  addPlank(world, x, plankY, z + BED.z, BED.x, 10, BED.plank);
  addPlank(world, x - BED.x, plankY, z, BED.plank, 10, BED.z);
  addPlank(world, x + BED.x, plankY, z, BED.plank, 10, BED.z);
  const soil = { cx: x, cy: ground + 6, cz: z, hx: 64, hy: 9, hz: 40 };
  world.add(box(Surface.ground, SOIL_REF, { ...soil, yaw: 0, round: 1 }, { type: 'soil', ...soil }));
}

function addPots(world: World, ground: number, random: Rng) {
  const perRow = 5;
  for (let i = 0; i < 9; i++) {
    const cx = GARDEN.x - 210 + (i % perRow) * 70 + random.range(-8, 8);
    const cz = GARDEN.z - 150 + Math.floor(i / perRow) * 60 + random.range(-8, 8);
    const R = random.range(12, 17);
    const hh = R * 0.85;
    const measures = { cx, cy: ground + hh, cz, R, hh };
    world.add(cylinder(Surface.pot, i, measures, 1.4, { type: 'pot', ...measures, seed: random.next() }));
  }
}

function addBirdbath(world: World, ground: number) {
  const cx = GARDEN.x + BATH.x;
  const cz = GARDEN.z + BATH.z;
  const stem = { cx, cy: ground + BATH.stemHalfHeight, cz, R: BATH.stemRadius, hh: BATH.stemHalfHeight };
  world.add(cylinder(Surface.stone, BATH_STEM_REF, stem, 1.5, { type: 'bathstem', ...stem }));
  const cy = ground + 2 * BATH.stemHalfHeight;
  const basin = { cx, cy, cz, nx: 0, ny: 1, nz: 0, radius: BATH.radius, curve: 0.12, halfThickness: 1.4 };
  world.add(dish(Surface.stone, BATH_REF, basin, { type: 'bath', cx, cy, cz, R: BATH.radius }));
}

/** The water of the birdbath: [x, y, z, radius]. */
export function birdbathWater(world: World): [number, number, number, number] {
  const ground = world.height(GARDEN.x, GARDEN.z);
  return [GARDEN.x + BATH.x, ground + BATH.waterY, GARDEN.z + BATH.z, BATH.waterRadius];
}
