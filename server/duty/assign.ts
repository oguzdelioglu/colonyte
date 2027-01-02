// Chooses the next duty: the lessons first, then short and varied work that suits the age and what the colony needs.
import { Cell } from '../../shared/comb.ts';
import { JOBS, type Job, jobForAge } from '../../shared/constants.ts';
import { RACE_COURSES } from '../../shared/rings.ts';
import { isWinter } from '../../shared/seasons.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { Zone } from '../zones.ts';
import {
  DEADLY_TASKS,
  findTask,
  HORNET_TASKS,
  isOutside,
  JOB_TASKS,
  type JobTask,
  NEST_FOOD,
  OUTINGS,
  riskOf,
  type Task,
  WARMING,
  WINTER_TASKS,
} from './catalog.ts';
import { openFields, outdoors, possible } from './conditions.ts';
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
/** How many of them are ruled out: strict at first, then less and less until something fits. */
const REPEAT_LIMITS = [5, 3, 1, 0];
/** A place to visit is at least this far from its edge, in cm. */
const MIN_VISIT_DISTANCE = 60;

/** Chances of the job: above the first value any job, above the second what the colony needs, otherwise by age. */
const ANY_JOB_ABOVE = 0.84;
const NEEDED_JOB_ABOVE = 0.6;
/** Chance that a bee which still works in the hive is sent out. After this many tasks inside in a row it is certain. */
const OUTING_CHANCE = 0.3;
const MOST_INSIDE_IN_A_ROW = 2;
/** The last outings are not repeated, as long as there are others. */
const DIFFERENT_OUTINGS = 3;
/** Chance of shivering in the cluster on a cold night, and of work that only the winter brings. */
const WARMING_CHANCE = 0.6;
const WINTER_WORK_CHANCE = 0.5;

// ---- what the colony needs ----
const LOW_FOOD = 26000;
const MANY_LARVAE = 500;
const MANY_DIRTY_CELLS = 90;
const HOT_HIVE = 35.6;

const HORNET_VISITS = [Zone.hive, Zone.clover, Zone.daisy, Zone.poppy, Zone.forest];
/** Young bees explore the harmless fields near the hive. */
const YOUNG_BEE_VISITS = [Zone.clover, Zone.daisy, Zone.lavender, Zone.poppy];
const YOUNG_BEE_DAYS = 12;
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
  return game.rng.pick(others.length ? others : fields);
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

function neededJob(game: Game): Job {
  const { colony } = game;
  const canFly = outdoors(game);
  if (colony.honey + colony.nectar < LOW_FOOD && canFly) return 'forager';
  if (colony.count[Cell.larva]! > MANY_LARVAE) return 'nurse';
  if (colony.count[Cell.dirty]! > MANY_DIRTY_CELLS) return 'cleaner';
  return canFly ? 'forager' : 'builder';
}

function chooseJob(game: Game, ownJob: Job): Job {
  const roll = game.rng.next();
  if (roll > ANY_JOB_ABOVE) return game.rng.pick(JOBS);
  if (roll > NEEDED_JOB_ABOVE) return neededJob(game);
  return ownJob;
}

/** The first phases of a life take place in the hive, but nobody has to stay in there. Null: work inside is next. */
function chooseOuting(game: Game, entity: Entity, ownJob: Job, previous: string): string | null {
  const outings = OUTINGS[ownJob];
  if (!outings) return null;
  const lastOnes = entity.recentDuties.slice(0, MOST_INSIDE_IN_A_ROW);
  const wasLongInside = lastOnes.length === MOST_INSIDE_IN_A_ROW && !lastOnes.some(isOutside);
  if (!wasLongInside && !game.rng.chance(OUTING_CHANCE)) return null;
  const suitable = outings.filter((name) => name !== previous && game.teams.suits(entity, name));
  const others = suitable.filter((name) => !entity.recentDuties.slice(0, DIFFERENT_OUTINGS).includes(name));
  const choices = others.length ? others : suitable;
  return choices.length ? game.rng.pick(choices) : null;
}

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

/** Keeping warm together, and in winter everything else that the cold brings. Null: ordinary work is next. */
function chooseColdWork(game: Game, entity: Entity, previous: string): string | null {
  const inWinter = isWinter(game.sky.calendar.season);
  if (!game.rng.chance(inWinter ? WINTER_WORK_CHANCE : WARMING_CHANCE)) return null;
  const recent = [previous, ...entity.recentDuties.slice(0, inWinter ? 2 : 0)];
  const names = inWinter ? WINTER_TASKS : WARMING.slice(0, 1).map(String);
  const suitable = names.filter((name) => !recent.includes(name) && game.teams.suits(entity, name));
  return suitable.length ? game.rng.pick(suitable) : null;
}

/** Ordinary work. `previous` is not given again. */
export function chooseWork(game: Game, entity: Entity, previous = ''): Duty {
  if (entity.isHornet) return chooseHornetWork(game, entity, previous);
  const { rng } = game;
  const assign = (name: string, goal: number, job: Job) => {
    remember(entity, name);
    return makeDuty(game, entity, name, goal, job);
  };
  const ownJob = jobForAge(entity.age);
  const job = chooseJob(game, ownJob);
  const coldWork = chooseColdWork(game, entity, previous);
  const coldTask = coldWork && findTask(coldWork);
  if (coldWork && coldTask) return assign(coldWork, coldTask.goal, coldTask.job);
  if (previous !== 'water' && game.colony.temp > HOT_HIVE && outdoors(game)) return assign('water', 0.5, 'forager');
  const outing = chooseOuting(game, entity, ownJob, previous);
  const task = outing && findTask(outing);
  if (outing && task) return assign(outing, task.goal, task.job);

  const candidateJobs: Job[] = [job, ownJob, 'builder', 'cleaner', 'nurse', 'guard'];
  for (const repeatLimit of REPEAT_LIMITS) {
    const recent = entity.recentDuties.slice(0, repeatLimit);
    for (const candidate of candidateJobs) {
      const suitable = JOB_TASKS[candidate].filter(
        ([name]) => name !== previous && !recent.includes(name) && game.teams.suits(entity, name),
      );
      if (suitable.length) {
        const [name, goal] = rng.pick(suitable);
        return assign(name, goal, candidate);
      }
    }
  }
  return game.teams.suits(entity, 'build') ? assign('build', 2, 'builder') : assign('guard', 20, 'guard');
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
  const isNamed = ([taskName]: Task) => taskName === name;
  const ofHornets = entity.isHornet && [...HORNET_TASKS, NEST_FOOD].find(({ 0: taskName }) => taskName === name);
  if (ofHornets) return makeDuty(game, entity, ...ofHornets);
  const deadly = DEADLY_TASKS.find(isNamed);
  if (deadly && !entity.isHornet) return makeDuty(game, entity, name, deadly[1], 'guard');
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
