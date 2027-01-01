// The honey league: points for everything a player does, in a week and since the beginning. Bots take no part.
import type { FamilyBoard } from './family.ts';
import type { Champion, Past } from './results.ts';

/** Experience as it is shown: whole numbers that grow visibly with every piece of work. */
export const POINTS_PER_XP = 10;
/** Whoever has fewer points is not on the board yet. */
export const MIN_POINTS = 50;
/** Rows of a board. */
export const BOARD_SIZE = 100;
/** Rows that are sent to someone who does not look at the board. */
export const SHORT_BOARD_SIZE = 10;
/** Deeds that are told about one player: the most frequent ones. */
export const SHOWN_DEEDS = 3;

/** The tiers of a board, from the throne down, each with its first place. The last one ends with the board. */
export const TIERS = [
  { key: 'throne', from: 1 },
  { key: 'crown', from: 2 },
  { key: 'royal', from: 4 },
  { key: 'gold', from: 11 },
  { key: 'silver', from: 31 },
  { key: 'bronze', from: 61 },
] as const;
export type Tier = (typeof TIERS)[number]['key'];

/** Position in the tiers for a place, or -1 without one. */
export const tierIndex = (place: number) =>
  place > BOARD_SIZE ? -1 : TIERS.findLastIndex(({ from }) => place >= from);
export const tierOf = (place: number): Tier | null => TIERS[tierIndex(place)]?.key ?? null;
/** The last place of a tier. */
export const lastPlaceOf = (index: number) => (TIERS[index + 1]?.from ?? BOARD_SIZE + 1) - 1;

/** Points from which a player carries each title, from egg to legend. */
export const TITLE_POINTS = [0, 100, 400, 1000, 2500, 6000, 15000, 40000, 100000, 250000, 500000] as const;
/** Position in the titles for a number of points. */
export const titleFor = (points: number) => TITLE_POINTS.findLastIndex((from) => points >= from);

/** What the board tells about a player beside the points. The names are those of the counters of a life. */
export const DEEDS = ['duty', 'flowers', 'feed', 'build', 'hunt', 'rescue', 'dance', 'nestfood'] as const;
export type Deed = (typeof DEEDS)[number];

const WEEK_S = 604800;
/** The first Monday after the epoch. */
const FIRST_MONDAY_S = 345600;

/** Number of the week that contains a moment (seconds since 1970). Weeks begin on Monday at 0:00 UTC. */
export const weekOf = (seconds: number) => Math.floor((seconds - FIRST_MONDAY_S) / WEEK_S);
export const endOfWeek = (week: number) => FIRST_MONDAY_S + (week + 1) * WEEK_S;

export type Period = 'week' | 'all';

/** One player on a board. */
export interface RankedPlayer {
  name: string;
  /** 0 bee, 1 hornet: the side with more points. */
  kind: number;
  points: number;
  /** Position in the titles. It follows all points, also on the board of the week. */
  title: number;
  /** The job with the most points. */
  job: string;
  deeds: Partial<Record<Deed, number>>;
  lives: number;
  online?: 1;
  /** It is the player who asks. */
  me?: 1;
}

/** Where the asking player stands on a board. */
export interface Standing {
  /** 0: too few points to be on the board. */
  place: number;
  points: number;
  /** The player right ahead, or for the leader the one right behind. */
  rival: { name: string; points: number } | null;
}

/** A row further down on the board. */
export interface Neighbour extends Pick<RankedPlayer, 'name' | 'kind' | 'points' | 'title' | 'online' | 'me'> {
  place: number;
}

export interface Board {
  top: RankedPlayer[];
  /** Number of players on the board. */
  players: number;
  me: Standing | null;
  /** The own row with the players right ahead and right behind, for someone who is on the board but not in `top`. */
  near?: Neighbour[];
}

export interface Ranking {
  /** Seconds until the week ends. */
  left: number;
  week: Board;
  all: Board;
  /** The best player of last week. */
  champion: Champion | null;
  /** Only for somebody who looks at the boards. */
  families?: FamilyBoard;
  past?: Past;
}
