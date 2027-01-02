// Flights through rings: orientation flight, patrol around the hive, race, and the ways of tasks for two. The server counts
// the passes, the client draws the rings.
import { CARRY } from './joint.ts';
import { HIVE, LANE, lanePoint, POND, type World } from './world.ts';

/** [x, y, z, radius] */
export type Ring = [number, number, number, number];

/** Relative to the entrance of the hive: [sideways, up, forward, radius]. */
const ORIENTATION_FLIGHT: Ring[] = [
  [0, 6, 52, 16],
  [68, 16, 84, 17],
  [0, 32, 128, 18],
  [-70, 12, 86, 17],
];
/** The courses of the race, in the same form. Records belong to them, so a course must not change any more. */
const RACES: Ring[][] = [
  // slalom from the entrance to the clover field and back
  [
    [-60, -14, 130, 20],
    [70, -34, 240, 20],
    [-90, -46, 350, 20],
    [10, -30, 470, 21],
    [120, -44, 350, 20],
    [30, -18, 200, 20],
  ],
  // one wide curve, for full speed
  [
    [-90, -16, 120, 20],
    [-230, -34, 190, 20],
    [-300, -40, 320, 21],
    [-190, -30, 440, 21],
    [-50, -44, 350, 20],
    [10, -18, 200, 20],
  ],
  // up into the sky and down again
  [
    [70, 6, 110, 20],
    [170, 32, 210, 20],
    [210, 58, 340, 22],
    [80, 30, 430, 21],
    [-20, -34, 330, 20],
    [-40, -20, 190, 20],
  ],
];
export const RACE_COURSES = RACES.length;
/** The way of the heavy load, away from the entrance, and the one of the young bees, out into the open and home again. */
const LOAD_WAY: Ring[] = [
  [0, 8, 46, 17],
  [-52, -2, 92, 17],
  [-66, -20, 152, 17],
];
const CONVOY_WAY: Ring[] = [
  [0, 6, 52, 17],
  [62, 12, 92, 18],
  [84, 22, 160, 18],
  [0, 30, 196, 18],
  [-82, 20, 150, 18],
  [-40, 8, 82, 18],
];
/** The way of a single bee with three young ones: a smaller round, which ends at the entrance. */
const YOUNG_WAY: Ring[] = [
  [-36, 4, 60, 18],
  [-92, 10, 128, 18],
  [-30, 26, 196, 18],
  [64, 14, 150, 18],
  [10, 4, 46, 17],
];
/** Ways of the adventures: from the fallen log in the field to the hive, and from the hive to the hollow tree behind it. */
const WAY_HOME: Ring[] = [
  [64, -44, 586, 18],
  [126, -24, 482, 18],
  [58, -4, 372, 18],
  [-52, 12, 272, 18],
  [-58, 14, 152, 18],
  [0, 4, 44, 16],
];
const WAY_TO_HOLLOW: Ring[] = [
  [0, 6, 52, 17],
  [110, 20, 10, 18],
  [150, 34, -190, 20],
  [150, 44, -460, 21],
  [170, 54, -800, 21],
  [214, 58, -1203, 18],
];
/** The way of a heavy load away from the hole of that tree. */
const LOAD_WAY_AT_HOLLOW: Ring[] = [
  [210, 62, -1183, 17],
  [252, 52, -1128, 17],
  [255, 34, -1067, 17],
];
/**
 * Where a heavy load lies at first: on the landing board, or across the hole of the tree. And where it is dropped, in the
 * same form, except that its height is the one above the ground.
 */
const LOADS: { start: readonly [sideways: number, up: number, forward: number]; end: Ring }[] = [
  { start: [0, -5.4, 5], end: [-20, 8, 214, CARRY.near] },
  { start: [218.1, 53.4, -1227.6], end: [198, 8, -1014, CARRY.near] },
];
/** Above the fallen log in the field: there the way home begins. */
const LOG: readonly [sideways: number, up: number, forward: number] = [0, -63, 688];
/** One round about the tree: height of each ring above the entrance. */
const PATROL_HEIGHTS = [6, 16, 22, 14, 4];
const PATROL_DISTANCE = 104;
const PATROL_RING_RADIUS = 19;
/** Low over the pond, through the lane in the reeds: height above the water. */
const SKIMMING = { rings: LANE.points, height: 6.5, radius: 8.5 } as const;
/** In front of the entrance, in cm. */
const OUTSIDE = 6;
/** No ring of the other flights is lower than this above the ground. */
const MIN_HEIGHT = 18;

/** The ways of each flight. All ways of one flight have the same number of rings; the course of a task says which one it is. */
const WAYS: Record<string, readonly (readonly Ring[])[]> = {
  orient: [ORIENTATION_FLIGHT],
  race: RACES,
  relay: [...RACES, WAY_TO_HOLLOW],
  ringrace: RACES,
  carry: [LOAD_WAY, LOAD_WAY_AT_HOLLOW],
  convoy: [CONVOY_WAY, WAY_HOME, WAY_TO_HOLLOW],
  young: [YOUNG_WAY],
};
/** The courses that only an adventure leads over, see adventures.ts. */
export const STORY_COURSES = {
  relayToHollow: RACES.length,
  loadAtHollow: 1,
  convoyHome: 1,
  convoyToHollow: 2,
} as const;

/** Where a way begins that does not lead away from the hive, by its course. */
const FAR_STARTS: Record<string, Record<number, readonly [sideways: number, up: number, forward: number]>> = {
  carry: { [STORY_COURSES.loadAtHollow]: LOADS[STORY_COURSES.loadAtHollow]!.start },
  convoy: { [STORY_COURSES.convoyHome]: LOG },
};

/** Number of rings of each flight. */
export const RINGS: Record<string, number> = {
  ...Object.fromEntries(Object.entries(WAYS).map(([flight, [way]]) => [flight, way!.length])),
  patrol: PATROL_HEIGHTS.length,
  skim: SKIMMING.rings,
};

/** The end of the load that one of the two takes: the first one the left end, seen from the hive. */
export function loadHandle(world: World, seat: 0 | 1, course = 0): [number, number, number] {
  const entrance = world.gate(0);
  const [sideways, up, forward] = (LOADS[course] ?? LOADS[0]!).start;
  const side = seat === 0 ? 0.5 : -0.5;
  return [entrance[0] + sideways + side * CARRY.length, entrance[1] + up, entrance[2] + forward];
}

/** Where the load is dropped. */
export function loadGoal(world: World, course = 0): Ring {
  const entrance = world.gate(0);
  const [sideways, aboveGround, forward, radius] = (LOADS[course] ?? LOADS[0]!).end;
  const x = entrance[0] + sideways;
  const z = entrance[2] + forward;
  return [x, world.height(x, z) + aboveGround, z, radius];
}

function patrolRing(entranceY: number, index: number): Ring {
  const angle = Math.PI / 2 + ((index + 1) / PATROL_HEIGHTS.length) * Math.PI * 2;
  return [
    HIVE.x + Math.cos(angle) * PATROL_DISTANCE,
    entranceY + PATROL_HEIGHTS[index % PATROL_HEIGHTS.length]!,
    HIVE.z + Math.sin(angle) * PATROL_DISTANCE,
    PATROL_RING_RADIUS,
  ];
}

function skimmingRing(index: number): Ring {
  const [x, z] = lanePoint(Math.min(index, SKIMMING.rings - 1));
  return [x, POND.level + SKIMMING.height, z, SKIMMING.radius];
}

/** Where a flight comes from on its way to the first ring: mostly out of the hive. */
export function wayStart(world: World, flight: string, course = 0): [number, number, number] {
  const start = FAR_STARTS[flight]?.[course];
  if (!start) return world.gate(OUTSIDE);
  const [x, y, z] = world.gate(0);
  return [x + start[0], y + start[1], z + start[2]];
}

/** course: which way it is. Older tasks have none. A race of two goes through the same rings as that of one. */
export function ringAt(world: World, flight: string, index: number, course = 0): Ring {
  if (flight === 'skim') return skimmingRing(index);
  const entrance = world.gate(0);
  const rings = WAYS[flight]?.[course] ?? WAYS[flight]?.[0];
  if (!rings) return patrolRing(entrance[1], index);
  const [sideways, up, forward, radius] = rings[Math.min(index, rings.length - 1)]!;
  const x = entrance[0] + sideways;
  const z = entrance[2] + forward;
  return [x, Math.max(entrance[1] + up, world.height(x, z) + MIN_HEIGHT), z, radius];
}
