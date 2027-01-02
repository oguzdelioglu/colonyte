// Numbers of the tasks and of resting: the server plays by them, the guide prints them.

/** 1 calm, 2 risky, 3 deadly. */
export type Risk = 1 | 2 | 3;
/** Reward for a finished task. It gives energy and health, so that a starving player recovers by working. */
export const REWARD = { energy: 10, hp: 6, xp: 4 } as const;
/** Reward by risk: risky work pays more. */
export const REWARDS = { 1: REWARD, 2: { energy: 15, hp: 10, xp: 9 }, 3: { energy: 25, hp: 16, xp: 18 } } as const;
/** Tasks that are not listed are calm. */
export const DUTY_RISK: Record<string, Risk> = {
  mantis: 3,
  lizard: 3,
  dragonfly: 3,
  crab: 2,
  ant: 2,
  dodge: 2,
  dew: 2,
  defend: 2,
  prey: 2,
  bite: 2,
  loot: 3,
  water: 2,
  inspect: 2,
  stray: 2,
  cobweb: 2,
  skim: 2,
  // tasks for two, see shared/joint.ts
  relay: 2,
  mouth: 2,
  find: 2,
  carry: 2,
  lantern: 2,
  convoy: 2,
  duet: 2,
  decoy: 3,
  cluster: 2,
  harvest: 2,
  ringrace: 2,
  pollenrace: 2,
  tag: 2,
  trail: 2,
  care: 2,
  wake: 2,
};
/** Energy that resting and drinking water can restore: enough to reach home or a flower, not enough to be full. */
export const REST = 45;
export const SIP = 60;

// ---- new players ----
/** Hornets and robbers leave a player alone for the first `protectedFor` seconds in the game, with open lessons for up to
 *  `longest`. Attacking one of them suspends that for `provoked` seconds. Animals of the meadow do `damage` of their
 *  damage at the very beginning, and all of it when the protection is over. */
export const NEWCOMER = { protectedFor: 2 * 3600, longest: 4 * 3600, provoked: 120, damage: 0.45 } as const;

// ---- children ----
/** The profile of a child takes this share of the damage. What else is different: see server/game/children.ts. */
export const CHILD = { damage: 0.5 } as const;

// ---- warming a friend ----
/**
 * A friend warms whoever is too cold to take off, up to `until` °C. After that both keep the warmth for `cosy` seconds:
 * they cool down `slower` times as slowly, and so do two who sit within `huddle` cm of each other.
 */
export const WARMTH = { until: 33, cosy: 60, slower: 2.5, huddle: 8 } as const;

// ---- work that a party shares ----
/**
 * Every further one makes the goal grow by `more`. The whole reward goes to everyone who has done a part of it, or is
 * within `near` cm of somebody who has, and has done anything at all in the last `active` seconds.
 */
export const TEAM = { more: 0.6, near: 400, active: 45 } as const;

// ---- timed work ----
/** Seconds one unit of timed work takes at skill 1. A unit needs its own key press. */
export const WORK = {
  clean: 2.4,
  take: 1.8,
  feed: 2,
  build: 2.4,
  ripen: 3.6,
  groom: 2.6,
  queen: 2.2,
  give: 2.2,
  rescue: 4,
  nest: 2.6,
  loot: 2.4,
  repair: 2.6,
  royal: 2.4,
  uncap: 2.2,
  snow: 2.4,
  thaw: 3.4,
  draw: 1.6,
  unload: 1.6,
  sniff: 1.3,
} as const;
/** The bright zone: where it may start (fraction of the ring), how long it stays open (s) and its size limits.
 *  Past the zone the work slows down to `drag`. `grace` forgives a release that is this close to either edge. */
export const BRIGHT_ZONE = { from: 0.5, to: 0.68, open: 0.44, min: 0.14, max: 0.26, drag: 0.35, grace: 0.025 } as const;
/** Experience for a well-timed release and for work that was merely held to the end; energy for good timing. */
export const GRADE = { fine: 1.4, plain: 0.7, energy: 1.5 } as const;
