// The lineage of a player: what stays when a bee dies. Every point that was ever earned raises its level. A level gives
// a point for the tree of inheritance, and some open more places for abilities or a new look. The server plays by these
// numbers, the client and the guide show them.
import type { Adventure } from './adventures.ts';
import { Kind, MAX_PERKS } from './constants.ts';

// ---- level ----
/** Points of the first level. Level n needs n² times as much: the first ones come within minutes, the late ones are a goal. */
export const FIRST_LEVEL_POINTS = 50;
export const lineageLevel = (points: number) => Math.floor(Math.sqrt(Math.max(0, points) / FIRST_LEVEL_POINTS));
/** Points at which a level begins. */
export const pointsForLevel = (level: number) => FIRST_LEVEL_POINTS * level * level;
/** The level fits into one byte of a snapshot. */
export const MAX_SHOWN_LEVEL = 255;
/** A player whose lineage is more than this many levels lower is no fair opponent: the fight gives no points. */
export const FAIR_LEVELS = 20;

// ---- sides ----
export const SIDES = ['bee', 'hornet'] as const;
export type Side = (typeof SIDES)[number];
export const sideOf = (kind: number): Side => (kind === Kind.hornet ? 'hornet' : 'bee');

// ---- the tree of inheritance ----
export const BRANCHES = ['wing', 'sting', 'honey', 'hive', 'endurance', 'claw'] as const;
export type Branch = (typeof BRANCHES)[number];
export const BRANCHES_OF: Record<Side, readonly Branch[]> = {
  bee: ['wing', 'sting', 'honey', 'hive', 'endurance'],
  hornet: ['wing', 'claw', 'endurance'],
};
export const BRANCH_POINTS = 10;
/** With so many points in a branch its two gifts begin to work. */
export const GIFT_AT = [5, 10] as const;
/** Points in each branch. Stored in the profile: the names must not change. */
export type Tree = Partial<Record<Branch, number>>;

export const pointsIn = (tree: Tree, branch: Branch) => Math.max(0, Math.min(BRANCH_POINTS, tree[branch] ?? 0));
export const spentPoints = (tree: Tree, side: Side) =>
  BRANCHES_OF[side].reduce((sum, branch) => sum + pointsIn(tree, branch), 0);
/** Every level gives a point to both sides, until their branches are full. */
export const allPoints = (level: number, side: Side) => Math.min(level, BRANCHES_OF[side].length * BRANCH_POINTS);
export const freePoints = (tree: Tree, level: number, side: Side) =>
  Math.max(0, allPoints(level, side) - spentPoints(tree, side));

/** Gives all free points to the branches with the fewest, so that the tree grows evenly. */
export function spread(tree: Tree, level: number, side: Side): Tree {
  const grown = { ...tree };
  for (let left = freePoints(grown, level, side); left > 0; left--) {
    const thinnest = BRANCHES_OF[side].reduce((best, branch) =>
      pointsIn(grown, branch) < pointsIn(grown, best) ? branch : best,
    );
    grown[thinnest] = pointsIn(grown, thinnest) + 1;
  }
  return grown;
}

/** What a full branch does, as shares. Every point adds a tenth of it. */
export const BOON = {
  wing: { speed: 0.08, energy: 0.25 },
  sting: { damage: 0.12, wounds: 0.11 },
  honey: { load: 0.25, gathering: 0.25 },
  hive: { work: 0.25 },
  endurance: { heat: 0.25, hunger: 0.25, recovery: 0.25 },
  claw: { damage: 0.12, wounds: 0.11 },
} as const satisfies Record<Branch, Record<string, number>>;

/** The gifts of the branches. */
export const GIFT = {
  /** rain makes the wings no wetter than this (0..1): it never forces them down */
  rain: 0.4,
  /** factor on the time to strike back after a dodge */
  riposte: 1.5,
  /** a sting that lands makes the dash ready, at most once in so many seconds */
  springBack: 5,
  /** how far away a full flower can be to be marked, in cm, and how many are */
  flowers: { reach: 420, count: 6, nectar: 0.8 },
  /** factor on the chance to find golden dew */
  gold: 2,
  /** factor on the work of the bees next to it, and how near that is, in cm */
  company: { work: 1.15, reach: 12 },
  /** more time for a rescue, in seconds */
  wounded: 30,
  /** more days of a life */
  days: 5,
  /** prey that a hornet carries at once */
  prey: 2,
} as const;

/** Share of the experience in every job that passes on to the next life. */
export const INHERITED_SHARE = 0.5;

// ---- abilities of a life ----
/** Experience gained within one life at which the next ability can be chosen. What was inherited does not count. */
export const ABILITY_AT = [15, 50, 110, 200, 320, 480, 680, 900] as const;
/** Levels of the lineage that open a further place for an ability. */
export const PLACE_AT = [15, 30] as const;
export const abilityPlaces = (level: number) => MAX_PERKS + PLACE_AT.filter((from) => level >= from).length;
/** Number of abilities that a life has earned by now. */
export const earnedAbilities = (experience: number, level: number) =>
  Math.min(abilityPlaces(level), ABILITY_AT.filter((from) => experience >= from).length);
/** Share of the way to the next ability, 0..1, or 1 when there is none left. `has`: chosen and still to be chosen. */
export function wayToAbility(experience: number, level: number, has: number): number {
  if (has >= abilityPlaces(level)) return 1;
  const from = has > 0 ? ABILITY_AT[has - 1]! : 0;
  return Math.max(0, Math.min(1, (experience - from) / (ABILITY_AT[has]! - from)));
}

// ---- looks ----
/** Each look with the level that opens it. Players choose one for every place, or none. */
export const LOOKS = {
  crest: [
    ['leaf', 3],
    ['drop', 12],
    ['star', 24],
    ['moon', 40],
    ['sun', 70],
  ],
  shimmer: [
    ['honey', 5],
    ['dew', 18],
    ['rose', 32],
    ['moss', 50],
    ['opal', 80],
  ],
  flower: [
    ['daisy', 8],
    ['poppy', 20],
    ['cornflower', 35],
    ['buttercup', 60],
    ['snowdrop', 90],
  ],
  trail: [
    ['gold', 10],
    ['blossom', 28],
    ['violet', 45],
    ['mint', 65],
    ['stars', 100],
  ],
} as const;
export type LookPlace = keyof typeof LOOKS;
export const LOOK_PLACES = Object.keys(LOOKS) as LookPlace[];
/** The chosen look of each place: 0 none, otherwise its position in `LOOKS` plus 1. Stored in the profile. */
export type Look = Partial<Record<LookPlace, number>>;

export const isLookOpen = (place: LookPlace, choice: number, level: number) =>
  choice === 0 || level >= (LOOKS[place][choice - 1]?.[1] ?? Number.POSITIVE_INFINITY);

const LOOK_BITS = 4;
/** The look in the two bytes of a snapshot. */
export const packStyle = (look: Look) =>
  LOOK_PLACES.reduce((sum, place, index) => sum | ((look[place] ?? 0) << (index * LOOK_BITS)), 0);
export const styleOf = (packed: number, place: LookPlace) =>
  (packed >> (LOOK_PLACES.indexOf(place) * LOOK_BITS)) & ((1 << LOOK_BITS) - 1);
/** The same look with another flower. */
export const withFlower = (packed: number, flower: number) =>
  packStyle({
    crest: styleOf(packed, 'crest'),
    shimmer: styleOf(packed, 'shimmer'),
    flower,
    trail: styleOf(packed, 'trail'),
  });

// ---- what a level opens ----
export interface Opening {
  /** a place for an ability */
  place?: number;
  look?: { place: LookPlace; choice: number };
}
/** What the levels above `before` up to `now` have opened, besides a point each. */
export function openedBetween(before: number, now: number): Opening[] {
  const isNew = (level: number) => level > before && level <= now;
  const places = PLACE_AT.filter(isNew).map((level): Opening => ({ place: abilityPlaces(level) }));
  const looks = LOOK_PLACES.flatMap((place) =>
    LOOKS[place].flatMap(([, level], index): Opening[] =>
      isNew(level) ? [{ look: { place, choice: index + 1 } }] : [],
    ),
  );
  return [...places, ...looks];
}

// ---- what the page is told ----
export interface LineageView {
  points: number;
  level: number;
  trees: Record<Side, Tree>;
  /** Whether the points of a side can be taken back: only between two lives. */
  open: Record<Side, boolean>;
  /** First times, see notebook.ts: the day of each entry, counted from 1970. */
  book: Record<string, number>;
  look: Look;
  /** Finished adventures. Each of them has brought a flower, see adventures.ts. */
  tales?: Adventure[];
  lives: number;
}

/** So many lives stay in the album: the latest ones, and the ones with the most points. */
export const ALBUM = { latest: 30, best: 30 } as const;

/** A finished life in the album. */
export interface AlbumEntry {
  id: number;
  kind: number;
  /** seconds since 1970 */
  ended: number;
  points: number;
  /** in days of a bee */
  age: number;
  cause: string;
}
