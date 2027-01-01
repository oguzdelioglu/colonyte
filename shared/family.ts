// Families: up to twelve players, bees and hornets, who belong together for good. They share a corner of the comb, a goal
// every week, and a level that only they can raise. The server plays by these numbers, the page and the guide show them.
import type { FamilyGoal, FamilyGoalKind } from './goals.ts';
import { CELLS_PER_SIDE, COMB } from './world/landmarks.ts';

/** Players in one family at most. On the board of the week a family needs at least two. */
export const FAMILY_SIZE = 12;
export const RANKED_FAMILY_SIZE = 2;
/** Characters of its name. */
export const FAMILY_NAME_LENGTH = 24;
/** Seconds to answer when somebody asks the player into a family. */
export const FAMILY_ASK_SECONDS = 45;
/**
 * Two players who have been side by side for so long are asked whether they want to be a family: at home, which means in
 * the same network, or apart from each other (s). Without an answer they are asked once more after `again` times as long.
 */
export const FAMILY_OFFER = { home: 15 * 60, apart: 45 * 60, again: 4 } as const;
/** Lines of the chronicle that a family keeps, and that a page is told. */
export const CHRONICLE = { kept: 80, shown: 30 } as const;
/** Whoever was away for longer than this is told what has happened, in seconds. */
export const AWAY_NEWS_AFTER = 3600;

// ---- the seal ----
/** What stands on it, and the number of colours. Stored as positions: new ones come at the end. */
export const EMBLEMS = [
  'flower',
  'heart',
  'leaf',
  'drop',
  'star',
  'moon',
  'sun',
  'flame',
  'wing',
  'snow',
  'crown',
  'pair',
] as const;
export type Emblem = (typeof EMBLEMS)[number];
export const SEAL_COLORS = 8;

/** The seal of a family as it is stored and sent: positions in `EMBLEMS` and in the colours. */
export interface Seal {
  emblem: number;
  color: number;
}

// ---- level ----
/** Points of the first level. Level n needs n² times as much. Everything that members earn for the league counts. */
export const FIRST_FAMILY_LEVEL_POINTS = 200;
export const familyLevel = (points: number) => Math.floor(Math.sqrt(Math.max(0, points) / FIRST_FAMILY_LEVEL_POINTS));
export const pointsForFamilyLevel = (level: number) => FIRST_FAMILY_LEVEL_POINTS * level * level;
/** Levels that give the seal a finer rim: leaves, silver, gold, and a wreath of light. */
export const RIMS_AT = [5, 15, 30, 50] as const;
export const rimFor = (level: number) => RIMS_AT.filter((from) => level >= from).length;

// ---- the corner on the comb ----
/** Cells around the seal, in two rings. Every level lights one of them. */
export const CORNER_CELLS = 30;
export const litCells = (level: number) => Math.min(CORNER_CELLS, level);

/**
 * The corners lie at both ends of the inner combs, beside the brood nest. Those near the entrance come first, but the
 * lowest of all last: the bees build downwards, and there the comb is often not finished.
 */
const COLUMNS = [52, 7] as const;
const ROWS = [26, 40, 54, 68, 12] as const;
const SIDES = [2, 3, 1, 4] as const;
export const CORNERS = COLUMNS.length * ROWS.length * SIDES.length;

/** The cell in the middle of a corner. */
export function cornerCell(corner: number): number {
  const perEnd = ROWS.length * SIDES.length;
  const end = Math.floor(corner / perEnd) % COLUMNS.length;
  const row = Math.floor((corner % perEnd) / SIDES.length);
  const side = corner % SIDES.length;
  return SIDES[side]! * CELLS_PER_SIDE + ROWS[row]! * COMB.cols + COLUMNS[end]!;
}

/** The members sleep around the seal like the petals of a flower, this far from its middle (cm). */
export const BED_RADIUS = 3;
/**
 * The bed of the member with this number, as an angle from the top: to the right, to the left, and so on downwards. Two
 * members lie side by side.
 */
export const bedAngle = (n: number) =>
  (((n - 1) >> 1) + 0.5) * ((Math.PI * 2) / FAMILY_SIZE) * (((n - 1) & 1) === 0 ? 1 : -1);

// ---- what the page is told ----
/** A member: number in the family (1 to 12, it stays), name, its being in the world or 0, what it was last, its look. */
export type Relative = readonly [n: number, name: string, id: number, kind: number, style: number];

/** What a page always knows about the family of its player. */
export interface FamilyNow extends Seal {
  name: string;
  level: number;
  /** See `cornerCell`. */
  corner: number;
  /** Number of the player. */
  n: number;
  /** The player is the head of the family: can change name and seal, and can take others out. */
  head?: 1;
  goal: FamilyGoal;
  members: Relative[];
}

export interface FamilyMember {
  n: number;
  name: string;
  /** See `Kind`: what the member was last. */
  kind: number;
  /** The being in the world, or 0 while the member is not here. */
  id: number;
  /** When the member was last here, in seconds since 1970. */
  seen: number;
  /** Level of the lineage. */
  kin: number;
  /** Points of this week for the family, and in all. */
  week: number;
  points: number;
  /** What the member has done for the goal of this week. */
  share: number;
}

/**
 * founded, joined, left, removed, renamed: about the family, `by` a member. played, life, kin: what a member has reached.
 * level, goal: what all have reached together.
 */
export type ChronicleKind =
  'founded' | 'joined' | 'left' | 'removed' | 'renamed' | 'played' | 'life' | 'kin' | 'level' | 'goal';

/** One line of the chronicle. */
export interface ChronicleLine {
  /** seconds since 1970 */
  at: number;
  k: ChronicleKind;
  by: string;
  /** played: points of the visit, life: age in days, kin and level: the level, goal: how much was needed */
  n: number;
  /** goal: what was counted; renamed: the new name */
  what: string;
}

/** Everything that the window of the family shows. */
export interface FamilyView extends FamilyNow {
  /** seconds since 1970 */
  founded: number;
  points: number;
  /** Points of this week, and the place on the board; 0: none. */
  week: number;
  place: number;
  /** The head of the family first, then in the order in which they came. */
  list: FamilyMember[];
  /** The latest line first. */
  chronicle: ChronicleLine[];
}

/** What becomes of a request, and what happens in the family. It comes with a name. */
export type FamilyNews =
  | 'asked'
  | 'agreed'
  | 'declined'
  | 'busy'
  | 'closed'
  | 'gone'
  | 'full'
  | 'wait'
  | 'badName'
  | 'founded'
  | 'joined'
  | 'youJoined'
  | 'left'
  | 'youLeft'
  | 'removed'
  | 'youRemoved'
  | 'here'
  | 'changed'
  | 'reported';

/** Somebody whom a member can ask into the family. */
export interface FamilyCandidate {
  id: number;
  name: string;
  kind: number;
  /** In the party, a friend, in the same network, or just somebody of the same side. */
  how: 'party' | 'friend' | 'home' | 'near';
  /** Has a family already. */
  busy?: 1;
}

/** What has happened while a member was away. */
export interface AwayNews {
  /** seconds */
  away: number;
  /** Who has earned how many points, the most first. */
  played: { by: string; n: number }[];
  /** Level now, and how many of them are new. */
  level: number;
  up: number;
  /** The goal that was reached meanwhile. */
  goal: FamilyGoalKind | null;
  joined: string[];
}

/** A family that has somebody here: its corner, emblem, colour and level, and the beings that belong to it. */
export type FamilyHere = readonly [
  corner: number,
  emblem: number,
  color: number,
  level: number,
  beings: readonly number[],
];

// ---- the board of the week ----
/** Rows of the board, and points that a family needs to be on it. */
export const FAMILY_BOARD_SIZE = 50;
export const MIN_FAMILY_POINTS = 50;
/** After so many reports nobody else sees the name of a family, until the admin has looked at it. */
export const REPORTS_TO_HIDE = 3;

export interface RankedFamily extends Seal {
  /** Names the family in a report. */
  id: number;
  /** '' when it is hidden. */
  name: string;
  level: number;
  members: number;
  points: number;
  /** Members who are in the meadow now. */
  here: number;
  /** It is the family of the player who asks. */
  me?: 1;
}

export interface FamilyBoard {
  top: RankedFamily[];
  /** Number of families on the board. */
  families: number;
  /** The own family: its place (0: too few points) and points. Null without one. */
  me: { place: number; points: number } | null;
}
