// Advances a duty: by counters, by reaching a place, or by different bees and flowers.

import { HIVE } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { send } from './assign.ts';
import { effortFor, TOUGH_PREY } from './catalog.ts';
import { finish } from './completion.ts';
import { possible } from './conditions.ts';
import { isAdvancedBy, lessonIndex, lessonsAfter, lessonsOf, makeLesson } from './lessons.ts';
import { passRing, recordFlight } from './race.ts';
import { type Duty, ESCORT, isComplete, isShared, stepsDone } from './types.ts';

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
export function progress(game: Game, entity: Entity, counter: string, value: number) {
  const { duty } = entity;
  if (!duty || entity.bot) return;
  if (duty.mate !== undefined) {
    advanceInterrupted(game, entity, duty, counter, value);
    game.joints.onDeed(entity, counter, value);
    return;
  }
  if (duty.scene !== undefined) {
    game.scenes.onDeed(entity, duty, counter, value);
    // it is done, and the next one has nothing to do with this
    if (entity.duty !== duty) return;
  }
  const isHit = counter.startsWith(HIT_PREFIX);
  const deed = isHit ? counter.slice(HIT_PREFIX.length) : counter;
  const isToughPrey = TOUGH_PREY.has(deed);
  if (isHit && !isToughPrey) return;
  const amount = isToughPrey && !isHit ? FINISHING_AMOUNT : value;

  if (duty.k === 'trip') advanceTrip(game, entity, duty, deed, amount);
  else if (duty.who !== undefined) advanceUrgent(game, entity, duty, deed, amount);
  else advanceWork(game, entity, duty, deed, amount);
}

/** All progress goes through here, because the work may be that of several. */
function moveTo(game: Game, entity: Entity, duty: Duty, n: number) {
  const gained = n - duty.n;
  duty.n = n;
  game.teams.advance(entity, duty, gained);
}

/** The work that was interrupted goes on in the background. The others, who share it, still have it on their cards. */
function advanceInterrupted(game: Game, entity: Entity, { back: interrupted }: Duty, deed: string, amount: number) {
  if (interrupted?.k !== deed) return;
  moveTo(game, entity, interrupted, Math.min(interrupted.goal, interrupted.n + amount));
  if (!isShared(interrupted)) return;
  if (isComplete(interrupted)) finish(game, entity, interrupted);
  else if (amount >= 1) game.teams.report(entity, interrupted);
}

function advanceUrgent(game: Game, entity: Entity, duty: Duty, deed: string, amount: number) {
  const countsHere = duty.k === 'rescue' ? deed === 'rescue' : DEFENSIVE_DEEDS.includes(deed);
  if (!countsHere) {
    advanceInterrupted(game, entity, duty, deed, amount);
    return;
  }
  duty.n = Math.min(duty.goal, duty.n + (deed === 'ball' ? duty.goal : amount));
  if (isComplete(duty)) finish(game, entity, duty);
  else if (amount >= 1 || Math.floor((duty.n - amount) * 2) !== Math.floor(duty.n * 2)) send(game, entity);
}

function advanceWork(game: Game, entity: Entity, current: Duty, deed: string, amount: number) {
  const duty = isAdvanced(entity, current, deed) ? current : jumpToLesson(game, entity, current, deed);
  if (!duty) return;
  const before = duty.n;
  moveTo(game, entity, duty, Math.min(duty.goal, duty.n + amount));
  if (isComplete(duty)) finish(game, entity, duty);
  else if (reportStep(before, duty.goal) !== reportStep(duty.n, duty.goal) || amount >= 1)
    game.teams.report(entity, duty);
}

/** Slow progress is reported to the player eight times per duty. */
const reportStep = (value: number, goal: number) => Math.floor((value / goal) * 8);

function isAdvanced(entity: Entity, duty: Duty, deed: string): boolean {
  const index = lessonIndex(entity, duty);
  return index >= 0 ? isAdvancedBy(lessonsOf(entity)[index]!, deed) : duty.k === deed;
}

/**
 * A player who does the work of a later lesson on their own continues there. Lessons in between that were possible are
 * not needed any more, those that had to wait stay.
 */
function jumpToLesson(game: Game, entity: Entity, duty: Duty, deed: string): Duty | null {
  if (deed === 'sap' || duty.k === ESCORT) return null;
  const lessons = lessonsOf(entity);
  const lesson = lessonsAfter(entity, duty).find((index) => isAdvancedBy(lessons[index]!, deed));
  if (lesson === undefined) return null;
  const laterOf = (member: Entity) =>
    lessonsAfter(member, duty).filter(
      (index) => index > lesson || (index < lesson && !possible(game, member, lessons[index]!.k)),
    );
  if (game.teams.has(entity)) return game.teams.jump(entity, duty, lesson, laterOf);
  entity.duty = makeLesson(entity, lesson, laterOf(entity));
  return entity.duty;
}

/** Trip: reach the zone, gather a load there and return to the hive. */
function advanceTrip(game: Game, entity: Entity, duty: Duty, deed: string, amount: number) {
  const stage = stepsDone(duty);
  const before = duty.n;
  const isGathering = deed === 'sip' || deed === 'gather';
  if (stage === Trip.outbound && deed === 'arrive') moveTo(game, entity, duty, Trip.gathering);
  else if (stage === Trip.gathering && isGathering && isInZone(game, entity, duty.zone)) {
    const load = TRIP_LOAD * effortFor(game.teams.workersWith(entity).length);
    moveTo(game, entity, duty, Math.min(Trip.homebound, duty.n + amount / load));
  } else if (stage === Trip.homebound && deed === 'home') moveTo(game, entity, duty, Trip.done);
  else return;
  if (duty.n >= Trip.done) finish(game, entity, duty);
  else if (Math.floor(before * 4) !== Math.floor(duty.n * 4)) game.teams.report(entity, duty);
}

const isInZone = ({ world }: Game, { body }: Entity, zone: number | undefined) => world.zone(body.x, body.z) === zone;

/** Tasting species and grooming bees: every species, flower and bee counts once. */
export function unique(game: Game, entity: Entity, name: string, id: number) {
  const { duty } = entity;
  if (!duty || duty.k !== name || entity.bot) return;
  duty.seen ??= [];
  if (duty.seen.includes(id)) return;
  duty.seen.push(id);
  game.count(entity, name, 1);
}

// ---- places ----

/** In every tick: has the player flown through the ring or reached the place? */
export function reach(game: Game, entity: Entity) {
  const { duty } = entity;
  if (!duty?.at || !entity.isOnFeet) return;
  if (duty.k === 'trip') {
    checkTrip(game, entity, duty);
    return;
  }
  if (duty.k === 'trash') {
    dropTrash(game, entity);
    return;
  }
  if (duty.k === 'airing') {
    checkAiring(game, entity, duty);
    return;
  }
  if (!RING_AND_ZONE_DUTIES.includes(duty.k)) return;
  const isRace = duty.k === 'race';
  if (isRace) recordFlight(game, entity, duty);
  const [x, y, z, radius] = duty.at;
  if (entity.distanceSquaredTo({ x, y, z }) >= radius * radius) return;
  if (isRace) {
    if (duty.n < 1) duty.ttl = RACE_S;
    passRing(game, entity, duty, stepsDone(duty));
  }
  // together everyone has to be there once, and the rings count for whoever comes first
  if (duty.k === 'visit' && isShared(duty)) unique(game, entity, 'visit', entity.id);
  else game.count(entity, duty.k, 1);
}

function checkTrip(game: Game, entity: Entity, duty: Duty) {
  if (duty.n >= Trip.homebound) {
    if (entity.inside > 0.5) game.count(entity, 'home', 1);
    return;
  }
  if (!isInZone(game, entity, duty.zone)) return;
  if (duty.n < Trip.gathering) {
    game.count(entity, 'arrive', 1);
    return;
  }
  // a full load ends the gathering early: some fields give nothing but pollen
  const isFull = entity.pollen > FULL_LOAD || entity.nectar + entity.water > FULL_LOAD;
  if (isFull) {
    moveTo(game, entity, duty, Trip.homebound);
    game.teams.report(entity, duty);
  }
}

/** Out into the open, and home again. */
function checkAiring(game: Game, entity: Entity, duty: Duty) {
  const [x, y, z, radius] = duty.at!;
  const isHomebound = stepsDone(duty) >= 1;
  const isThere = isHomebound ? entity.inside > 0.5 : entity.distanceSquaredTo({ x, y, z }) < radius * radius;
  if (isThere) game.count(entity, 'airing', 1);
}

function dropTrash(game: Game, entity: Entity) {
  const distance = Math.hypot(entity.body.x - HIVE.x, entity.body.z - HIVE.z);
  if (entity.cargo <= 0 || entity.inside >= 0.1 || distance <= TRASH_DISTANCE) return;
  entity.cargo = 0;
  game.gain(entity, 'cleaner', 2);
  game.count(entity, 'trash', 1);
}
