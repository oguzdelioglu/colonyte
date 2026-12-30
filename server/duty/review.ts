// Once per second: urgent calls, moving targets, the clock of a race and duties that have become impossible.
import { Mode } from '../../shared/actions.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';
import { give, send } from './assign.ts';
import { TARGET_ANIMAL } from './catalog.ts';
import { dancers, possible } from './conditions.ts';
import { lessonIndex, lessonsOf } from './lessons.ts';
import { aim } from './places.ts';
import type { Duty } from './types.ts';
import { callIfNeeded, reviewUrgent } from './urgent.ts';

/** An impossible duty is replaced after this time, in seconds. When only rain is in the way, it may stop. */
const PATIENCE_SECONDS = 12;
const RAIN_PATIENCE_SECONDS = 75;
/** The place on the compass is refreshed when the animal has moved this far, in cm. */
const ANIMAL_MOVED = 10;
const MOTH_MOVED = 2;

export function review(game: Game, ent: Ent) {
  const { duty } = ent;
  if (!duty || ent.bot) return;
  if (duty.who !== undefined) {
    reviewUrgent(game, ent, duty);
    return;
  }
  if (!ent.up || ent.body.mode === Mode.cell) return;
  if (ent.isBee && callIfNeeded(game, ent)) return;
  if (duty.k === 'follow' && ent.inside > 0.5) askForDance(game, ent);
  if (duty.k === 'race') runRaceClock(game, ent, duty);
  if (isAboutAnimal(duty)) followAnimal(game, ent, duty);
  replaceIfImpossible(game, ent, duty);
}

const isAboutAnimal = (duty: Duty) => TARGET_ANIMAL[duty.k] !== undefined || duty.k === 'dodge';

/** Lets the nearest forager bot dance when nobody else does. */
function askForDance(game: Game, ent: Ent) {
  const candidates = dancers(game, ent);
  if (candidates.some(({ body }) => body.mode === Mode.dance)) return;
  const [nearest] = candidates.filter(({ bot }) => bot).sort((a, b) => a.dist2(ent.body) - b.dist2(ent.body));
  if (nearest?.bot && nearest.bot.state !== 'dance') nearest.bot.perform();
}

/** The race starts again when its time is over. */
function runRaceClock(game: Game, ent: Ent, duty: Duty) {
  if (duty.ttl === undefined) return;
  duty.ttl -= 1;
  if (duty.ttl > 0) return;
  duty.n = 0;
  duty.ttl = undefined;
  ent.client?.event({ t: 'late' });
  send(game, ent);
}

function followAnimal(game: Game, ent: Ent, duty: Duty) {
  const before = duty.at;
  aim(game, duty, ent);
  const after = duty.at;
  if (!before && !after) return;
  const tolerance = duty.k === 'moth' ? MOTH_MOVED : ANIMAL_MOVED;
  const hasMoved =
    !before || !after || Math.hypot(before[0] - after[0], before[1] - after[1], before[2] - after[2]) > tolerance;
  if (hasMoved) send(game, ent);
}

/** A bee that is outside or carries something is not interrupted. */
function isBusy(game: Game, ent: Ent, duty: Duty): boolean {
  if (!ent.isBee) return false;
  const hasLoad = ent.nectar > 0.04 || ent.pollen > 0.05 || ent.water > 0.08 || ent.resin > 0.1 || ent.cargo > 0;
  if (ent.inside >= 0.5 && !hasLoad) return false;
  const animal = TARGET_ANIMAL[duty.k];
  return animal === undefined || game.wild.alive(animal) > 0;
}

/** Whether the weather would do if it were not for the rain. */
function isOnlyRaining({ sky }: Game): boolean {
  return sky.rain >= 0.3 && sky.night < 0.6 && sky.temp > 10 && sky.cal.season < 2.9;
}

function replaceIfImpossible(game: Game, ent: Ent, duty: Duty) {
  if (isBusy(game, ent, duty) || possible(game, ent, duty.k)) {
    ent.wait = 0;
    return;
  }
  ent.wait++;
  if (ent.wait < (isOnlyRaining(game) ? RAIN_PATIENCE_SECONDS : PATIENCE_SECONDS)) return;
  ent.wait = 0;
  const index = lessonIndex(ent, duty);
  give(game, ent, index >= 0 ? index : (duty.next ?? lessonsOf(ent).length), duty.k);
}
