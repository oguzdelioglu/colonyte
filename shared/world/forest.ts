// The forest in the north-east, single trees elsewhere, and the main branches of all trees.
import { hash, lerp, Rng, TAU } from '../rng.ts';
import type { World } from '../world.ts';
import { distanceTo, HIVE, NEST } from './landmarks.ts';
import { capsule } from './sdf.ts';
import { Surface } from './surfaces.ts';
import { HIVE_TREE, type Limb, limbRadius, oakTaper, type Tree, treeRadius } from './trees.ts';

/** `ref` of a trunk is this plus the index of the tree. */
const TRUNK_REF = 100;
/** `ref` of a branch. */
const LIMB_REF = 2;

const FOREST_TREES = 46;
const FOREST_ATTEMPTS = 400;
const MIN_TREE_DISTANCE = 105;
const MAX_TREE_COORDINATE = 1960;
/** The poppy field stays free of trees. */
const POPPY_FIELD = { x: 720, z: -160 } as const;
/** Trees outside of the forest: [x, z]. */
const SINGLE_TREES = [
  [-1750, 900],
  [-1600, 1500],
  [-900, 1800],
  [1700, 1500],
  [500, 1850],
  [-1850, -1500],
  [-700, -1700],
] as const;
const RESIN_PER_PINE = 3;

export function addForest(world: World, random: Rng) {
  let planted = 0;
  for (let i = 0; i < FOREST_ATTEMPTS && planted < FOREST_TREES; i++) {
    const along = random.range(0, 1);
    const x = lerp(200, 1950, along) + random.range(-160, 160);
    const z = lerp(-1950, -300, along * along) + random.range(-330, 60);
    if (!isFreeForTree(world, x, z)) continue;
    addTree(world, x, z, random.range(17, 34), random.range(620, 980), random.chance(0.6), random);
    planted++;
  }
  for (const [x, z] of SINGLE_TREES) addTree(world, x, z, random.range(22, 34), random.range(620, 900), false, random);
}

const isFreeForTree = (world: World, x: number, z: number) =>
  Math.abs(x) <= MAX_TREE_COORDINATE &&
  Math.abs(z) <= MAX_TREE_COORDINATE &&
  distanceTo(HIVE, x, z) >= 420 &&
  distanceTo(NEST, x, z) >= 130 &&
  distanceTo(POPPY_FIELD, x, z) >= 380 &&
  !world.trees.some((tree) => distanceTo(tree, x, z) < MIN_TREE_DISTANCE);

function addTree(world: World, x: number, z: number, r: number, h: number, pine: boolean, random: Rng) {
  const y = world.height(x, z);
  const seed = random.next();
  const lean = random.range(-0.04, 0.04);
  const tree: Tree = { x, y, z, r, h, seed, pine, lean };
  const index = world.trees.length;
  world.trees.push(tree);
  const extent = r * 1.7;
  world.add({
    tag: Surface.wood,
    ref: TRUNK_REF + index,
    x0: x - extent,
    x1: x + extent,
    y0: y - 10,
    y1: y + h,
    z0: z - extent,
    z1: z + extent,
    draw: { type: 'tree' },
    distance(px, py, pz, out) {
      const dx = px - x;
      const dz = pz - z;
      const fromAxis = Math.sqrt(dx * dx + dz * dz) || 1e-9;
      out.d = (fromAxis - treeRadius(r, h, py - y)) * 0.98;
      out.nx = dx / fromAxis;
      out.ny = 0;
      out.nz = dz / fromAxis;
    },
  });
  if (pine) addResin(world, tree, random);
}

function addResin(world: World, tree: Tree, random: Rng) {
  for (let i = 0; i < RESIN_PER_PINE; i++) {
    const angle = random.range(0, TAU);
    const height = random.range(18, 90);
    const radius = treeRadius(tree.r, tree.h, height);
    const nx = Math.cos(angle);
    const nz = Math.sin(angle);
    world.resins.push({ x: tree.x + nx * radius, y: tree.y + height, z: tree.z + nz * radius, nx, nz });
  }
}

// ---- main branches ----

/** Straight pieces of a branch. */
const PIECES = 7;

/** The trunk that branches grow from. */
interface Trunk {
  /** Index of the tree, or HIVE_TREE. */
  tree: number;
  x: number;
  y: number;
  z: number;
  height: number;
  branches: number;
  /** The lowest branch, as a fraction of the height. */
  from: number;
  /** Length that the length of the branches is derived from. */
  reach: number;
  /** Radius of the trunk at a height above the ground. */
  radiusAt: (height: number) => number;
}

/** Adds the branches of the trees with leaves and of the hive tree. Every branch that is drawn is a solid body. */
export function addAllLimbs(world: World) {
  world.trees.forEach(({ x, y, z, r, h, pine }, tree) => {
    if (pine) return;
    const radiusAt = (height: number) => treeRadius(r, h, height);
    addLimbs(world, { tree, x, y, z, height: h, branches: 9, from: 0.3, reach: h * 0.36, radiusAt });
  });
  addLimbs(world, {
    tree: HIVE_TREE,
    x: HIVE.x,
    y: world.hiveY - HIVE.chamberY,
    z: HIVE.z,
    height: HIVE.top,
    branches: 15,
    from: 0.46,
    reach: 330,
    radiusAt: oakTaper,
  });
}

function addLimbs(world: World, trunk: Trunk) {
  const random = new Rng(hash(trunk.tree + 7, 991));
  for (let i = 0; i < trunk.branches; i++) {
    const share = lerp(trunk.from, 0.99, i / (trunk.branches - 1));
    const direction = i * 2.4 + random.range(-0.4, 0.4);
    const len = trunk.reach * (1.05 - 0.55 * share) * random.range(0.8, 1.15);
    const height = trunk.height * share;
    const trunkRadius = trunk.radiusAt(height) * 0.8;
    const pts = growLimb(trunk, trunkRadius, height, share, direction, len, random);
    const seed = (random.state % 97) / 97;
    const limb: Limb = { tree: trunk.tree, pts, r: trunkRadius * lerp(0.42, 0.5, share), len, seed };
    world.limbs.push(limb);
    addLimbBodies(world, limb);
  }
}

/** Points of a branch that starts inside the trunk and turns a little at every point. */
function growLimb(
  trunk: Trunk,
  trunkRadius: number,
  height: number,
  share: number,
  direction: number,
  len: number,
  random: Rng,
) {
  const points: [number, number, number][] = [];
  const step = len / PIECES;
  let x = trunk.x + Math.cos(direction) * trunkRadius * 0.5;
  let y = trunk.y + height;
  let z = trunk.z + Math.sin(direction) * trunkRadius * 0.5;
  let elevation = random.range(0.2, 0.55) + 0.55 * share;
  let heading = direction;
  for (let i = 0; i <= PIECES; i++) {
    points.push([x, y, z]);
    x += Math.cos(heading) * Math.cos(elevation) * step;
    z += Math.sin(heading) * Math.cos(elevation) * step;
    y += Math.sin(elevation) * step;
    heading += random.range(-0.28, 0.28);
    elevation += random.range(-0.16, 0.2);
  }
  return points;
}

function addLimbBodies(world: World, limb: Limb) {
  for (let i = 0; i < PIECES; i++) {
    const [ax, ay, az] = limb.pts[i]!;
    const [bx, by, bz] = limb.pts[i + 1]!;
    const measures = { ax, ay, az, bx, by, bz, ra: limbRadius(limb, i), rb: limbRadius(limb, i + 1) };
    world.add(capsule(Surface.wood, LIMB_REF, measures, { type: 'limb' }));
  }
}
