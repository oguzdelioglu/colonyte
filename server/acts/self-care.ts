// What a bee does for itself: leaving its cell and resting.
import { HATCH } from '../../shared/hatching.ts';
import { REST } from '../../shared/rules.ts';
import type { WorkStep } from './work-step.ts';

/** Rest is slow at first and reaches its full speed after this time, in seconds. */
const REST_WARMUP_SECONDS = 5;
/** Wounds heal during rest up to this health, once the bee has been left in peace for a while. */
const REST_HEALTH = 40;
const PEACE_SECONDS = 3;

/** A young bee chews through the cap and climbs out. */
export function emerge({ game, entity, dt }: WorkStep) {
  entity.work += dt / HATCH.seconds;
  entity.workProgress = entity.work;
  if (entity.work < 1) return;
  entity.work = 0;
  game.emerge(entity);
}

/** Licking dew: from nothing, 6 seconds give enough energy to take off and 25 enough to reach the hive. */
export function rest(step: WorkStep) {
  const { game, entity, dt } = step;
  entity.work = Math.min(1, entity.work + dt / REST_WARMUP_SECONDS);
  const gained = dt * (0.9 + 0.9 * entity.work);
  entity.energy = Math.min(REST, entity.energy + gained);
  if (entity.hp < REST_HEALTH && game.time - entity.lastHurt > PEACE_SECONDS) entity.hp += dt * 0.7;
  step.showRest(REST - entity.energy, gained);
  if (entity.energy >= REST) {
    game.count(entity, 'rest', 1);
    step.reselect();
    step.endLoad('rest', 'full');
  }
}
