// Trunks, branches and the dry stalks that hold the spider webs.
import { HOLE, hollowsOf } from '../../../../shared/hollows.ts';
import { lerp, Rng, TAU } from '../../../../shared/rng.ts';
import { type Limb, limbRadius, treeRadius, type Web, type World } from '../../../../shared/world.ts';
import { BARK_DEPTH, barkRelief } from './bark.ts';
import type { MeshDetail } from './detail.ts';
import { Material } from './material.ts';
import { SolidBuilder, type Vec3 } from './mesh-builder.ts';
import { addTurnedBody, type Profile, UP } from './shapes.ts';

/** Returns the builder of the part of the world around a place. */
export type BuilderAt = (x: number, z: number) => SolidBuilder;

export function addTrees(world: World, detail: MeshDetail, builderAt: BuilderAt) {
  world.trees.forEach((tree, index) => {
    const profile: Profile = [];
    const addHeight = (height: number) => profile.push([height, treeRadius(tree.r, tree.h, height)]);
    // more rings near the ground
    for (let height = -14; height < 60; height += (height > -8 && height < 22 ? 2.6 : 6) / detail.density)
      addHeight(height);
    for (let height = 60; height <= tree.h; height += (height < 200 ? 18 : 46) / detail.density) addHeight(height);
    addTurnedBody(builderAt(tree.x, tree.z), {
      origin: [tree.x, tree.y, tree.z],
      axis: UP,
      profile,
      sides: detail.sides(34),
      material: tree.pine ? Material.pine : Material.oak,
      seed: tree.seed,
      relief: barkRelief(100 + index, 0.8, Math.min(BARK_DEPTH, tree.r * 0.026)),
    });
  });
}

/** Outline of a hole: healed bark around it, then inwards to a floor just above the trunk. */
const HOLE_PROFILE: Profile = [
  [-1.2, 2.2],
  [-0.1, 1.98],
  [0.55, 1.7],
  [1.05, 1.44],
  [1.2, 1.24],
  [1.0, 1.08],
  [0.7, 0.98],
  [0.5, 0.88],
  [0.45, 0.4],
  [0.45, 0],
].map(([position, radius]) => [position!, radius! * HOLE.radius]);

/** The hollow trees in which a swarm can settle. */
export function addHollows(world: World, detail: MeshDetail, builderAt: BuilderAt) {
  hollowsOf(world).forEach(({ x, y, z, nx, ny, nz }, index) => {
    addTurnedBody(builderAt(x, z), {
      origin: [x, y, z],
      axis: [nx, ny, nz],
      profile: HOLE_PROFILE,
      sides: detail.sides(30),
      material: Material.knot,
      seed: 0.3 + index * 0.2,
      // higher than wide, and not quite round
      relief: (angle, _position, radius) =>
        -radius * (0.2 * Math.sin(angle) ** 2 + 0.05 * Math.sin(angle * 3 + index * 2) + 0.03 * Math.sin(angle * 7)),
    });
  });
}

/** Adds the branches to the trees they grow on; returns those of the hive tree. */
export function addBranches(world: World, detail: MeshDetail, builderAt: BuilderAt): SolidBuilder {
  const hiveBranches = new SolidBuilder();
  for (const limb of world.limbs) {
    const tree = world.trees[limb.tree];
    addBranch(tree ? builderAt(tree.x, tree.z) : hiveBranches, limb, detail.sides(13));
  }
  return hiveBranches;
}

function addBranch(builder: SolidBuilder, limb: Limb, sides: number) {
  const { pts: points, len: limbLength, seed } = limb;
  const lastPoint = points.length - 1;
  const vertexAt = (column: number, row: number) => {
    const point = points[row]!;
    const after = points[Math.min(lastPoint, row + 1)]!;
    const before = points[Math.max(0, row - 1)]!;
    const dx = after[0] - before[0];
    const dy = after[1] - before[1];
    const dz = after[2] - before[2];
    const length = Math.hypot(dx, dy, dz);
    // two directions across the branch: `side` is horizontal
    const sideX = -dz;
    const sideZ = dx;
    const sideLength = Math.hypot(sideX, sideZ) || 1;
    const upX = (dy * sideZ) / length / sideLength;
    const upY = (dz * sideX - dx * sideZ) / length / sideLength;
    const upZ = (-dy * sideX) / length / sideLength;
    const angle = (column / sides) * TAU;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const radius = limbRadius(limb, row);
    const nx = (sideX / sideLength) * cos + upX * sin;
    const ny = upY * sin;
    const nz = (sideZ / sideLength) * cos + upZ * sin;
    return builder.addVertex({
      position: [point[0] + nx * radius, point[1] + ny * radius, point[2] + nz * radius],
      normal: [nx, ny, nz],
      openness: 1,
      pattern: [angle * radius, (row / lastPoint) * limbLength, 0],
      material: Material.limb,
      seed,
    });
  };
  builder.addGrid(sides, lastPoint, vertexAt, true);
}

const STALK_RINGS = 12;
const TWIGS_PER_STALK = 5;

/** A dry stalk on each side of every web. The order of the random numbers decides how they look. */
export function addWebStalks(world: World, builderAt: BuilderAt) {
  const random = new Rng(4711);
  for (const web of world.webs) for (const side of [-1, 1]) addWebStalk(world, web, side, builderAt, random);
}

function addWebStalk(world: World, web: Web, side: number, builderAt: BuilderAt, random: Rng) {
  const x = web.x - web.nz * side * web.r * 1.5;
  const z = web.z + web.nx * side * web.r * 1.5;
  const y = world.height(x, z) - 3;
  const height = web.y + web.r * random.range(1.05, 1.5) - y;
  const lean = random.range(0.02, 0.07) * side;
  const builder = builderAt(x, z);

  const profile: Profile = [];
  for (let i = 0; i <= STALK_RINGS; i++)
    profile.push([(height * i) / STALK_RINGS, lerp(0.62, 0.14, i / STALK_RINGS) * (1 + 0.12 * Math.sin(i * 2.7))]);
  addTurnedBody(builder, {
    origin: [x - web.nz * lean * height * 0.5, y, z + web.nx * lean * height * 0.5],
    axis: [web.nz * lean, 1, -web.nx * lean],
    profile,
    sides: 7,
    material: Material.limb,
    seed: random.next(),
  });

  for (let i = 0; i < TWIGS_PER_STALK; i++) {
    const share = random.range(0.3, 0.95);
    const root: Vec3 = [
      x + web.nz * lean * height * (share - 0.5),
      y + height * share,
      z - web.nx * lean * height * (share - 0.5),
    ];
    addTwig(builder, root, share, random);
  }
}

/** share: height of the twig on its stalk, 0..1; higher ones are shorter */
function addTwig(builder: SolidBuilder, root: Vec3, share: number, random: Rng) {
  const angle = random.range(0, TAU);
  const rise = random.range(0.5, 1.1);
  const length = random.range(5, 13) * (1.2 - share);
  addTurnedBody(builder, {
    origin: root,
    axis: [Math.cos(angle) * Math.cos(rise), Math.sin(rise), Math.sin(angle) * Math.cos(rise)],
    profile: [
      [0, 0.17],
      [length * 0.35, 0.12],
      [length * 0.7, 0.08],
      [length, 0.02],
    ],
    sides: 6,
    material: Material.limb,
    seed: random.next(),
  });
}
