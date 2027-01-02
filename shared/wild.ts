// The wild: predators and prey of the meadow. The server, the display and the guide share these numbers.
import { Kind } from './constants.ts';
import { Rng } from './rng.ts';
import { distanceTo } from './world/landmarks.ts';
import { Zone } from './world/zones.ts';
import { FLOWERS, HIVE, treeRadius, type World } from './world.ts';

export type WildKey =
  'crab' | 'mantis' | 'dragonfly' | 'lizard' | 'moth' | 'ant' | 'grub' | 'mouse' | 'beetle' | 'butterfly';
export interface WildSpec {
  key: WildKey;
  hp: number;
  /** Distance at which it notices someone. */
  see: number;
  /** Distance its strike covers. */
  reach: number;
  /** Warning before the strike (s): the time to dodge. */
  aim: number;
  /** Damage of a strike. */
  dmg: number;
  /** Pause between two attacks (s). */
  cool: number;
  speed: number;
  /** Height of the body above the ground. */
  stand: number;
  /** Height of the point it hits with, above the body. */
  head: number;
  /** Experience for whoever kills it. */
  xp: number;
  /** Active at night as well. */
  night: boolean;
}
export const WILD: Record<number, WildSpec> = {
  [Kind.crab]: {
    key: 'crab',
    hp: 40,
    see: 4.2,
    reach: 3.4,
    aim: 0.95,
    dmg: 26,
    cool: 4,
    speed: 1.5,
    stand: 0.32,
    head: 0.3,
    xp: 10,
    night: true,
  },
  [Kind.mantis]: {
    key: 'mantis',
    hp: 150,
    see: 26,
    reach: 9,
    aim: 1.15,
    dmg: 50,
    cool: 4.5,
    speed: 4.5,
    stand: 1.6,
    head: 3.6,
    xp: 26,
    night: true,
  },
  [Kind.dragonfly]: {
    key: 'dragonfly',
    hp: 70,
    see: 130,
    reach: 6,
    aim: 0.85,
    dmg: 32,
    cool: 7,
    speed: 94,
    stand: 0.6,
    head: 0,
    xp: 18,
    night: false,
  },
  [Kind.lizard]: {
    key: 'lizard',
    hp: 120,
    see: 40,
    reach: 15,
    aim: 1,
    dmg: 58,
    cool: 6,
    speed: 42,
    stand: 0.85,
    head: 0.8,
    xp: 24,
    night: false,
  },
  [Kind.moth]: {
    key: 'moth',
    hp: 26,
    see: 6,
    reach: 0,
    aim: 0,
    dmg: 0,
    cool: 7,
    speed: 3.4,
    stand: 0.3,
    head: 0,
    xp: 8,
    night: true,
  },
  [Kind.ant]: {
    key: 'ant',
    hp: 16,
    see: 7,
    reach: 1.9,
    aim: 0.55,
    dmg: 9,
    cool: 1.5,
    speed: 6,
    stand: 0.2,
    head: 0.1,
    xp: 4,
    night: true,
  },
  [Kind.grub]: {
    key: 'grub',
    hp: 45,
    see: 0,
    reach: 0,
    aim: 0,
    dmg: 0,
    cool: 0,
    speed: 0.5,
    stand: 0.28,
    head: 0,
    xp: 5,
    night: true,
  },
  [Kind.mouse]: {
    key: 'mouse',
    hp: 420,
    see: 9,
    reach: 6.5,
    aim: 1.1,
    dmg: 30,
    cool: 3.4,
    speed: 11,
    stand: 1.25,
    head: 0.3,
    xp: 24,
    night: true,
  },
  // nobody can hurt it, see server/wild/beetle.ts
  [Kind.beetle]: {
    key: 'beetle',
    hp: 30,
    see: 7,
    reach: 0,
    aim: 0,
    dmg: 0,
    cool: 0,
    speed: 6.5,
    stand: 0.2,
    head: 0,
    xp: 0,
    night: true,
  },
  // whoever touches it harms it as little as it harms anybody, see server/wild/flutter.ts
  [Kind.butterfly]: {
    key: 'butterfly',
    hp: 10,
    see: 45,
    reach: 0,
    aim: 0,
    dmg: 0,
    cool: 0,
    speed: 37,
    stand: 0.5,
    head: 0,
    xp: 0,
    night: false,
  },
};
/** In the last moment of its warning the mouse no longer follows its victim (s). Then it hits everybody who is this near to
 *  the place it has aimed at (cm): who has run or flown away is safe. */
export const MOUSE_BITE = { lockSeconds: 0.45, radius: 2.5 } as const;
/** How dangerous a zone is (1 calm, 2 risky, 3 deadly) and who lives there. The order is that of ZONE_KEYS. */
export interface Ground {
  risk: 1 | 2 | 3;
  /** [kind, how many] */
  foes: [number, number][];
}
export const GROUNDS: Ground[] = [
  {
    risk: 1,
    foes: [
      [Kind.crab, 1],
      [Kind.grub, 3],
    ],
  },
  {
    risk: 2,
    foes: [
      [Kind.mantis, 2],
      [Kind.crab, 1],
    ],
  },
  {
    risk: 2,
    foes: [
      [Kind.lizard, 1],
      [Kind.crab, 1],
      [Kind.grub, 2],
    ],
  },
  {
    risk: 2,
    foes: [
      [Kind.crab, 2],
      [Kind.mantis, 1],
    ],
  },
  {
    risk: 1,
    foes: [
      [Kind.crab, 2],
      [Kind.grub, 2],
    ],
  },
  {
    risk: 3,
    foes: [
      [Kind.lizard, 1],
      [Kind.mantis, 1],
    ],
  },
  { risk: 3, foes: [[Kind.dragonfly, 2]] },
  { risk: 3, foes: [[Kind.ant, 6]] },
  { risk: 1, foes: [] },
  { risk: 1, foes: [] },
];
/** Predators that belong to a zone but are not placed by GROUNDS. */
const OTHER_PREDATORS: Record<number, number[]> = {
  [Zone.pond]: [Kind.frog],
  [Zone.forest]: [Kind.spider, Kind.hornet],
  [Zone.hive]: [Kind.hornet],
};
/** The inhabitants of a zone that the display warns about. Grubs are harmless. */
export const DWELLERS: Record<number, number[]> = Object.fromEntries(
  GROUNDS.map((ground, zone) => {
    const placed = ground.foes.map(([kind]) => kind).filter((kind) => kind !== Kind.grub);
    return [zone, [...placed, ...(OTHER_PREDATORS[zone] ?? [])]];
  }),
);

/** Centre and radius of the zones, in the order of ZONE_KEYS. */
export const AREAS: readonly { x: number; z: number; r: number }[] = [
  { x: 0, z: -230, r: 400 },
  { x: -780, z: 280, r: 380 },
  { x: 720, z: -160, r: 350 },
  { x: -240, z: 1250, r: 330 },
  { x: 330, z: 560, r: 300 },
  { x: -1250, z: -450, r: 330 },
  { x: 950, z: 800, r: 440 },
  { x: 900, z: -900, r: 500 },
  { x: 0, z: -700, r: 200 },
  { x: 0, z: 0, r: 2000 },
];

/** Honeydew: sweet drops that aphids leave on the trunk of a pine. */
export interface Dew {
  x: number;
  y: number;
  z: number;
  /** Direction away from the trunk. */
  nx: number;
  nz: number;
}
const DEW_SEED = 4187;
const DEW_TREES = 5;
/** The drops are on the side of the trunk that faces this point near the hive. */
const DEW_FACES = { x: 0, z: -620 } as const;

function placeDew(world: World): Dew[] {
  const random = new Rng(DEW_SEED);
  const pines = world.trees
    .filter((tree) => tree.pine && world.zone(tree.x, tree.z) === Zone.forest)
    .sort((a, b) => distanceTo(HIVE, a.x, a.z) - distanceTo(HIVE, b.x, b.z))
    .slice(0, DEW_TREES);
  return pines.map((tree) => {
    const angle = Math.atan2(DEW_FACES.z - tree.z, DEW_FACES.x - tree.x) + random.range(-0.5, 0.5);
    const height = random.range(34, 58);
    const radius = treeRadius(tree.r, tree.h, height);
    return {
      x: tree.x + Math.cos(angle) * radius,
      y: tree.y + height,
      z: tree.z + Math.sin(angle) * radius,
      nx: Math.cos(angle),
      nz: Math.sin(angle),
    };
  });
}

let cachedDew: Dew[] | null = null;
let cachedFor: World | null = null;
/** The spots with honeydew. They follow from the finished world and do not change it. */
export function dewSpots(world: World): Dew[] {
  if (cachedDew && cachedFor === world) return cachedDew;
  cachedDew = placeDew(world);
  cachedFor = world;
  return cachedDew;
}
/** Index of a spot with honeydew within reach, or -1. */
export const nearDew = (world: World, x: number, y: number, z: number, reach = 6.5) => {
  const spots = dewSpots(world);
  for (let i = 0; i < spots.length; i++) {
    const spot = spots[i]!;
    if ((spot.x - x) ** 2 + (spot.y - y) ** 2 + (spot.z - z) ** 2 < reach * reach) return i;
  }
  return -1;
};
/** The open flowers of a zone, without ivy, which grows too high up the trunks. */
export const blooms = (world: World, zone: number) =>
  world.flowers.filter(
    (flower) => flower.zone === zone && world.open[flower.species] && FLOWERS[flower.species]!.key !== 'ivy',
  );
