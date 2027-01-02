// Flights through rings: orientation flight, patrol around the hive and race. The server counts the passes, the client draws the rings.
import { CARRY } from './joint.ts';
import { HIVE, type World } from './world.ts';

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
/** Where the heavy load lies at first, on the landing board, and where it is dropped, in the same form. */
const LOAD_START = [0, -5.4, 5] as const;
const LOAD_END: Ring = [-20, 8, 214, CARRY.near];
/** One round about the tree: height of each ring above the entrance. */
const PATROL_HEIGHTS = [6, 16, 22, 14, 4];
const PATROL_DISTANCE = 104;
const PATROL_RING_RADIUS = 19;
/** No ring of the other flights is lower than this above the ground. */
const MIN_HEIGHT = 18;

/** Number of rings of each flight. */
export const RINGS: Record<string, number> = {
  orient: ORIENTATION_FLIGHT.length,
  patrol: PATROL_HEIGHTS.length,
  race: RACES[0]!.length,
  relay: RACES[0]!.length,
  ringrace: RACES[0]!.length,
  carry: LOAD_WAY.length,
  convoy: CONVOY_WAY.length,
};
/** Flights through the rings of a race. */
const RACING = new Set(['race', 'relay', 'ringrace']);
const OTHER_WAYS: Record<string, readonly Ring[]> = {
  orient: ORIENTATION_FLIGHT,
  carry: LOAD_WAY,
  convoy: CONVOY_WAY,
};

/** The end of the load that one of the two takes: the first one the left end, seen from the hive. */
export function loadHandle(world: World, seat: 0 | 1): [number, number, number] {
  const entrance = world.gate(0);
  const [sideways, up, forward] = LOAD_START;
  const side = seat === 0 ? 0.5 : -0.5;
  return [entrance[0] + sideways + side * CARRY.length, entrance[1] + up, entrance[2] + forward];
}

/** Where the load is dropped. */
export function loadGoal(world: World): Ring {
  const entrance = world.gate(0);
  const [sideways, aboveGround, forward, radius] = LOAD_END;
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

/** course: which race it is. Older tasks have none. A race of two goes through the same rings. */
export function ringAt(world: World, flight: string, index: number, course = 0): Ring {
  const entrance = world.gate(0);
  const rings = RACING.has(flight) ? (RACES[course] ?? RACES[0]!) : OTHER_WAYS[flight];
  if (!rings) return patrolRing(entrance[1], index);
  const [sideways, up, forward, radius] = rings[Math.min(index, rings.length - 1)]!;
  const x = entrance[0] + sideways;
  const z = entrance[2] + forward;
  return [x, Math.max(entrance[1] + up, world.height(x, z) + MIN_HEIGHT), z, radius];
}
