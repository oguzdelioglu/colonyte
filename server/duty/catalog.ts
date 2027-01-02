// All duties with their goals and their danger.
import { type Job, Kind } from '../../shared/constants.ts';
import { RINGS } from '../../shared/rings.ts';
import { DUTY_RISK, TEAM } from '../../shared/rules.ts';
import {
  BEETLE,
  BREEZE,
  BUTTERFLY,
  COBWEB,
  HUNGRY,
  INSPECT,
  LIGHTS,
  MOTHS,
  SCOUT,
  SHIFT,
  STRAY,
} from '../../shared/scenes.ts';
import { GROUNDS } from '../../shared/wild.ts';
import type { Risk } from './types.ts';

/** Name, goal and job of a duty. */
export type JobTask = readonly [name: string, goal: number, job: Job];

/** What the hands of the player have to do. Two tasks in a row never ask for the same, see choice.ts. */
export type Motion =
  /** letting go of the key in time, again and again */
  | 'press'
  /** the same with another bee, who has to be found first */
  | 'mate'
  /** staying at a place */
  | 'hold'
  /** beating the wings in time */
  | 'rhythm'
  /** following a smell */
  | 'seek'
  | 'chase'
  | 'fight'
  /** landing on flowers, or wherever else there is something to take home */
  | 'gather'
  /** flying through rings */
  | 'rings'
  /** flying ahead of somebody who must not fall behind */
  | 'lead'
  /** hovering beside something for one press of the key */
  | 'cut'
  /** flying to a place, no matter how */
  | 'fly'
  | 'dance';

/** Work of a bee. */
export interface BeeTask {
  name: string;
  goal: number;
  /** The job that it belongs to. */
  job: Job;
  motion: Motion;
  /** It leads out of the hive. What happens on the landing board counts as work at home. */
  isOutside: boolean;
  /** Given only to those who choose it. */
  isDeadly: boolean;
}

/** So many kinds of flowers are to be tasted. */
export const SPECIES_TO_TASTE = 3;

/** Tasks that belong together, with their goals. Each is sized to be done in one go: one crop, one basket, one stop. */
type Group = readonly [job: Job, motion: Motion, goals: Readonly<Record<string, number>>];

const AT_HOME: readonly Group[] = [
  ['cleaner', 'press', { clean: 3 }],
  ['cleaner', 'mate', { groom: 2 }],
  ['cleaner', 'chase', { moth: 1, beetle: BEETLE.beetles }],
  ['nurse', 'press', { feed: 3, royal: 2 }],
  ['nurse', 'mate', { queen: 0.36, give: 0.3, thaw: 2 }],
  ['nurse', 'hold', { warm: 10 }],
  ['nurse', 'rhythm', { breeze: BREEZE.beats }],
  ['nurse', 'seek', { hungry: HUNGRY.larvae }],
  ['builder', 'press', { build: 2, honey: 1, repair: 2, uncap: 2 }],
  ['builder', 'mate', { shift: SHIFT.foragers }],
  ['guard', 'hold', { guard: 12 }],
  ['guard', 'fight', { inspect: INSPECT.visitors }],
  ['forager', 'dance', { dance: 1, follow: 1 }],
];

const IN_THE_MEADOW: readonly Group[] = [
  ['cleaner', 'press', { snow: 3 }],
  ['cleaner', 'fly', { trash: 2 }],
  ['guard', 'rings', { patrol: 5 }],
  ['guard', 'gather', { resin: 0.5 }],
  ['guard', 'fight', { ant: 3, crab: 1, dodge: 2 }],
  ['guard', 'chase', { mothhunt: MOTHS.moths }],
  ['guard', 'cut', { cobweb: COBWEB.threads }],
  // the traces, the help, and the way home
  ['nurse', 'seek', { stray: STRAY.traces + 2 }],
  ['nurse', 'lead', { young: RINGS.young! }],
  ['forager', 'seek', { scout: SCOUT.steps }],
  ['forager', 'chase', { butterfly: BUTTERFLY.touches }],
  ['forager', 'gather', { nectar: 24, pollen: 14, flowers: 5, taste: SPECIES_TO_TASTE, field: 6, trip: 3 }],
  ['forager', 'gather', { water: 0.5, dew: 0.5 }],
  ['forager', 'fly', { visit: 1, airing: 2 }],
  ['forager', 'rings', { race: RINGS.race!, skim: RINGS.skim!, lights: LIGHTS.lights + 1 }],
];

const DEADLY: readonly Group[] = [['guard', 'fight', { mantis: 4, lizard: 3, dragonfly: 2 }]];

const tasksOf = (groups: readonly Group[], isOutside: boolean, isDeadly = false): BeeTask[] =>
  groups.flatMap(([job, motion, goals]) =>
    Object.entries(goals).map(([name, goal]) => ({ name, goal, job, motion, isOutside, isDeadly })),
  );

/** All work of a bee. */
export const BEE_TASKS: readonly BeeTask[] = [
  ...tasksOf(AT_HOME, false),
  ...tasksOf(IN_THE_MEADOW, true),
  ...tasksOf(DEADLY, true, true),
];
const BY_NAME = new Map(BEE_TASKS.map((task) => [task.name, task]));

export const findTask = (name: string): BeeTask | undefined => BY_NAME.get(name);
export const isOutside = (name: string) => !!findTask(name)?.isOutside;

/** What bees that still work in the hive do outside as often as their own work, by the job of their age. */
export const OUTINGS: Partial<Record<Job, readonly string[]>> = {
  cleaner: ['trash', 'visit', 'taste', 'race', 'butterfly', 'lights', 'snow', 'airing'],
  nurse: ['pollen', 'water', 'taste', 'field', 'visit', 'race', 'scout', 'lights', 'airing'],
  builder: ['resin', 'nectar', 'flowers', 'field', 'race', 'stray', 'mothhunt', 'airing'],
};
/** What is not asked of young bees besides the fight: the web of a spider, and the pond with its frogs. */
export const FOR_GROWN_BEES: ReadonlySet<string> = new Set(['cobweb', 'skim']);
/** What only the winter brings, and comes up more often then. */
export const WINTER_TASKS: readonly string[] = ['warm', 'uncap', 'snow', 'thaw', 'airing'];

// ---- work that a party shares, see team.ts ----

/** A flight of one's own, or something that nobody can do for somebody else. */
const NEVER_SHARED: ReadonlySet<string> = new Set(['emerge', 'exit', 'ask', 'race', 'airing']);
export const canBeShared = (name: string) => !NEVER_SHARED.has(name);

/** There is no more of it when several do it: the rings of a flight, one animal, one dance, one drift of snow. */
const ENOUGH_ONCE: ReadonlySet<string> = new Set([
  'orient',
  'patrol',
  'taste',
  'trip',
  'snow',
  'dance',
  'follow',
  'moth',
  'crab',
  'grub',
  'prey',
  'nestfood',
  'young',
  'stray',
  'cobweb',
  'scout',
  'skim',
  'lights',
]);
/** Only one of them may be able to do it: whoever knows a good place, or carries the prey. */
const FOR_ANYONE: ReadonlySet<string> = new Set(['dance', 'nestfood']);
export const isForAnyone = (name: string) => FOR_ANYONE.has(name);

/** How much more there is to do for so many. */
export const effortFor = (size: number) => 1 + TEAM.more * (size - 1);
/** What so many have to do together. `solo`: the goal for somebody who does it alone. */
export function goalForTeam(name: string, solo: number, size: number): number {
  // everyone has to see the place
  if (name === 'visit') return size;
  if (ENOUGH_ONCE.has(name)) return solo;
  const goal = solo * effortFor(size);
  return Number.isInteger(solo) ? Math.round(goal) : Math.round(goal * 100) / 100;
}

/** Prey that takes several strikes: every hit counts, and killing it finishes the duty. */
export const TOUGH_PREY = new Set(['mantis', 'lizard', 'dragonfly']);

/** The animal a duty is about. */
export const TARGET_ANIMAL: Record<string, number> = {
  crab: Kind.crab,
  mantis: Kind.mantis,
  lizard: Kind.lizard,
  dragonfly: Kind.dragonfly,
  ant: Kind.ant,
  moth: Kind.moth,
  grub: Kind.grub,
};

/** Work of a hornet. Hunting bees is listed twice because it is twice as likely. */
export const HORNET_TASKS: readonly JobTask[] = [
  ['prey', 1, 'guard'],
  ['prey', 1, 'guard'],
  ['bite', 3, 'guard'],
  ['visit', 1, 'forager'],
  ['grub', 1, 'guard'],
  ['loot', 3, 'guard'],
  ['dragonfly', 2, 'guard'],
  ['butterfly', BUTTERFLY.touches, 'forager'],
  ['mothhunt', MOTHS.moths, 'guard'],
];
/** What comes after every hunt. */
export const NEST_FOOD: JobTask = ['nestfood', 1, 'nurse'];

/** Danger of a duty: 1 calm, 2 risky, 3 deadly. In the fields it depends on the zone. */
export function riskOf(name: string, zone?: number): Risk {
  if (zone !== undefined) {
    if (name === 'field' || name === 'visit') return GROUNDS[zone]!.risk;
    if (name === 'trip') return Math.max(2, GROUNDS[zone]!.risk) as Risk;
  }
  return DUTY_RISK[name] ?? 1;
}
