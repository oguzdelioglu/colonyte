// What is left of a week in the honey league and of a year of the colony: the best players, who are remembered, and what
// they get for it. The server plays by these numbers, the page and the guide show them.
import type { Seal } from './family.ts';
import { LOOKS, packStyle, styleOf } from './lineage.ts';

/** What players take part in just by playing. */
export const CONTESTS = ['week', 'year'] as const;
export type Contest = (typeof CONTESTS)[number];

/** So many places are remembered for good. */
export const BEST_PLACES = 3;
/** Weeks and years of which the page shows the best. */
export const SHOWN_WEEKS = 9;
export const SHOWN_YEARS = 6;

/** Points for the lineage: of the best places, and of the others up to `until`. */
export const PRIZES: Record<Contest, { best: readonly number[]; others: number; until: number }> = {
  week: { best: [2000, 1200, 800], others: 300, until: 10 },
  year: { best: [200, 120, 80], others: 0, until: BEST_PLACES },
};
export function prizeFor(contest: Contest, place: number): number {
  const { best, others, until } = PRIZES[contest];
  return best[place - 1] ?? (place > 0 && place <= until ? others : 0);
}

/** Whoever has earned fewer points in a year of the colony has no place in it. */
export const MIN_YEAR_POINTS = 200;

// ---- the crown ----

/** The best player of last week wears it for a week, in place of a flower. It follows after those that can be chosen. */
export const CROWN_LOOK = LOOKS.flower.length + 1;
export const crownStyle = (style: number) =>
  packStyle({
    crest: styleOf(style, 'crest'),
    shimmer: styleOf(style, 'shimmer'),
    trail: styleOf(style, 'trail'),
    flower: CROWN_LOOK,
  });

// ---- what the page is told ----

export interface Champion {
  place: number;
  name: string;
  /** 0 bee, 1 hornet */
  kind: number;
  points: number;
  /** It is the player who asks. */
  me?: 1;
}

/** The colony at the end of a year, and what has happened in it. */
export interface YearFigures {
  pop: number;
  /** levels of honey in the cells */
  honey: number;
  swarms: number;
  /** young queens that have hatched */
  queens: number;
  /** events of the meadow */
  won: number;
  lost: number;
  /** hornets that have fallen */
  foes: number;
  /** the nest of the hornets: its storeys and its prey */
  storeys: number;
  prey: number;
}

/** What a player is told when a week or a year is over. */
export interface Outcome {
  /** number of the week (see shared/ranking.ts) or of the year, counted from the first one that was written down */
  no: number;
  /** 0: the player has taken no part */
  place: number;
  points: number;
  players: number;
  /** points for the lineage */
  prize: number;
  top: Champion[];
}
export interface YearOutcome extends Outcome {
  figures: YearFigures;
  /** No year before has ended with so much honey. */
  record?: 1;
}

export interface PastWeek {
  no: number;
  top: Champion[];
  /** The best family. Its name is '' when players have found it bad. */
  family: (Seal & { name: string; points: number }) | null;
}
export interface PastYear {
  no: number;
  /** seconds since 1970 */
  at: number;
  top: Champion[];
  figures: YearFigures;
}
/** The year that is going on. */
export interface RunningYear {
  no: number;
  /** seconds until it ends, to the minute */
  left: number;
  top: Champion[];
  me: { place: number; points: number } | null;
}
/** How often an account has come first, second and third. */
export type Trophies = Record<Contest, number[]>;

export interface Past {
  now: RunningYear;
  weeks: PastWeek[];
  years: PastYear[];
  /** Null without an account. */
  trophies: Trophies | null;
}
