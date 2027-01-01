// Protection of new players: while they learn to fly, hornets and robbers leave them alone, whoever controls these. Whoever
// attacks one of them has chosen the fight and can be attacked as well, until things have calmed down.

import type { Client } from '../client.ts';
import { hasFinishedLessons } from '../duty/lessons.ts';
import type { Entity } from '../entity.ts';
import { playedSeconds } from './played-time.ts';

/** Time in the game with protection, in seconds. Unfinished lessons prolong it, but not for ever. */
const PROTECTED_SECONDS = 2 * 3600;
const LONGEST_SECONDS = 4 * 3600;
/** After an attack on a hornet or a robber there is no protection for this long, in seconds. */
const PROVOKED_SECONDS = 120;
/** Share of the damage by animals of the meadow at the very beginning. It grows to the full damage with the time. */
const FIRST_DAMAGE = 0.45;

/** Whether the player of this bee is still new, over all lives. */
export function isNewcomer(entity: Entity): boolean {
  if (!entity.owner || !entity.isBee) return false;
  const seconds = playedSeconds(entity.owner.profile);
  return seconds < PROTECTED_SECONDS || (seconds < LONGEST_SECONDS && !hasFinishedLessons(entity));
}

/** Hornets and robbers cannot harm a protected bee. */
export const isSparedBy = (attacker: Entity, victim: Entity) =>
  (attacker.isHornet || attacker.isRival) && victim.isProtected;

/** The bee has picked a fight with a hornet or a robber. */
export function provoke(bee: Entity, enemy: Entity) {
  if (bee.isBee && (enemy.isHornet || enemy.isRival)) bee.provoked = PROVOKED_SECONDS;
}

/** Share of the damage that the animals of the meadow do to the bee of a player. */
export function damageShareOf(entity: Entity): number {
  if (!entity.owner) return 1;
  const experience = Math.min(1, playedSeconds(entity.owner.profile) / PROTECTED_SECONDS);
  return FIRST_DAMAGE + (1 - FIRST_DAMAGE) * experience;
}

/** Once per second: the player hears when the protection is over for good. */
export function reviewProtection(client: Client, entity: Entity) {
  const isNew = isNewcomer(entity);
  if (client.isNewcomer && !isNew && entity.isBee) client.event({ t: 'unprotected' });
  client.isNewcomer = isNew;
}
