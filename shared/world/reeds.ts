// Reeds in the pond: they stand on both sides of a lane that leads low over the water, around the middle of the pond.
import { type Rng, TAU } from '../rng.ts';
import type { World } from '../world.ts';
import { POND } from './landmarks.ts';
import { capsule } from './sdf.ts';
import { Surface } from './surfaces.ts';

/** The lane goes straight from one point to the next. It begins on the side of the hive. Angles in radians. */
export const LANE = { points: 6, from: 4.15, step: 0.91, distance: 170, halfWidth: 11 } as const;

/** Groups of reeds on each side between two points of the lane. */
const GROUPS = 6;
const GROUP = { reeds: [4, 7], radius: [4, 8], apartFromLane: [0, 9] } as const;
/** Two reeds are at least this far apart, and a reed from the leaf of a water lily (cm). */
const GAP = { reed: 1.9, lily: 1.2 } as const;
/** Height above the water, and the radius at both ends. */
const STALK = { height: [56, 98], foot: 0.62, tip: 0.24 } as const;
/** How far the tip leans to any side, and away from the lane, as a share of the height. */
const LEAN = { any: 0.05, outwards: 0.035 } as const;
/** The brown head: every so many reeds have one. Above it a thin spike goes on. */
const HEAD = { share: 0.48, length: [9, 13], radius: [1.15, 1.45], spike: [6, 9] } as const;
const DEEPEST_ROOT = 1;

/** A reed from its root to its tip. The renderer draws it after these measures. */
export interface Reed {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  /** Where the head begins and ends, as a share of the way from the root to the tip, and its radius. 0: it has none. */
  headFrom: number;
  headTo: number;
  headRadius: number;
}

export function lanePoint(index: number): [x: number, z: number] {
  const angle = LANE.from + LANE.step * index;
  return [POND.x + Math.cos(angle) * LANE.distance, POND.z + Math.sin(angle) * LANE.distance];
}

/** Distance from the middle line of the lane. */
export function distanceToLane(x: number, z: number): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (let i = 1; i < LANE.points; i++) {
    const [ax, az] = lanePoint(i - 1);
    const [bx, bz] = lanePoint(i);
    const ux = bx - ax;
    const uz = bz - az;
    const along = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)));
    nearest = Math.min(nearest, Math.hypot(x - ax - ux * along, z - az - uz * along));
  }
  return nearest;
}

export function addReeds(world: World, random: Rng) {
  const leaves = world.prims.flatMap(({ draw }) => (draw?.type === 'lily' ? [draw] : []));
  const roots: [x: number, z: number][] = [];

  const isFree = (x: number, z: number) =>
    distanceToLane(x, z) >= LANE.halfWidth &&
    leaves.every((leaf) => Math.hypot(x - leaf.cx, z - leaf.cz) > leaf.r + GAP.lily) &&
    roots.every(([otherX, otherZ]) => Math.hypot(x - otherX, z - otherZ) > GAP.reed);

  for (let i = 1; i < LANE.points; i++) {
    const [ax, az] = lanePoint(i - 1);
    const [bx, bz] = lanePoint(i);
    const length = Math.hypot(bx - ax, bz - az);
    for (let group = 0; group < GROUPS; group++)
      for (const side of [-1, 1]) {
        const outX = (-(bz - az) / length) * side;
        const outZ = ((bx - ax) / length) * side;
        const radius = random.range(...GROUP.radius);
        const along = (group + random.range(0.1, 0.9)) / GROUPS;
        const out = LANE.halfWidth + radius + random.range(...GROUP.apartFromLane);
        const count = Math.round(random.range(...GROUP.reeds));
        for (let reed = 0; reed < count; reed++) {
          const angle = random.range(0, TAU);
          const distance = radius * Math.sqrt(random.next());
          const x = ax + (bx - ax) * along + outX * out + Math.cos(angle) * distance;
          const z = az + (bz - az) * along + outZ * out + Math.sin(angle) * distance;
          if (!isFree(x, z)) continue;
          roots.push([x, z]);
          addReed(world, random, roots.length - 1, [x, z], [outX, outZ]);
        }
      }
  }
}

function addReed(world: World, random: Rng, ref: number, [x, z]: [number, number], out: [number, number]) {
  const height = random.range(...STALK.height);
  const top = POND.level + height;
  const leanX = random.range(-LEAN.any, LEAN.any) + out[0] * LEAN.outwards;
  const leanZ = random.range(-LEAN.any, LEAN.any) + out[1] * LEAN.outwards;
  const axis = {
    ax: x,
    ay: world.height(x, z) - DEEPEST_ROOT,
    az: z,
    bx: x + leanX * height,
    by: top,
    bz: z + leanZ * height,
  };
  const length = Math.hypot(axis.bx - axis.ax, axis.by - axis.ay, axis.bz - axis.az);
  const hasHead = random.chance(HEAD.share);
  const spike = random.range(...HEAD.spike);
  const headLength = random.range(...HEAD.length);
  const headRadius = random.range(...HEAD.radius);
  const headTo = 1 - spike / length;
  const headFrom = headTo - headLength / length;
  const reed: Reed = hasHead
    ? { ...axis, headFrom, headTo, headRadius }
    : { ...axis, headFrom: 0, headTo: 0, headRadius: 0 };
  world.add(capsule(Surface.reed, ref, { ...axis, ra: STALK.foot, rb: STALK.tip }, { type: 'reed', ...reed }));
  if (hasHead) addHead(world, ref, reed);
}

/** The ends of a capsule are round: its axis is shorter than the head. */
function addHead(world: World, ref: number, { ax, ay, az, bx, by, bz, headFrom, headTo, headRadius }: Reed) {
  const length = Math.hypot(bx - ax, by - ay, bz - az);
  const at = (share: number) => [ax + (bx - ax) * share, ay + (by - ay) * share, az + (bz - az) * share] as const;
  const [x0, y0, z0] = at(headFrom + headRadius / length);
  const [x1, y1, z1] = at(headTo - headRadius / length);
  const ends = { ax: x0, ay: y0, az: z0, bx: x1, by: y1, bz: z1, ra: headRadius, rb: headRadius };
  world.add(capsule(Surface.reed, ref, ends, { type: 'reedhead' }));
}
