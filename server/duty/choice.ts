// Which work a bee gets next: most of it out in the meadow, varied, suitable for its age, and what the colony needs more
// often than the rest. Two tasks in a row never ask the player to do the same with the hands.
import { Cell } from '../../shared/comb.ts';
import { type Job, jobForAge } from '../../shared/constants.ts';
import { isSceneTask } from '../../shared/scenes.ts';
import { isWinter } from '../../shared/seasons.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { BEE_TASKS, type BeeTask, FOR_GROWN_BEES, findTask, isOutside, OUTINGS, WINTER_TASKS } from './catalog.ts';
import { outdoors } from './conditions.ts';

/** Younger bees are not sent into a fight, and explore the harmless fields, in days. */
export const YOUNG_BEE_DAYS = 12;

/** Chance that the next task is at home, after so many outside in a row. This makes three of ten, and never two of them
 *  in a row as long as there is work outside. */
const CHANCE_AT_HOME = [0, 0.15, 0.5, 1];

/** How much more often a task comes up when it is a lively one, belongs to the age, or helps the colony right now. */
const WEIGHT = { lively: 3, own: 3, needed: 2, urgent: 4 } as const;

/** What has to fit, strictly at first, then less and less until something is found. `ruledOut`: so many of the last ones. */
const ATTEMPTS = [
  { isThere: true, isVaried: true, ruledOut: 5 },
  { isThere: true, isVaried: true, ruledOut: 3 },
  { isThere: false, isVaried: true, ruledOut: 5 },
  { isThere: false, isVaried: true, ruledOut: 3 },
  { isThere: false, isVaried: true, ruledOut: 1 },
  { isThere: false, isVaried: false, ruledOut: 1 },
] as const;

// ---- what the colony needs ----
const LOW_FOOD = 26000;
const MANY_LARVAE = 500;
const MANY_DIRTY_CELLS = 90;
/** The hive is too hot above this, and on nights colder than this the cluster needs every bee, in °C. */
const HOT_HIVE = 35.6;
const COLD_NIGHT = 5;

function neededJob(game: Game): Job {
  const { colony } = game;
  const canFly = outdoors(game);
  if (colony.honey + colony.nectar < LOW_FOOD && canFly) return 'forager';
  if (colony.count[Cell.larva]! > MANY_LARVAE) return 'nurse';
  if (colony.count[Cell.dirty]! > MANY_DIRTY_CELLS) return 'cleaner';
  return canFly ? 'forager' : 'builder';
}

/** What cannot wait: water and fresh air against the heat, and everything that the cold brings. */
function urgentTasks({ colony, sky }: Game): readonly string[] {
  if (colony.temp > HOT_HIVE) return ['water', 'breeze'];
  if (isWinter(sky.calendar.season)) return WINTER_TASKS;
  return sky.temp < COLD_NIGHT ? ['warm'] : [];
}

// ---- the choice ----

/** Whether the next task leads out. `recent`: the last ones, the latest first. */
function leadsOut(game: Game, recent: readonly string[]): boolean {
  const lastAtHome = recent.findIndex((name) => !isOutside(name));
  const outsideInARow = lastAtHome < 0 ? recent.length : lastAtHome;
  return !game.rng.chance(CHANCE_AT_HOME[Math.min(outsideInARow, CHANCE_AT_HOME.length - 1)]!);
}

function pickByWeight(game: Game, tasks: readonly BeeTask[], weightOf: (task: BeeTask) => number): BeeTask {
  const weights = tasks.map(weightOf);
  let rest = game.rng.next() * weights.reduce((sum, weight) => sum + weight, 0);
  for (const [index, task] of tasks.entries()) {
    rest -= weights[index]!;
    if (rest < 0) return task;
  }
  return tasks[tasks.length - 1]!;
}

const isForGrownBees = ({ name, motion }: BeeTask) => motion === 'fight' || FOR_GROWN_BEES.has(name);

/** Ordinary work of a bee. `previous`, if there is any, is not given again. */
export function chooseTask(game: Game, entity: Entity, previous: string): BeeTask {
  const { recentDuties, age } = entity;
  const recent = previous ? [previous, ...recentDuties.filter((name) => name !== previous)] : recentDuties;
  const lastMotion = findTask(recent[0] ?? '')?.motion;
  const isOutThere = leadsOut(game, recent);
  const isGrown = age >= YOUNG_BEE_DAYS;
  const suitable = BEE_TASKS.filter(
    (task) =>
      !task.isDeadly &&
      task.name !== previous &&
      (isGrown || !isForGrownBees(task)) &&
      game.teams.suits(entity, task.name),
  );

  const ownJob = jobForAge(age);
  const needed = neededJob(game);
  const urgent = urgentTasks(game);
  const weightOf = ({ name, job }: BeeTask) =>
    (isSceneTask(name) ? WEIGHT.lively : 1) *
    (job === ownJob || OUTINGS[ownJob]?.includes(name) ? WEIGHT.own : 1) *
    (job === needed ? WEIGHT.needed : 1) *
    (urgent.includes(name) ? WEIGHT.urgent : 1);

  for (const { isThere, isVaried, ruledOut } of ATTEMPTS) {
    const fitting = suitable.filter(
      (task) =>
        (!isThere || task.isOutside === isOutThere) &&
        (!isVaried || task.motion !== lastMotion) &&
        !recent.slice(0, ruledOut).includes(task.name),
    );
    if (fitting.length) return pickByWeight(game, fitting, weightOf);
  }
  // it can always be done
  return findTask('guard')!;
}
