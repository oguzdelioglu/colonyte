// The world: terrain, hive tree, flowers, pond, forest and garden. The server uses it for collisions and walking, the
// client for prediction and drawing. Every body is described by a signed distance, so that bees can walk on all of
// them. The parts are built in ./world.
import { WORLD_SEED } from './constants.ts';
import { clamp, Rng, smoothStep } from './rng.ts';
import { bloomAt } from './seasons.ts';
import { cellPosition, nearestCell } from './world/cells.ts';
import { FLOWERS, type Flower, OPEN_BLOOM, Species } from './world/flowers.ts';
import { addAllLimbs, addForest } from './world/forest.ts';
import { addGarden, birdbathWater } from './world/garden.ts';
import { addGroundCover } from './world/ground-cover.ts';
import { addHiveTree } from './world/hive-tree.ts';
import { addHornetNest } from './world/hornet-nest.ts';
import { HIVE, NEST, POND } from './world/landmarks.ts';
import { plantFlowers } from './world/planting.ts';
import { addWaterLilies } from './world/pond.ts';
import { addReeds } from './world/reeds.ts';
import { Hit, type NewPrim, type Prim, Surface } from './world/surfaces.ts';
import { bakeHeights, HEIGHTMAP_HALF, sampleHeight } from './world/terrain.ts';
import { type Limb, oakRadius, type Resin, type Tree } from './world/trees.ts';
import { addWebs, type Web } from './world/webs.ts';
import { zoneAt } from './world/zones.ts';

export { hash } from './rng.ts';
export { FLOWERS, type Flower, type FlowerSpec, type Shape, Species } from './world/flowers.ts';
export {
  CELLS,
  CELLS_PER_SIDE,
  COMB,
  COMB_BOTTOM,
  GARDEN,
  HIVE,
  LIP,
  NEST,
  POND,
} from './world/landmarks.ts';
export { distanceToLane, LANE, lanePoint, type Reed } from './world/reeds.ts';
export { type DrawMeasures, Hit, type Prim, Surface } from './world/surfaces.ts';
export { HEIGHTMAP_HALF, HEIGHTMAP_SIZE, HEIGHTMAP_STEP } from './world/terrain.ts';
export { type Limb, limbRadius, oakRadius, type Resin, type Tree, treeRadius } from './world/trees.ts';
export { placeInWeb, placeOnThread, THREAD_ANGLES, THREAD_MIDDLE, type Web } from './world/webs.ts';
export { ZONE_KEYS } from './world/zones.ts';

/** The bodies are sorted into square cells of this size, so that a query only looks at those nearby. */
const GRID_CELL = 24;
const GRID_SIZE = Math.ceil((HEIGHTMAP_HALF * 2) / GRID_CELL);
/** Bodies count as nearby within this distance of their box. */
const GRID_MARGIN = 11;

/** The water of the pond is within this distance of its middle. */
const WATER_RADIUS = 420;
const NO_WATER = -1e9;

const gridIndex = (coordinate: number) =>
  clamp(Math.floor((coordinate + HEIGHTMAP_HALF) / GRID_CELL), 0, GRID_SIZE - 1);

const candidate = new Hit();
const marchHit = new Hit();

/** Fingerprint of the generated world. The server and the client compare it before they play together. */
function digestOf(world: World): number {
  let digest = 0x811c9dc5;
  const mix = (value: number) => {
    digest = Math.imul(digest ^ Math.round(value * 32), 0x01000193) >>> 0;
  };
  for (const flower of world.flowers) {
    mix(flower.x);
    mix(flower.y);
    mix(flower.z);
    mix(flower.radius);
  }
  for (const prim of world.prims) {
    mix(prim.x0);
    mix(prim.y0);
    mix(prim.z1);
  }
  for (let i = 0; i < world.heights.length; i += 97) mix(world.heights[i]!);
  return digest;
}

export class World {
  /** Heights of the terrain grid. */
  heights: Float32Array<ArrayBuffer>;
  prims: Prim[] = [];
  flowers: Flower[] = [];
  trees: Tree[] = [];
  limbs: Limb[] = [];
  webs: Web[] = [];
  resins: Resin[] = [];
  /** Numbers of the bodies near each cell of the grid. */
  grid: (number[] | undefined)[] = new Array(GRID_SIZE * GRID_SIZE);
  /** Height of the middle of the hollow in the hive tree, and of the axis of the hornet nest. */
  hiveY = 0;
  nestY = 0;
  digest = 0;
  /** Whether each species is in bloom. Bees cannot land on closed flowers. */
  open: boolean[] = FLOWERS.map(() => true);
  /** Share of the landing board in the surface: 0 is the trunk, 1 the board, between them is the transition. */
  landingBoardShare: (x: number, y: number, z: number) => number = () => 0;
  /** Brings the bodies of each sunflower into line with its bloom: they stay solid when it has withered. */
  sunflowers: ((bloom: number) => void)[] = [];
  /** Height and normal of the ground of the current query. */
  private ground = [0, 0, 1, 0];

  constructor(seed = WORLD_SEED) {
    this.heights = bakeHeights(seed);
    this.hiveY = this.height(HIVE.x, HIVE.z) + HIVE.chamberY;
    this.nestY = this.height(NEST.x, NEST.z) + NEST.lift;
    // All parts draw from one sequence of random numbers: another order would give another world.
    const random = new Rng(seed ^ 0x51ed);
    addHiveTree(this);
    addHornetNest(this);
    addWaterLilies(this, random);
    addForest(this, random);
    addGarden(this, random);
    addGroundCover(this, random);
    plantFlowers(this, random);
    addWebs(this, random);
    addAllLimbs(this);
    this.digest = digestOf(this);
    // What comes now an older page can do without: there it bumps into something that it does not show.
    addReeds(this, new Rng(seed ^ 0x7eed));
  }

  /** Height of the ground. `out`, if given, receives [height, normal x, normal y, normal z]. */
  height(x: number, z: number, out?: number[]): number {
    return sampleHeight(this.heights, x, z, out);
  }

  /** Adds a body and enters it into the grid. */
  add(body: NewPrim): Prim {
    const prim: Prim = { ...body, id: this.prims.length };
    this.prims.push(prim);
    const lastRow = gridIndex(prim.z1 + GRID_MARGIN);
    const lastColumn = gridIndex(prim.x1 + GRID_MARGIN);
    for (let row = gridIndex(prim.z0 - GRID_MARGIN); row <= lastRow; row++) {
      for (let column = gridIndex(prim.x0 - GRID_MARGIN); column <= lastColumn; column++) {
        const index = row * GRID_SIZE + column;
        const nearby = this.grid[index];
        if (nearby) nearby.push(prim.id);
        else this.grid[index] = [prim.id];
      }
    }
    return prim;
  }

  /** Opens and closes the flowers for a season (0..4). Returns whether anything changed. */
  setSeason(season: number) {
    const sunflowerBloom = bloomAt(FLOWERS[Species.sunflower]!.bloom, season);
    for (const followBloom of this.sunflowers) followBloom(sunflowerBloom);
    let changed = false;
    FLOWERS.forEach((species, index) => {
      const isOpen = bloomAt(species.bloom, season) > OPEN_BLOOM;
      if (isOpen === this.open[index]) return;
      this.open[index] = isOpen;
      changed = true;
    });
    if (!changed) return false;
    for (const prim of this.prims) {
      if (prim.tag === Surface.flower) prim.off = !this.open[this.flowers[prim.ref]!.species];
    }
    return true;
  }

  // ---- queries ----

  /**
   * The nearest surface. The distance is negative inside a body. `skip` is a material to ignore; whoever looks through the
   * flowers looks through the reeds as well.
   */
  nearest(x: number, y: number, z: number, out: Hit, skip = -1): Hit {
    const alsoSkipped = skip === Surface.flower ? Surface.reed : skip;
    const ground = this.ground;
    const groundY = this.height(x, z, ground);
    out.d = (y - groundY) * ground[2]!;
    out.nx = ground[1]!;
    out.ny = ground[2]!;
    out.nz = ground[3]!;
    out.prim = -1;
    out.tag = Surface.ground;
    out.ref = -1;
    const nearby = this.grid[gridIndex(z) * GRID_SIZE + gridIndex(x)];
    if (!nearby) return out;
    for (const id of nearby) {
      const prim = this.prims[id]!;
      if (y < prim.y0 - GRID_MARGIN || y > prim.y1 + GRID_MARGIN || prim.off) continue;
      if (prim.tag === skip || prim.tag === alsoSkipped) continue;
      candidate.tag = prim.tag;
      candidate.ref = prim.ref;
      prim.distance(x, y, z, candidate);
      if (candidate.d < out.d) {
        out.copy(candidate);
        out.prim = id;
      }
    }
    return out;
  }

  /**
   * Distance to the first obstacle along a ray, for the camera and lines of sight.
   * @param dx, dy, dz unit vector of the ray
   * @param max result when nothing is in the way
   * @param radius thickness of the ray
   */
  march(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    max: number,
    radius: number,
    hit = marchHit,
    skip = -1,
  ): number {
    let travelled = 0;
    for (let step = 0; step < 40 && travelled < max; step++) {
      this.nearest(x + dx * travelled, y + dy * travelled, z + dz * travelled, hit, skip);
      const free = hit.d - radius;
      if (free < 0.02) return travelled;
      travelled += Math.min(free * 0.9 + 0.01, 8);
    }
    return Math.min(travelled, max);
  }

  /** Whether a point is inside the hive tree: 0 outside, 1 fully inside, with a transition for the light. */
  inHive(x: number, y: number, z: number): number {
    const dx = x - HIVE.x;
    const dz = z - HIVE.z;
    const distanceSquared = dx * dx + dz * dz;
    if (distanceSquared > 70 * 70 || y > this.hiveY + 60 || y < this.hiveY - 60) return 0;
    const trunkRadius = oakRadius(y - this.hiveY + HIVE.chamberY);
    return smoothStep(trunkRadius - 1, trunkRadius - 13, Math.sqrt(distanceSquared));
  }

  /** The same for the nest of the hornets. */
  inNest(x: number, y: number, z: number): number {
    const dx = x - NEST.x;
    const dy = y - this.nestY;
    const dz = z - NEST.z;
    const along = dx * NEST.ax + dy * NEST.ay + dz * NEST.az;
    if (Math.abs(along) > NEST.half + 4) return 0;
    const fromAxis = Math.hypot(dx - NEST.ax * along, dy - NEST.ay * along, dz - NEST.az * along);
    return fromAxis > NEST.R ? 0 : smoothStep(NEST.half + 2, NEST.half - 14, along);
  }

  /** Height of the water at a point, far below the ground where there is none. */
  water(x: number, z: number) {
    const dx = x - POND.x;
    const dz = z - POND.z;
    return dx * dx + dz * dz < WATER_RADIUS * WATER_RADIUS ? POND.level : NO_WATER;
  }

  /** Number of the zone at a point: an index of ZONE_KEYS. */
  zone(x: number, z: number): number {
    return zoneAt(x, z);
  }

  // ---- places ----

  /** A point in front of the entrance of the hive; a negative distance is inside. */
  gate(out = 14): [number, number, number] {
    return [HIVE.x, this.hiveY + HIVE.mouthY, HIVE.z + 62 + out];
  }

  /** The water of the birdbath: [x, y, z, radius]. */
  get birdbath(): [number, number, number, number] {
    return birdbathWater(this);
  }

  /** Position of a comb cell: [x, y, z, direction its opening faces on the x axis (1 or -1)]. */
  cell(id: number, out: number[] = []): number[] {
    return cellPosition(this.hiveY, id, out);
  }

  /** The cell nearest to a point on the surface of a comb, or -1. nx: normal of the surface at that point. */
  nearestCell(comb: number, nx: number, y: number, z: number): number {
    return nearestCell(this.hiveY, comb, nx, y, z);
  }
}
