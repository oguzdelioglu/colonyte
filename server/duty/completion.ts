// The end of a duty: reward, message and what comes next.
import { REWARDS } from '../../shared/rules.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';
import { give, nextDuty, send } from './assign.ts';
import { lessonAfter, lessonIndex, PLAIN } from './lessons.ts';
import { offer } from './offers.ts';
import { type Duty, isComplete } from './types.ts';

/** Duties in a row that raise the reward. */
export const STREAK = 5;
/** Additional reward for every duty in a row after the first. */
const STREAK_BONUS = 0.1;

export function finish(game: Game, ent: Ent, duty: Duty) {
  ent.stat.duty = (ent.stat.duty ?? 0) + 1;
  const reward = REWARDS[duty.risk ?? 1];
  const countsForStreak = duty.step === PLAIN && duty.k !== 'emerge';
  if (countsForStreak) ent.streak = Math.min(STREAK, ent.streak + 1);
  const factor = 1 + STREAK_BONUS * Math.max(0, ent.streak - 1);
  const xp = duty.job ? Math.round(reward.xp * factor) : 0;
  const energy = Math.min(Math.round(reward.energy * factor), 100 - ent.energy);
  ent.energy += energy;
  if (ent.hp > 0) ent.hp = Math.min(100, ent.hp + reward.hp);
  ent.client?.event({
    t: 'done',
    k: duty.k,
    step: duty.step,
    e: Math.round(energy),
    xp,
    job: duty.job,
    total: ent.stat.duty,
    zone: duty.zone,
    risk: duty.risk,
    streak: countsForStreak ? ent.streak : 0,
  });
  if (duty.job) game.gain(ent, duty.job, xp);
  if (duty.who !== undefined) {
    resume(game, ent, duty);
    return;
  }
  nextDuty(game, ent);
  offer(game, ent);
}

/** Returns to the work before an urgent duty. It may have been completed in the meantime. */
export function resume(game: Game, ent: Ent, urgentDuty: Duty) {
  const interrupted = urgentDuty.back ?? null;
  ent.duty = interrupted;
  if (!interrupted) nextDuty(game, ent);
  else if (isComplete(interrupted)) finish(game, ent, interrupted);
  else send(game, ent);
}

/** The player asks for other work. A bee that is still in its cell has none, and the lessons of a hornet cannot be skipped. */
export function skip(game: Game, ent: Ent) {
  const { duty } = ent;
  if (!duty || duty.k === 'emerge' || !ent.up) return false;
  ent.streak = 0;
  ent.offers = [];
  if (duty.who !== undefined) {
    duty.ttl = 0;
    resume(game, ent, duty);
    return true;
  }
  if (ent.isHornet && lessonIndex(ent, duty) >= 0) return false;
  give(game, ent, lessonAfter(ent, duty), duty.k);
  offer(game, ent);
  return true;
}
