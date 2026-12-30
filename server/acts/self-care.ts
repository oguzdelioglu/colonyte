// What a bee does for itself: leaving its cell and resting.
import { REST } from '../../shared/rules.ts';
import type { WorkStep } from './work-step.ts';

/** Seconds a young bee takes to open its cell. */
const EMERGE_SECONDS = 6.5;
/** Rest is slow at first and reaches its full speed after this time, in seconds. */
const REST_WARMUP_SECONDS = 5;
/** Wounds heal during rest up to this health, once the bee has been left in peace for a while. */
const REST_HEALTH = 40;
const PEACE_SECONDS = 3;

export function emerge({ game, ent, dt }: WorkStep) {
  ent.work += dt / EMERGE_SECONDS;
  ent.prog = ent.work;
  if (ent.work < 1) return;
  ent.work = 0;
  game.emerge(ent);
}

/** Licking dew: from nothing, 6 seconds give enough energy to take off and 25 enough to reach the hive. */
export function rest(step: WorkStep) {
  const { game, ent, dt } = step;
  ent.work = Math.min(1, ent.work + dt / REST_WARMUP_SECONDS);
  ent.energy = Math.min(REST, ent.energy + dt * (0.9 + 0.9 * ent.work));
  if (ent.hp < REST_HEALTH && game.time - ent.lastHurt > PEACE_SECONDS) ent.hp += dt * 0.7;
  ent.prog = ent.energy / REST;
  if (ent.energy >= REST) {
    game.count(ent, 'rest', 1);
    step.reselect();
  }
}
