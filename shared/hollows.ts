// Hollow trees behind the hive, in which a swarm can settle. The server leads it there, the display shows the holes.
import { HIVE } from './world/landmarks.ts';
import { treeRadius } from './world/trees.ts';
import { Hit, Surface, type World } from './world.ts';

/** The nearest trees with leaves that do not stand in the hunting ground of the hornets, by their number. */
const HOLLOW_TREES = [52, 41, 24] as const;
/** Height of the hole above the foot of the tree, and its radius (cm). */
export const HOLE = { height: 64, radius: 3.6 } as const;

/** What a swarm is doing: it comes out of the hive, hangs beside the entrance until all are there, flies, and moves in. */
export type SwarmStage = 'leaving' | 'gathering' | 'flying' | 'arrived';

/** The hole: its middle on the bark, and the direction in which it looks. */
export interface Hollow {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

const bark = new Hit();

/** All of them look towards the hive. */
export function hollowsOf(world: World): Hollow[] {
  return HOLLOW_TREES.map((number) => {
    const tree = world.trees[number]!;
    const toHiveX = HIVE.x - tree.x;
    const toHiveZ = HIVE.z - tree.z;
    const length = Math.hypot(toHiveX, toHiveZ);
    const outside = treeRadius(tree.r, tree.h, HOLE.height) + 2;
    const hollow = {
      x: tree.x + (toHiveX / length) * outside,
      y: tree.y + HOLE.height,
      z: tree.z + (toHiveZ / length) * outside,
    };
    world.nearest(hollow.x, hollow.y, hollow.z, bark, Surface.flower);
    const { d, nx, ny, nz } = bark;
    return { x: hollow.x - nx * d, y: hollow.y - ny * d, z: hollow.z - nz * d, nx, ny, nz };
  });
}

/** Where the swarm of this generation of the colony moves. */
export function hollowFor(world: World, generation: number): Hollow {
  const hollows = hollowsOf(world);
  return hollows[generation % hollows.length]!;
}
