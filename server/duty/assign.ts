// Chooses the next duty: the lessons first, then short and varied work that suits the age and what the colony needs.
import type { Job } from '../../shared/constants.ts';
import { RACE_COURSES } from '../../shared/rings.ts';
import { GROUNDS } from '../../shared/wild.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { Zone } from '../zones.ts';
import { findTask, HORNET_TASKS, type JobTask, NEST_FOOD, riskOf } from './catalog.ts';
import { chooseTask, YOUNG_BEE_DAYS } from './choice.ts';
import { openFields, possible } from './conditions.ts';
import {
  BEE_LESSONS,
  hasFinishedLessons,
  lessonsAfter,
  lessonsOf,
  makeLesson,
  markLessonsFinished,
  PLAIN,
} from './lessons.ts';
import { aim, placeOfZone } from './places.ts';
import { tellRecord } from './race.ts';
import type { Duty } from './types.ts';

/** How many of the last duties are remembered, so that they do not repeat. */
const REMEMBERED_DUTIES = 6;
/** A place to visit is at least this far from its edge, in cm. */
const MIN_VISIT_DISTANCE = 60;

const HORNET_VISITS = [Zone.hive, Zone.clover, Zone.daisy, Zone.poppy, Zone.forest];
/** Young bees explore the harmless fields near the hive. */
const YOUNG_BEE_VISITS = [Zone.clover, Zone.daisy, Zone.lavender, Zone.poppy];
const BEE_VISITS = [
  Zone.clover,
  Zone.lavender,
  Zone.poppy,
  Zone.sunflower,
  Zone.daisy,
  Zone.garden,
  Zone.pond,
  Zone.forest,
];

/** Tells the player about the current duty. */
export function send(game: Game, entity: Entity) {
  const { duty } = entity;
  if (!duty) return;
  aim(game, duty, entity);
  tellRecord(entity, duty);
  const other = duty.mate ?? duty.with;
  entity.client?.event({
    t: 'duty',
    k: duty.k,
    n: +duty.n.toFixed(2),
    goal: duty.goal,
    job: duty.job,
    step: duty.step,
    at: duty.at?.map((value) => Math.round(value * 10) / 10),
    zone: duty.zone,
    course: duty.course,
    seen: duty.seen,
    who: duty.who,
    mate: duty.mate,
    with: duty.with,
    by: other === undefined ? undefined : game.byId.get(other)?.name,
    their: duty.their,
    team: game.teams.sharesOf(entity, duty),
    part: duty.part,
    foe: duty.foe,
    guests: duty.guests,
    cut: duty.cut,
    rival: duty.rival === undefined ? undefined : +duty.rival.toFixed(2),
    tale: duty.tale,
    ttl: duty.ttl === undefined ? undefined : Math.round(duty.ttl),
    risk: duty.risk,
  });
}

// ---- making a duty ----

function visitableZones(entity: Entity): number[] {
  if (entity.isHornet) return HORNET_VISITS;
  return entity.age < YOUNG_BEE_DAYS ? YOUNG_BEE_VISITS : BEE_VISITS;
}

function chooseField(game: Game, entity: Entity): number {
  const fields = openFields(game);
  const others = fields.filter((zone) => zone !== entity.lastZone);
  const isHarmless = (zone: number) => entity.age >= YOUNG_BEE_DAYS || GROUNDS[zone]!.risk === 1;
  const choices = [others.filter(isHarmless), others, fields].find((zones) => zones.length > 0);
  return game.rng.pick(choices!);
}

function chooseVisit(game: Game, entity: Entity): number {
  const zones = visitableZones(entity);
  const farAway = zones.filter((zone) => {
    const [x, , z, radius] = placeOfZone(game, zone);
    return zone !== entity.lastZone && Math.hypot(x - entity.body.x, z - entity.body.z) > radius + MIN_VISIT_DISTANCE;
  });
  return game.rng.pick(farAway.length ? farAway : zones);
}

export function makeDuty(game: Game, entity: Entity, name: string, goal: number, job: Job | '' = ''): Duty {
  const duty: Duty = { k: name, goal, n: 0, job, step: PLAIN };
  if (name === 'field' || name === 'trip') {
    duty.zone = chooseField(game, entity);
    entity.lastZone = duty.zone;
  }
  if (name === 'visit') {
    duty.zone = chooseVisit(game, entity);
    entity.lastZone = duty.zone;
  }
  if (name === 'race') duty.course = game.rng.int(RACE_COURSES);
  duty.risk = riskOf(name, duty.zone);
  return duty;
}

export function remember(entity: Entity, name: string) {
  entity.recentDuties = [name, ...entity.recentDuties.filter((past) => past !== name)].slice(0, REMEMBERED_DUTIES);
}

// ---- choosing ordinary work ----

function chooseHornetWork(game: Game, entity: Entity, previous: string): Duty {
  const assign = ([name, goal, job]: JobTask) => {
    remember(entity, name);
    return makeDuty(game, entity, name, goal, job);
  };
  if (entity.prey > 0) return assign(NEST_FOOD);
  const suitable = HORNET_TASKS.filter(
    ([name]) => name !== previous && name !== entity.recentDuties[0] && game.teams.suits(entity, name),
  );
  return assign(game.rng.pick(suitable.length ? suitable : HORNET_TASKS.slice(0, 1)));
}

/** Ordinary work. `previous` is not given again. */
export function chooseWork(game: Game, entity: Entity, previous = ''): Duty {
  if (entity.isHornet) return chooseHornetWork(game, entity, previous);
  const { name, goal, job } = chooseTask(game, entity, previous);
  remember(entity, name);
  return makeDuty(game, entity, name, goal, job);
}

// ---- giving a duty ----

/** The first duty of a life. A bee that knows the lessons only has to leave its cell. */
export function firstDuty(game: Game, entity: Entity) {
  if (!hasFinishedLessons(entity)) entity.duty = makeLesson(entity, 0);
  else if (entity.isHornet) entity.duty = chooseWork(game, entity);
  else entity.duty = { k: 'emerge', goal: 1, n: 0, job: '', step: PLAIN };
}

export function nextDuty(game: Game, entity: Entity) {
  const { duty } = entity;
  give(game, entity, duty ? lessonsAfter(entity, duty) : [], duty?.k);
}

/** Gives the first of these lessons that is possible now, or ordinary work. The others come later. */
export function give(game: Game, entity: Entity, lessonsLeft: readonly number[], previous?: string) {
  if (game.teams.provide(entity, lessonsLeft, previous)) return;
  const lessons = lessonsOf(entity);
  const lesson = lessonsLeft.find((index) => possible(game, entity, lessons[index]!.k));
  if (lesson !== undefined) {
    const later = lessonsLeft.filter((index) => index !== lesson);
    entity.duty = makeLesson(entity, lesson, later);
    send(game, entity);
    return;
  }
  if (!lessonsLeft.length) markLessonsFinished(entity);
  entity.duty = chooseWork(game, entity, previous);
  if (lessonsLeft.length) entity.duty.left = [...lessonsLeft];
  send(game, entity);
}

/** For tests only: gives the named duty, to all who share their work. */
export function force(game: Game, entity: Entity, name: string) {
  const duty = makeNamedDuty(game, entity, name);
  if (game.teams.select(entity, duty)) return;
  entity.duty = duty;
  send(game, entity);
}

function makeNamedDuty(game: Game, entity: Entity, name: string): Duty {
  const ofHornets = entity.isHornet && [...HORNET_TASKS, NEST_FOOD].find(([taskName]) => taskName === name);
  if (ofHornets) return makeDuty(game, entity, ...ofHornets);
  const task = findTask(name);
  if (task) {
    const duty = makeDuty(game, entity, name, task.goal, task.job);
    if (name === 'visit') duty.zone = Zone.daisy;
    return duty;
  }
  const lesson = BEE_LESSONS.findIndex(({ k }) => k === name);
  if (lesson >= 0 && !entity.isHornet) return makeLesson(entity, lesson);
  return { k: name, goal: 1, n: 0, job: '', step: PLAIN };
}
