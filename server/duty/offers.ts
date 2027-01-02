// After finished work the player may choose: the duty that was given, or one of two others with a different danger.
// Whoever does not choose simply continues with the given one.
import { JOBS } from '../../shared/constants.ts';
import { REWARDS } from '../../shared/rules.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { makeDuty, remember, send } from './assign.ts';
import { DEADLY_TASKS, HORNET_TASKS, JOB_TASKS, type JobTask } from './catalog.ts';
import { PLAIN, takeAlong } from './lessons.ts';
import { type Duty, ESCORT, isInterruption } from './types.ts';

/** Seconds the choices stay open. */
export const OFFER_S = 16;
/** A choice that arrives this much later still counts, in seconds. */
const LATE_CHOICE_SECONDS = 2;
const MAX_CHOICES = 3;
/** Random draws for each level of danger. */
const DRAWS_PER_RISK = 14;
/** In the last round any danger will do. */
const ANY_RISK = 0;

const BEE_OFFERS: readonly JobTask[] = [
  ...JOBS.flatMap((job) => JOB_TASKS[job].map(([name, goal]): JobTask => [name, goal, job])),
  ...DEADLY_TASKS.map(([name, goal]): JobTask => [name, goal, 'guard']),
];

const riskLevel = (duty: Duty) => duty.risk ?? 1;

/** Presents the choices next to the current duty. Those who share their work all see the same ones. */
export function offer(game: Game, entity: Entity) {
  const current = entity.duty;
  if (!current || !entity.client || !isReplaceable(current)) return;
  const zoneBefore = entity.lastZone;
  const choices = drawChoices(game, entity, current);
  // the zones of the offers do not count as visited
  entity.lastZone = current.zone ?? zoneBefore;
  if (choices.length < 2) return;
  choices.sort((a, b) => riskLevel(a) - riskLevel(b));
  const message = { t: 'offer', s: OFFER_S, cur: choices.indexOf(current), l: choices.map(describe) };
  for (const worker of game.teams.workersWith(entity)) {
    const own = worker.duty;
    if (!own || isInterruption(own)) continue;
    worker.offers = choices.map((choice) => (choice === current ? own : choice));
    worker.offerEndsAt = game.time + OFFER_S;
    worker.client?.event(message);
  }
}

/** What has to be done first: bringing the prey home, climbing out of the cell, and keeping somebody company. */
const NOT_REPLACEABLE: ReadonlySet<string> = new Set(['nestfood', 'emerge', ESCORT]);
const isReplaceable = (duty: Duty) => duty.step === PLAIN && !isInterruption(duty) && !NOT_REPLACEABLE.has(duty.k);

/** Tries to find one duty for each other level of danger and fills up with any. */
function drawChoices(game: Game, entity: Entity, current: Duty): Duty[] {
  const choices = [current];
  const tasks = entity.isHornet ? HORNET_TASKS : BEE_OFFERS;
  const isUnsuitable = (name: string) =>
    choices.some((choice) => choice.k === name) ||
    entity.recentDuties.slice(0, 2).includes(name) ||
    !game.teams.suits(entity, name);
  const otherRisks = [1, 2, 3].filter((risk) => risk !== riskLevel(current));
  for (const wantedRisk of [...otherRisks, ANY_RISK]) {
    for (let draw = 0; draw < DRAWS_PER_RISK && choices.length < MAX_CHOICES; draw++) {
      const [name, goal, job] = game.rng.pick(tasks);
      if (isUnsuitable(name)) continue;
      const duty = game.teams.enlarge(entity, makeDuty(game, entity, name, goal, job));
      if (wantedRisk === ANY_RISK) choices.push(duty);
      else if (duty.risk === wantedRisk) {
        choices.push(duty);
        break;
      }
    }
  }
  return choices;
}

function describe(duty: Duty) {
  const reward = REWARDS[riskLevel(duty)];
  return {
    k: duty.k,
    goal: duty.goal,
    job: duty.job,
    zone: duty.zone,
    risk: duty.risk,
    xp: duty.job ? reward.xp : 0,
    e: reward.energy,
  };
}

/** Takes the duty the player chose. Work that has already begun can be exchanged as well. */
export function take(game: Game, entity: Entity, index: number) {
  const chosen = entity.offers[index];
  const current = entity.duty;
  const isTooLate = game.time > entity.offerEndsAt + LATE_CHOICE_SECONDS;
  if (!chosen || !current || isTooLate || !entity.isOnFeet || isInterruption(current)) return false;
  entity.offers = [];
  // meanwhile somebody of the party needs company
  if (current.k === ESCORT) return false;
  if (chosen === current) return true;
  if (!game.teams.suits(entity, chosen.k)) return false;
  if (game.teams.select(entity, chosen)) return true;
  remember(entity, chosen.k);
  if (chosen.zone !== undefined) entity.lastZone = chosen.zone;
  // the choice may be from a time when the work was still shared
  entity.duty = takeAlong(entity, chosen);
  send(game, entity);
  return true;
}
