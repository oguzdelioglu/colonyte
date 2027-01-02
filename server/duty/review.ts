// Once per second: urgent calls, moving targets, the clock of a race and duties that have become impossible.
import { Mode } from '../../shared/actions.ts';
import { Surface } from '../../shared/world.ts';
import { isOnSameFace } from '../bots/care.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { give, send } from './assign.ts';
import { TARGET_ANIMAL } from './catalog.ts';
import { dancers, possible } from './conditions.ts';
import { lessonIndex, lessonsAfter } from './lessons.ts';
import { aim } from './places.ts';
import type { Duty } from './types.ts';
import { callIfNeeded, reviewUrgent } from './urgent.ts';

/** An impossible duty is replaced after this time, in seconds. When only rain is in the way, it may stop. */
const PATIENCE_SECONDS = 12;
const RAIN_PATIENCE_SECONDS = 75;
/** The place on the compass is refreshed when the animal has moved this far, in cm. */
const ANIMAL_MOVED = 10;
const MOTH_MOVED = 2;
/** A player with more energy than this needs no nurse. */
const FED_FROM = 85;

export function review(game: Game, entity: Entity) {
  const { duty } = entity;
  // a task for two is looked after in joint.ts
  if (!duty || entity.bot || duty.mate !== undefined) return;
  if (duty.who !== undefined) {
    reviewUrgent(game, entity, duty);
    return;
  }
  if (!entity.isOnFeet || entity.body.mode === Mode.cell) return;
  if (entity.isBee && callIfNeeded(game, entity)) return;
  if (duty.k === 'follow' && entity.inside > 0.5) askForDance(game, entity);
  if (duty.k === 'ask' && entity.inside > 0.5) callNurse(game, entity);
  if (duty.k === 'race') runRaceClock(game, entity, duty);
  if (duty.k === 'thaw' && entity.inside > 0.5) game.winter.provideNumb(entity);
  if (isAboutAnimal(duty) || duty.k === 'thaw') followTarget(game, entity, duty);
  replaceIfImpossible(game, entity, duty);
}

const isAboutAnimal = (duty: Duty) => TARGET_ANIMAL[duty.k] !== undefined || duty.k === 'dodge';

/** Lets the nearest forager bot dance when nobody else does. */
function askForDance(game: Game, entity: Entity) {
  const candidates = dancers(game, entity);
  if (candidates.some(({ body }) => body.mode === Mode.dance)) return;
  const [nearest] = candidates
    .filter(({ bot }) => bot)
    .sort((a, b) => a.distanceSquaredTo(entity.body) - b.distanceSquaredTo(entity.body));
  if (nearest?.bot && nearest.bot.state !== 'dance') nearest.bot.perform();
}

/** Lets the nearest nurse bot on the same face of the comb walk to a hungry player. */
function callNurse(game: Game, entity: Entity) {
  if (entity.body.tag !== Surface.comb || entity.energy > FED_FROM) return;
  let nearest: Entity | null = null;
  for (const other of game.entities) {
    const { bot } = other;
    if (!bot || !other.isBee || !other.isOnFeet) continue;
    if (bot.newborn === entity) return;
    if (bot.role !== 'nurse' || bot.newborn || !isOnSameFace(other, entity)) continue;
    if (!nearest || other.distanceSquaredTo(entity.body) < nearest.distanceSquaredTo(entity.body)) nearest = other;
  }
  if (nearest) nearest.bot!.newborn = entity;
}

/** The race starts again when its time is over. */
function runRaceClock(game: Game, entity: Entity, duty: Duty) {
  if (duty.ttl === undefined) return;
  duty.ttl -= 1;
  if (duty.ttl > 0) return;
  duty.n = 0;
  duty.ttl = undefined;
  entity.race = null;
  entity.client?.event({ t: 'late' });
  send(game, entity);
}

/** Keeps the place of an animal, or of a bee that needs warmth, up to date. */
function followTarget(game: Game, entity: Entity, duty: Duty) {
  const told = duty.at;
  aim(game, duty, entity);
  const now = duty.at;
  if (!told && !now) return;
  const tolerance = duty.k === 'moth' || duty.k === 'thaw' ? MOTH_MOVED : ANIMAL_MOVED;
  const hasMoved = !told || !now || Math.hypot(told[0] - now[0], told[1] - now[1], told[2] - now[2]) > tolerance;
  if (hasMoved) send(game, entity);
  // the next comparison starts at the place that the player knows: many small steps are a long way
  else duty.at = told;
}

/** A bee that is outside or carries something is not interrupted. */
function isBusy(game: Game, entity: Entity, duty: Duty): boolean {
  if (!entity.isBee) return false;
  const hasLoad =
    entity.nectar > 0.04 || entity.pollen > 0.05 || entity.water > 0.08 || entity.resin > 0.1 || entity.cargo > 0;
  if (entity.inside >= 0.5 && !hasLoad) return false;
  const animal = TARGET_ANIMAL[duty.k];
  return animal === undefined || game.wild.countAlive(animal) > 0;
}

/** Whether the weather would do if it were not for the rain. */
function isOnlyRaining({ sky }: Game): boolean {
  return sky.rain >= 0.3 && sky.night < 0.6 && sky.temp > 10 && sky.calendar.season < 2.9;
}

function replaceIfImpossible(game: Game, entity: Entity, duty: Duty) {
  const workers = game.teams.workersWith(entity);
  const isLost = !game.scenes.isPossible(duty);
  if (!isLost && workers.some((worker) => isBusy(game, worker, duty) || possible(game, worker, duty.k))) {
    entity.impossibleSeconds = 0;
    return;
  }
  entity.impossibleSeconds++;
  if (!isLost && entity.impossibleSeconds < (isOnlyRaining(game) ? RAIN_PATIENCE_SECONDS : PATIENCE_SECONDS)) return;
  entity.impossibleSeconds = 0;
  const index = lessonIndex(entity, duty);
  const lessonsLeft = lessonsAfter(entity, duty);
  give(game, entity, index >= 0 ? [index, ...lessonsLeft] : lessonsLeft, duty.k);
}
