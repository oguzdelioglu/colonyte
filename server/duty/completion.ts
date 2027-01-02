// The end of a duty: reward, message and what comes next.
import { POINTS_PER_XP } from '../../shared/ranking.ts';
import { REWARDS } from '../../shared/rules.ts';
import { chargeSurge } from '../acts/surge.ts';
import type { Entity } from '../entity.ts';
import { countGoal } from '../game/goals.ts';
import type { Game } from '../game.ts';
import { countDeed } from '../ranking.ts';
import { give, nextDuty, send } from './assign.ts';
import { lessonIndex, lessonsAfter, PLAIN } from './lessons.ts';
import { offer } from './offers.ts';
import { type Duty, isComplete, isInterruption, isShared } from './types.ts';

/** Duties in a row that raise the reward. */
export const STREAK = 5;
/** Additional reward for every duty in a row after the first. */
const STREAK_BONUS = 0.1;

/** What a finished duty brings. `isTogether`: several have worked on it. */
export function reward(game: Game, entity: Entity, duty: Duty, isTogether = false) {
  entity.stat.duty = (entity.stat.duty ?? 0) + 1;
  if (entity.owner) countDeed(entity.owner.profile, 'duty', 1);
  countGoal(game, entity, 'duty', 1);
  if (duty.mate !== undefined) countGoal(game, entity, 'joint', 1);
  const pay = REWARDS[duty.risk ?? 1];
  const countsForStreak = duty.step === PLAIN && duty.k !== 'emerge';
  if (countsForStreak) {
    entity.streak = Math.min(STREAK, entity.streak + 1);
    chargeSurge(entity);
  }
  const factor = 1 + STREAK_BONUS * Math.max(0, entity.streak - 1);
  const xp = duty.job ? Math.round(pay.xp * factor) : 0;
  const energy = Math.min(Math.round(pay.energy * factor), 100 - entity.energy);
  entity.energy += energy;
  if (entity.hp > 0) entity.hp = Math.min(100, entity.hp + pay.hp);
  const other = duty.mate ?? duty.with;
  entity.client?.event({
    t: 'done',
    k: duty.k,
    step: duty.step,
    e: Math.round(energy),
    xp,
    pts: Math.round(xp * entity.learning * POINTS_PER_XP),
    job: duty.job,
    total: entity.stat.duty,
    zone: duty.zone,
    risk: duty.risk,
    streak: countsForStreak ? entity.streak : 0,
    by: other === undefined ? undefined : game.byId.get(other)?.name,
    team: isTogether ? 1 : undefined,
    n: duty.wins && duty.n,
    rival: duty.wins && duty.rival,
    wins: duty.wins,
    tale: duty.tale,
  });
  if (duty.job) game.gain(entity, duty.job, xp);
}

export function finish(game: Game, entity: Entity, duty: Duty) {
  if (game.teams.finish(entity, duty)) return;
  reward(game, entity, duty);
  if (isInterruption(duty)) {
    resume(game, entity, duty);
    return;
  }
  game.teams.thank(entity);
  nextDuty(game, entity);
  offerOwn(game, entity);
}

/** Those who share their work have chosen it together already. */
function offerOwn(game: Game, entity: Entity) {
  if (entity.duty && !isShared(entity.duty)) offer(game, entity);
}

/** Returns to the work before an urgent duty or a task for two. It may have been completed in the meantime. */
export function resume(game: Game, entity: Entity, interruption: Duty) {
  const interrupted = interruption.back ?? null;
  entity.duty = interrupted;
  if (!interrupted) nextDuty(game, entity);
  else if (isComplete(interrupted)) finish(game, entity, interrupted);
  else send(game, entity);
}

/** The player asks for other work. A bee that is still in its cell has none, and the lessons of a hornet cannot be skipped. */
export function skip(game: Game, entity: Entity) {
  const { duty } = entity;
  if (!duty || duty.k === 'emerge' || !entity.isOnFeet) return false;
  entity.streak = 0;
  entity.offers = [];
  if (duty.mate !== undefined) {
    game.joints.leave(entity);
    return true;
  }
  if (duty.who !== undefined) {
    duty.ttl = 0;
    resume(game, entity, duty);
    return true;
  }
  if (entity.isHornet && lessonIndex(entity, duty) >= 0) return false;
  if (game.teams.skip(entity, duty)) return true;
  give(game, entity, lessonsAfter(entity, duty), duty.k);
  offerOwn(game, entity);
  return true;
}
