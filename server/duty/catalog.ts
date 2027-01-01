// All duties with their goals and their danger.
import { JOBS, type Job, Kind } from '../../shared/constants.ts';
import { DUTY_RISK } from '../../shared/rules.ts';
import { GROUNDS } from '../../shared/wild.ts';
import type { Risk } from './types.ts';

/** Name and goal of a duty. */
export type Task = readonly [name: string, goal: number];
/** The same with the job that it belongs to. */
export type JobTask = readonly [name: string, goal: number, job: Job];

/** So many kinds of flowers are to be tasted. */
export const SPECIES_TO_TASTE = 3;

/** The work of each job, sized to be done in one go: one crop, one basket, one stop of work. */
export const JOB_TASKS: Record<Job, readonly Task[]> = {
  cleaner: [
    ['clean', 4],
    ['groom', 2],
    ['trash', 2],
    ['moth', 1],
    ['snow', 3],
  ],
  nurse: [
    ['feed', 4],
    ['queen', 0.36],
    ['give', 0.3],
    ['royal', 2],
    ['thaw', 2],
  ],
  builder: [
    ['build', 2],
    ['honey', 2],
    ['repair', 3],
    ['uncap', 3],
  ],
  guard: [
    ['guard', 20],
    ['patrol', 5],
    ['resin', 0.5],
    ['ant', 3],
    ['crab', 1],
    ['dodge', 2],
  ],
  forager: [
    ['nectar', 24],
    ['pollen', 14],
    ['flowers', 5],
    ['taste', SPECIES_TO_TASTE],
    ['visit', 1],
    ['dance', 1],
    ['follow', 1],
    ['water', 0.5],
    ['field', 6],
    ['race', 6],
    ['dew', 0.5],
    ['trip', 3],
    ['airing', 2],
  ],
};

/** Shivering in the cluster. It depends on the cold, not on the job. */
export const WARMING: Task = ['warm', 15];
/** What only the winter brings, and is given more often then. */
export const WINTER_TASKS: readonly string[] = ['warm', 'uncap', 'snow', 'thaw', 'airing'];

/** Work that leads out of the hive. */
const OUTSIDE: ReadonlySet<string> = new Set([
  'trash',
  'patrol',
  'resin',
  'ant',
  'crab',
  'dodge',
  'nectar',
  'pollen',
  'flowers',
  'taste',
  'visit',
  'water',
  'field',
  'race',
  'dew',
  'trip',
  'snow',
  'airing',
  'mantis',
  'lizard',
  'dragonfly',
]);
export const isOutside = (name: string) => OUTSIDE.has(name);

/** What bees that still work in the hive do outside, by the job of their age. */
export const OUTINGS: Partial<Record<Job, readonly string[]>> = {
  cleaner: ['trash', 'visit', 'taste', 'race', 'snow', 'airing'],
  nurse: ['pollen', 'water', 'taste', 'field', 'visit', 'race', 'airing'],
  builder: ['resin', 'nectar', 'flowers', 'field', 'race', 'airing'],
};

/** The job that a task belongs to, and its goal. */
export function findTask(name: string): { job: Job; goal: number } | null {
  if (name === WARMING[0]) return { job: 'nurse', goal: WARMING[1] };
  for (const job of JOBS) {
    const task = JOB_TASKS[job].find(([taskName]) => taskName === name);
    if (task) return { job, goal: task[1] };
  }
  return null;
}

/** Deadly work, which is given only to those who choose it. All of it belongs to the guard. */
export const DEADLY_TASKS: readonly Task[] = [
  ['mantis', 4],
  ['lizard', 3],
  ['dragonfly', 2],
];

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
