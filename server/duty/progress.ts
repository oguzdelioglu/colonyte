// Advances a duty: by counters, by reaching a place, or by different bees and flowers.

import { HIVE } from '../../shared/world.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';
import { send } from './assign.ts';
import { TOUGH_PREY } from './catalog.ts';
import { finish } from './completion.ts';
import { isAdvancedBy, lessonAfter, lessonIndex, lessonsOf, makeLesson } from './lessons.ts';
import { type Duty, isComplete, stepsDone } from './types.ts';

/** Seconds a race lasts after its first ring. */
export const RACE_S = 28;
/** Counters with this prefix stand for a hit that did not kill. */
const HIT_PREFIX = 'hit:';
/** Killing tough prey is worth more than any goal. */
const FINISHING_AMOUNT = 99;
/** Trash is dropped at this distance from the hive, in cm. */
const TRASH_DISTANCE = 118;
/** Nectar or pollen to gather on a trip. */
const TRIP_LOAD = 4;
/** A load above this share is full. */
const FULL_LOAD = 0.97;

const DEFENSIVE_DEEDS = ['sting', 'cling', 'ball'];
const RING_AND_ZONE_DUTIES = ['orient', 'patrol', 'visit', 'race'];

/** Stages of a trip: on the way out, gathering, on the way home, done. */
const Trip = { outbound: 0, gathering: 1, homebound: 2, done: 3 } as const;

/** Advances the duty of a player when one of the counters has grown. */
export function progress(game: Game, ent: Ent, counter: string, value: number) {
  const { duty } = ent;
  if (!duty || ent.bot) return;
  const isHit = counter.startsWith(HIT_PREFIX);
  const deed = isHit ? counter.slice(HIT_PREFIX.length) : counter;
  const isToughPrey = TOUGH_PREY.has(deed);
  if (isHit && !isToughPrey) return;
  const amount = isToughPrey && !isHit ? FINISHING_AMOUNT : value;

  if (duty.k === 'trip') advanceTrip(game, ent, duty, deed, amount);
  else if (duty.who !== undefined) advanceUrgent(game, ent, duty, deed, amount);
  else advanceWork(game, ent, duty, deed, amount);
}

function advanceUrgent(game: Game, ent: Ent, duty: Duty, deed: string, amount: number) {
  const countsHere = duty.k === 'rescue' ? deed === 'rescue' : DEFENSIVE_DEEDS.includes(deed);
  if (!countsHere) {
    // the interrupted work goes on in the background
    const interrupted = duty.back;
    if (interrupted?.k === deed) interrupted.n = Math.min(interrupted.goal, interrupted.n + amount);
    return;
  }
  duty.n = Math.min(duty.goal, duty.n + (deed === 'ball' ? duty.goal : amount));
  if (isComplete(duty)) finish(game, ent, duty);
  else if (amount >= 1 || Math.floor((duty.n - amount) * 2) !== Math.floor(duty.n * 2)) send(game, ent);
}

function advanceWork(game: Game, ent: Ent, current: Duty, deed: string, amount: number) {
  const duty = isAdvanced(ent, current, deed) ? current : jumpToLesson(ent, current, deed);
  if (!duty) return;
  const before = duty.n;
  duty.n = Math.min(duty.goal, duty.n + amount);
  if (isComplete(duty)) finish(game, ent, duty);
  else if (reportStep(before, duty.goal) !== reportStep(duty.n, duty.goal) || amount >= 1) send(game, ent);
}

/** Slow progress is reported to the player eight times per duty. */
const reportStep = (value: number, goal: number) => Math.floor((value / goal) * 8);

function isAdvanced(ent: Ent, duty: Duty, deed: string): boolean {
  const index = lessonIndex(ent, duty);
  return index >= 0 ? isAdvancedBy(lessonsOf(ent)[index]!, deed) : duty.k === deed;
}

/** A player who does the work of a later lesson on their own continues there. */
function jumpToLesson(ent: Ent, duty: Duty, deed: string): Duty | null {
  if (deed === 'sap') return null;
  const from = lessonAfter(ent, duty);
  const index = lessonsOf(ent).findIndex((lesson, i) => i >= from && isAdvancedBy(lesson, deed));
  if (index < 0) return null;
  ent.duty = makeLesson(ent, index);
  return ent.duty;
}

/** Trip: reach the zone, gather a load there and return to the hive. */
function advanceTrip(game: Game, ent: Ent, duty: Duty, deed: string, amount: number) {
  const stage = stepsDone(duty);
  const before = duty.n;
  const isGathering = deed === 'sip' || deed === 'gather';
  if (stage === Trip.outbound && deed === 'arrive') duty.n = Trip.gathering;
  else if (stage === Trip.gathering && isGathering && isInZone(game, ent, duty.zone)) {
    duty.n = Math.min(Trip.homebound, duty.n + amount / TRIP_LOAD);
  } else if (stage === Trip.homebound && deed === 'home') duty.n = Trip.done;
  else return;
  if (duty.n >= Trip.done) finish(game, ent, duty);
  else if (Math.floor(before * 4) !== Math.floor(duty.n * 4)) send(game, ent);
}

const isInZone = ({ world }: Game, { body }: Ent, zone: number | undefined) => world.zone(body.x, body.z) === zone;

/** Tasting species and grooming bees: every species, flower and bee counts once. */
export function unique(game: Game, ent: Ent, name: string, id: number) {
  const { duty } = ent;
  if (!duty || duty.k !== name || ent.bot) return;
  duty.seen ??= [];
  if (duty.seen.includes(id)) return;
  duty.seen.push(id);
  game.count(ent, name, 1);
}

// ---- places ----

/** In every tick: has the player flown through the ring or reached the place? */
export function reach(game: Game, ent: Ent) {
  const { duty } = ent;
  if (!duty?.at || !ent.up) return;
  if (duty.k === 'trip') {
    checkTrip(game, ent, duty);
    return;
  }
  if (duty.k === 'trash') {
    dropTrash(game, ent);
    return;
  }
  if (!RING_AND_ZONE_DUTIES.includes(duty.k)) return;
  const [x, y, z, radius] = duty.at;
  if (ent.dist2({ x, y, z }) >= radius * radius) return;
  if (duty.k === 'race' && duty.n < 1) duty.ttl = RACE_S;
  game.count(ent, duty.k, 1);
}

function checkTrip(game: Game, ent: Ent, duty: Duty) {
  if (duty.n >= Trip.homebound) {
    if (ent.inside > 0.5) game.count(ent, 'home', 1);
    return;
  }
  if (!isInZone(game, ent, duty.zone)) return;
  if (duty.n < Trip.gathering) {
    game.count(ent, 'arrive', 1);
    return;
  }
  // a full load ends the gathering early: some fields give nothing but pollen
  const isFull = ent.pollen > FULL_LOAD || ent.nectar + ent.water > FULL_LOAD;
  if (isFull) {
    duty.n = Trip.homebound;
    send(game, ent);
  }
}

function dropTrash(game: Game, ent: Ent) {
  const distance = Math.hypot(ent.body.x - HIVE.x, ent.body.z - HIVE.z);
  if (ent.cargo <= 0 || ent.inside >= 0.1 || distance <= TRASH_DISTANCE) return;
  ent.cargo = 0;
  game.gain(ent, 'cleaner', 2);
  game.count(ent, 'trash', 1);
}
