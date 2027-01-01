// Counts the points of the players for the honey league. The tally is part of the profile, so it survives deaths,
// restarts and the move to another device.
import { JOBS, type Job, Kind } from '../shared/constants.ts';
import { DEEDS, type Deed, POINTS_PER_XP, weekOf } from '../shared/ranking.ts';
import type { Profile } from './persist.ts';

/** Experience by job, how much of it as a hornet, and the deeds. */
export interface Tally {
  xp: Partial<Record<Job, number>>;
  hornet: number;
  deeds: Partial<Record<Deed, number>>;
}

/** Stored in the profile: the names of the fields must not change. */
export interface Tallies {
  all: Tally;
  week: Tally;
  /** number of the week that `week` belongs to */
  no: number;
}

const DEED_NAMES: ReadonlySet<string> = new Set(DEEDS);
const emptyTally = (): Tally => ({ xp: {}, hornet: 0, deeds: {} });
export const currentWeek = () => weekOf(Date.now() / 1000);

const add = <Key extends string>(sums: Partial<Record<Key, number>>, key: Key, amount: number) => {
  sums[key] = (sums[key] ?? 0) + amount;
};

/** The tallies of a player. A new week starts with an empty one. */
export function talliesOf(profile: Profile): Tallies {
  const no = currentWeek();
  profile.meta.tally ??= { all: emptyTally(), week: emptyTally(), no };
  const tallies = profile.meta.tally;
  if (tallies.no !== no) {
    tallies.week = emptyTally();
    tallies.no = no;
  }
  return tallies;
}

/** The tallies as they are, even when their week is over. */
export const storedTallies = (profile: Profile): Tallies => profile.meta.tally ?? talliesOf(profile);

export function countExperience(profile: Profile, kind: number, job: Job, experience: number) {
  const { all, week } = talliesOf(profile);
  for (const tally of [all, week]) {
    add(tally.xp, job, experience);
    if (kind === Kind.hornet) tally.hornet += experience;
  }
}

export function countDeed(profile: Profile, counter: string, amount: number) {
  if (!DEED_NAMES.has(counter)) return;
  const { all, week } = talliesOf(profile);
  for (const tally of [all, week]) add(tally.deeds, counter as Deed, amount);
}

const experienceOf = ({ xp }: Tally) => JOBS.reduce((sum, job) => sum + (xp[job] ?? 0), 0);
export const pointsOf = (tally: Tally) => Math.round(experienceOf(tally) * POINTS_PER_XP);
export const mainJobOf = ({ xp }: Tally): Job =>
  JOBS.reduce((best, job) => ((xp[job] ?? 0) > (xp[best] ?? 0) ? job : best));
export const mainKindOf = (tally: Tally) => (tally.hornet > experienceOf(tally) / 2 ? Kind.hornet : Kind.bee);

/** Gives a player from the time before the league the points of the lives that are still stored. */
export function tallyFromLives(profile: Profile) {
  for (const [kind, life] of [
    [Kind.bee, profile.bee],
    [Kind.hornet, profile.hornet],
  ] as const) {
    if (!life) continue;
    for (const job of JOBS) countExperience(profile, kind, job, life.xp?.[job] ?? 0);
    for (const deed of DEEDS) countDeed(profile, deed, life.stat?.[deed] ?? 0);
  }
}
