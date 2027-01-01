// The goals of a week: three for every player, and one for every family. They count what players do anyway, and what they
// bring goes to the lineage, not to the league. Weeks begin on Monday at 0:00 UTC, as in the league.
import type { Side } from './lineage.ts';

/** What can be counted: names of the counters of a life (`joint`: tasks for two), each with the number that is asked for. */
export const GOALS = {
  duty: 15,
  flowers: 30,
  feed: 20,
  build: 10,
  clean: 20,
  dance: 3,
  hunt: 5,
  rescue: 2,
  dodge: 6,
  event: 2,
  joint: 3,
  nestfood: 6,
  prey: 4,
  loot: 3,
} as const;
export type GoalKind = keyof typeof GOALS;
export const GOAL_KINDS = Object.keys(GOALS) as GoalKind[];

/** One goal out of each row: some tasks, a piece of everyday work, and something to dare. */
export const GOAL_ROWS: Record<Side, readonly (readonly GoalKind[])[]> = {
  bee: [['duty'], ['flowers', 'feed', 'build', 'clean'], ['dance', 'hunt', 'rescue', 'dodge', 'event', 'joint']],
  hornet: [['duty'], ['hunt', 'nestfood'], ['prey', 'loot', 'dodge', 'joint']],
};
export const GOALS_A_WEEK = 3;
/** New players get smaller goals: below this level of the lineage, this share. */
export const BEGINNER = { below: 5, share: 0.5 } as const;
export const goalSize = (kind: GoalKind, level: number) =>
  Math.max(1, Math.round(GOALS[kind] * (level < BEGINNER.below ? BEGINNER.share : 1)));

/** Points for the lineage when an own goal is reached. */
export const GOAL_POINTS = 250;

/** An own goal: what is counted, how many it takes, and how many there are. */
export interface Goal {
  k: GoalKind;
  n: number;
  c: number;
}

// ---- the goal of a family ----
/** What a family can be asked for, and how much of it for every member who was there lately. */
export const FAMILY_GOALS = { duty: 12, joint: 3, flowers: 24, feed: 16, build: 8, hunt: 4 } as const;
export type FamilyGoalKind = keyof typeof FAMILY_GOALS;
/** Goals that hornets can help with as well. */
export const SHARED_FAMILY_GOALS: readonly FamilyGoalKind[] = ['duty', 'joint', 'hunt'];
/** It counts members who were there in the last `days`, at least two and at most six of them. */
export const FAMILY_GOAL_SIZE = { days: 14, least: 2, most: 6 } as const;
/** Points for the lineage of everybody who has helped, and for the family. */
export const FAMILY_GOAL_POINTS = { lineage: 500, family: 1500 } as const;

export interface FamilyGoal {
  k: FamilyGoalKind;
  n: number;
  c: number;
}

/** What a player is told about the week. */
export interface GoalsView {
  /** Empty until the lessons are finished. */
  own: Goal[];
  /** Points that goals have brought to the lineage, in all. */
  won: number;
  /** Seconds until the next goals. */
  left: number;
}
