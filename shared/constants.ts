// All balance values of the game. 1 unit = 1 cm.

// ---- simulation ----
/** Steps per second and the length of one step (s). */
export const TICK = 30;
export const DT = 1 / TICK;
/** A snapshot is sent every so many steps. */
export const SNAP_EVERY = 2;
/** The world reaches from -WORLD_HALF to +WORLD_HALF on both axes. */
export const WORLD_HALF = 2000;
export const WORLD_SEED = 20260;

/** Input buttons (bits). */
export const Button = {
  up: 1,
  down: 2,
  sprint: 4,
  use: 8,
  attack: 16,
  guard: 32,
  warm: 64,
  dance: 128,
  vision: 256,
  /** Evasive dash. */
  dash: 512,
} as const;

// ---- creatures ----
export const Kind = {
  bee: 0,
  hornet: 1,
  queen: 2,
  spider: 3,
  frog: 4,
  bird: 5,
  crab: 6,
  mantis: 7,
  dragonfly: 8,
  lizard: 9,
  moth: 10,
  ant: 11,
  grub: 12,
  mouse: 13,
  // the page draws two things that are not alive as kinds 14 and 15
  beetle: 16,
  butterfly: 17,
} as const;
export type Kind = (typeof Kind)[keyof typeof Kind];
/** Stands for a robber bee wherever a message names the kind of an opponent. Its real kind is that of a bee. */
export const ROBBER = 20;

export interface MoveSpec {
  /** Flying speeds (cm/s): normal and sprinting. */
  cruise: number;
  sprint: number;
  /** Speeds on a surface (cm/s): normal and sprinting. */
  walk: number;
  run: number;
  /** How quickly the flight follows the wish (1/s). */
  accel: number;
  /** Radius of the body for collisions in flight. */
  radius: number;
  /** Height of the middle of the body above the surface it stands on. */
  stand: number;
  /** Size of the model. */
  scale: number;
  /** Flying speed inside a nest (cm/s). */
  hop: number;
}

/** Wild animals walk with their own logic. Only the measures of the body count: for falling when dead and hit effects. */
const wildBody = (stand: number, scale: number): MoveSpec => ({
  cruise: 0,
  sprint: 0,
  walk: 0,
  run: 0,
  accel: 1,
  radius: stand + 0.1,
  stand,
  scale,
  hop: 0,
});

export const MOVE: Record<number, MoveSpec> = {
  [Kind.bee]: { cruise: 45, sprint: 80, walk: 4.4, run: 8, accel: 3.6, radius: 0.5, stand: 0.38, scale: 0.4, hop: 15 },
  [Kind.hornet]: {
    cruise: 50,
    sprint: 95,
    walk: 5.4,
    run: 10,
    accel: 2.5,
    radius: 0.92,
    stand: 0.68,
    scale: 0.74,
    hop: 20,
  },
  [Kind.queen]: {
    cruise: 30,
    sprint: 30,
    walk: 1.6,
    run: 2.4,
    accel: 2,
    radius: 0.6,
    stand: 0.45,
    scale: 0.47,
    hop: 10,
  },
  [Kind.spider]: wildBody(0.35, 0.5),
  [Kind.frog]: wildBody(0.6, 1.5),
  [Kind.bird]: wildBody(2, 3),
  [Kind.crab]: wildBody(0.32, 0.42),
  [Kind.mantis]: wildBody(1.6, 1.3),
  [Kind.dragonfly]: wildBody(0.6, 1),
  [Kind.lizard]: wildBody(0.85, 1.6),
  [Kind.moth]: wildBody(0.3, 0.42),
  [Kind.ant]: wildBody(0.2, 0.3),
  [Kind.grub]: wildBody(0.28, 0.5),
  [Kind.mouse]: wildBody(1.25, 1),
  [Kind.beetle]: wildBody(0.2, 0.3),
  [Kind.butterfly]: wildBody(0.5, 0.8),
};

/**
 * Evasive dash. time: duration (s); cool: seconds until the next one, quick: the same for a nimble bee;
 * speed: factor on the sprinting speed; safe: how long nothing can hit (s); energy: what it costs.
 */
export const DASH = { time: 0.26, cool: 2.2, quick: 1.45, speed: 1.75, safe: 0.42, energy: 2.5 } as const;

/** Seconds between the start of an attack and the moment the sting or the jaws touch the opponent. */
export const STRIKE = { sting: 0.13, bite: 0.1 } as const;

/**
 * Wrestling between two bees. tap: what one key press wins (the fight ends at 1 or -1); seconds: longest duration;
 * escape: energy for tearing oneself away; gap: distance of each body from the middle of the pair (cm).
 */
export const GRAPPLE = { tap: 0.13, seconds: 7, escape: 6, gap: 0.33 } as const;

// ---- time ----
/** Real seconds of a day and of a year in the game. */
export const DAY_S = 720;
export const YEAR_S = 14400;
/** Length of the seasons (s). Winter begins every 4 hours, starting at 02:00 UTC. */
export const WINTER_S = 1200;
export const SPRING_S = 4200;
export const SUMMER_S = 5400;
export const AUTUMN_S = 3600;

// ---- life ----
/** One day in the life of a bee is 4 minutes of active play; a life of 42 days is 168 minutes. */
export const BEE_DAY_S = 240;
export const LIFE_DAYS = 42;

// ---- body ----
/** Capacity of the honey stomach (units of nectar) and of the pollen baskets (units of pollen). */
export const CROP = 8;
export const BASKET = 5;
/** Lowest temperature of the thorax (°C) for taking off and for staying in the air. */
export const HEAT = { takeoff: 28, sustain: 24 } as const;
/**
 * Wetness of the wings, 0..1. As wet as `grounds` they do not carry a bee, and for a start in the rain they have to be
 * drier. The pond makes them only so wet that whoever gets out can fly. Then what they lose per second: out of the rain,
 * in the hive, and in addition while the bee shakes them.
 */
export const WET = {
  grounds: 0.8,
  takeoffInRain: 0.6,
  inWater: 0.7,
  dries: 0.024,
  driesInside: 0.06,
  shaken: 0.08,
} as const;
/**
 * Heat ball around a hornet. It settles at base + per × bees: 7 bees stay at 43.85 °C, 8 bees pass the lethal 44 °C.
 * tau: time constant (s); ground: bees that force the hornet to the ground; max: bees that find a place.
 */
export const BALL = { base: 33, per: 1.55, tau: 14, lethal: 44, ground: 5, max: 18, maxBots: 12 } as const;

// ---- traits and jobs ----
export const TRAITS = ['wings', 'sting', 'crop', 'warm', 'wise'] as const;
export type Trait = (typeof TRAITS)[number];
/** Chosen whenever the mastery level rises. They last for the whole life, and one can pass on to the offspring. */
export const PERKS = [...TRAITS, 'armor', 'quick', 'thrift', 'scout', 'healer', 'swift'] as const;
export type Perk = (typeof PERKS)[number];
export const MAX_PERKS = 6;

export const JOBS = ['cleaner', 'nurse', 'builder', 'guard', 'forager'] as const;
export type Job = (typeof JOBS)[number];
/** Natural age range of a job (days of a bee). It locks nothing, it only decides how well the job goes. */
export const JOB_AGE: Record<Job, [number, number]> = {
  cleaner: [0, 3],
  nurse: [3, 12],
  builder: [12, 18],
  guard: [18, 21],
  forager: [21, 60],
};
/** The job that comes with an age. */
export const jobForAge = (age: number): Job => JOBS.find((job) => age < JOB_AGE[job][1]) ?? 'forager';

// ---- population ----
/** Bees in the meadow at any time, bots included. */
export const MIN_BEES = 28;
/** Bees for every hornet, bots included. */
export const HORNET_RATIO = 7;
/** How many hornets fit to a number of bees. */
export const hornetCap = (bees: number) => Math.floor(bees / HORNET_RATIO);
/**
 * Players who are away from their device, in seconds. limit: without a sign of life for this long, a player gives up the
 * place; scarce: the same while places are short; answer: before that the player is asked and has this time to answer.
 */
export const AWAY = { limit: 660, scarce: 300, answer: 60 } as const;
/** The pheromone wheel. */
export const SIGNALS = ['come', 'food', 'danger', 'empty', 'thanks', 'follow'] as const;
/** How long the injured stay down (s): players and bots. */
export const DOWN_S = 60;
export const DOWN_BOT_S = 20;
