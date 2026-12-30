// Chooses the next duty: the lessons first, then short and varied work that suits the age and what the colony needs.
import { Cell } from '../../shared/comb.ts';
import { JOBS, type Job, jobForAge } from '../../shared/constants.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';
import { Zone } from '../zones.ts';
import { DEADLY_TASKS, HORNET_TASKS, JOB_TASKS, riskOf } from './catalog.ts';
import { openFields, outdoors, possible } from './conditions.ts';
import {
  BEE_LESSONS,
  hasFinishedLessons,
  lessonAfter,
  lessonsOf,
  makeLesson,
  markLessonsFinished,
  PLAIN,
} from './lessons.ts';
import { aim, placeOfZone } from './places.ts';
import type { Duty } from './types.ts';

/** How many of the last duties are remembered, so that they do not repeat. */
const REMEMBERED_DUTIES = 6;
/** How many of them are ruled out: strict at first, then less and less until something fits. */
const REPEAT_LIMITS = [5, 3, 1, 0];
/** A place to visit is at least this far from its edge, in cm. */
const MIN_VISIT_DISTANCE = 60;

/** Chances of the job: above the first value any job, above the second what the colony needs, otherwise by age. */
const ANY_JOB_ABOVE = 0.78;
const NEEDED_JOB_ABOVE = 0.52;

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
export function send(game: Game, ent: Ent) {
  const { duty } = ent;
  if (!duty) return;
  aim(game, duty, ent);
  ent.client?.event({
    t: 'duty',
    k: duty.k,
    n: +duty.n.toFixed(2),
    goal: duty.goal,
    job: duty.job,
    step: duty.step,
    at: duty.at?.map((value) => Math.round(value * 10) / 10),
    zone: duty.zone,
    seen: duty.seen,
    who: duty.who,
    ttl: duty.ttl === undefined ? undefined : Math.round(duty.ttl),
    risk: duty.risk,
  });
}

// ---- making a duty ----

function visitableZones(ent: Ent): number[] {
  if (ent.isHornet) return HORNET_VISITS;
  return ent.age < YOUNG_BEE_DAYS ? YOUNG_BEE_VISITS : BEE_VISITS;
}

function chooseField(game: Game, ent: Ent): number {
  const fields = openFields(game);
  const others = fields.filter((zone) => zone !== ent.lastZone);
  return game.rng.pick(others.length ? others : fields);
}

function chooseVisit(game: Game, ent: Ent): number {
  const zones = visitableZones(ent);
  const farAway = zones.filter((zone) => {
    const [x, , z, radius] = placeOfZone(game, zone);
    return zone !== ent.lastZone && Math.hypot(x - ent.body.x, z - ent.body.z) > radius + MIN_VISIT_DISTANCE;
  });
  return game.rng.pick(farAway.length ? farAway : zones);
}

export function makeDuty(game: Game, ent: Ent, name: string, goal: number, job: Job | '' = ''): Duty {
  const duty: Duty = { k: name, goal, n: 0, job, step: PLAIN };
  if (name === 'field' || name === 'trip') {
    duty.zone = chooseField(game, ent);
    ent.lastZone = duty.zone;
  }
  if (name === 'visit') {
    duty.zone = chooseVisit(game, ent);
    ent.lastZone = duty.zone;
  }
  duty.risk = riskOf(name, duty.zone);
  return duty;
}

export function remember(ent: Ent, name: string) {
  ent.past = [name, ...ent.past.filter((past) => past !== name)].slice(0, REMEMBERED_DUTIES);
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

function chooseHornetWork(game: Game, ent: Ent, previous: string): Duty {
  const assign = (name: string, goal: number) => {
    remember(ent, name);
    return makeDuty(game, ent, name, goal);
  };
  if (ent.prey > 0) return assign('nestfood', 1);
  const suitable = HORNET_TASKS.filter(
    ([name]) => name !== previous && name !== ent.past[0] && possible(game, ent, name),
  );
  const [name, goal] = game.rng.pick(suitable.length ? suitable : HORNET_TASKS.slice(0, 1));
  return assign(name, goal);
}

/** Ordinary work. `previous` is not given again. */
function chooseWork(game: Game, ent: Ent, previous = ''): Duty {
  if (ent.isHornet) return chooseHornetWork(game, ent, previous);
  const { rng } = game;
  const assign = (name: string, goal: number, job: Job) => {
    remember(ent, name);
    return makeDuty(game, ent, name, goal, job);
  };
  const ownJob = jobForAge(ent.age);
  const job = chooseJob(game, ownJob);
  if (previous !== 'warm' && possible(game, ent, 'warm') && rng.chance(0.6)) return assign('warm', 15, 'nurse');
  if (previous !== 'water' && game.colony.temp > HOT_HIVE && outdoors(game)) return assign('water', 0.5, 'forager');

  const candidateJobs: Job[] = [job, ownJob, 'builder', 'cleaner', 'nurse', 'guard'];
  for (const repeatLimit of REPEAT_LIMITS) {
    const recent = ent.past.slice(0, repeatLimit);
    for (const candidate of candidateJobs) {
      const suitable = JOB_TASKS[candidate].filter(
        ([name]) => name !== previous && !recent.includes(name) && possible(game, ent, name),
      );
      if (suitable.length) {
        const [name, goal] = rng.pick(suitable);
        return assign(name, goal, candidate);
      }
    }
  }
  return possible(game, ent, 'build') ? assign('build', 2, 'builder') : assign('guard', 20, 'guard');
}

// ---- giving a duty ----

/** The first duty of a life. A bee that knows the lessons only has to leave its cell. */
export function firstDuty(game: Game, ent: Ent) {
  if (!hasFinishedLessons(ent)) ent.duty = makeLesson(ent, 0);
  else if (ent.isHornet) ent.duty = chooseWork(game, ent);
  else ent.duty = { k: 'emerge', goal: 1, n: 0, job: '', step: PLAIN };
}

export function nextDuty(game: Game, ent: Ent) {
  const { duty } = ent;
  give(game, ent, duty ? lessonAfter(ent, duty) : lessonsOf(ent).length, duty?.k);
}

/** Gives the first possible lesson from this index on, or ordinary work. A lesson that has to wait comes later. */
export function give(game: Game, ent: Ent, fromLesson: number, previous?: string) {
  const lessons = lessonsOf(ent);
  for (let index = fromLesson; index < lessons.length; index++) {
    if (!possible(game, ent, lessons[index]!.k)) continue;
    ent.duty = makeLesson(ent, index);
    send(game, ent);
    return;
  }
  const areLessonsOver = fromLesson >= lessons.length;
  if (areLessonsOver) markLessonsFinished(ent);
  ent.duty = chooseWork(game, ent, previous);
  if (!areLessonsOver) ent.duty.next = fromLesson;
  send(game, ent);
}

/** For tests only: gives the named duty. */
export function force(game: Game, ent: Ent, name: string) {
  ent.duty = makeNamedDuty(game, ent, name);
  send(game, ent);
}

function makeNamedDuty(game: Game, ent: Ent, name: string): Duty {
  const isNamed = ([taskName]: readonly [string, number]) => taskName === name;
  const deadly = DEADLY_TASKS.find(isNamed);
  if (deadly && !ent.isHornet) return makeDuty(game, ent, name, deadly[1], 'guard');
  const job = JOBS.find((candidate) => JOB_TASKS[candidate].some(isNamed));
  const task = job ? JOB_TASKS[job].find(isNamed) : HORNET_TASKS.find(isNamed);
  if (task) {
    const duty = makeDuty(game, ent, name, task[1], job ?? '');
    if (name === 'visit') duty.zone = Zone.daisy;
    return duty;
  }
  const lesson = BEE_LESSONS.findIndex(({ k }) => k === name);
  if (lesson >= 0 && !ent.isHornet) return makeLesson(ent, lesson);
  return { k: name, goal: 1, n: 0, job: '', step: PLAIN };
}
