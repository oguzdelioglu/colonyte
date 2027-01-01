// Protection of new players: while they learn to fly, hornets and robbers leave them alone, whoever controls these. Whoever
// attacks one of them has chosen the fight and can be attacked as well, until things have calmed down.

import { NEWCOMER } from '../../shared/rules.ts';
import type { Client } from '../client.ts';
import { hasFinishedLessons } from '../duty/lessons.ts';
import type { Entity } from '../entity.ts';
import { keepPeace } from './children.ts';
import { playedSeconds } from './played-time.ts';

/** Whether the player of this bee is still new, over all lives. */
export function isNewcomer(entity: Entity): boolean {
  if (!entity.owner || !entity.isBee) return false;
  const seconds = playedSeconds(entity.owner.profile);
  return seconds < NEWCOMER.protectedFor || (seconds < NEWCOMER.longest && !hasFinishedLessons(entity));
}

/** In the first hours, as long as there are lessons left: cold and rain do not keep such a player on the ground. */
export const isLearning = (entity: Entity): boolean =>
  !!entity.owner && !hasFinishedLessons(entity) && playedSeconds(entity.owner.profile) < NEWCOMER.longest;

/** Hornets and robbers cannot harm a protected bee. */
export const isSparedBy = (attacker: Entity, victim: Entity) =>
  ((attacker.isHornet || attacker.isRival) && victim.isProtected) || keepPeace(attacker, victim);

/** The bee has picked a fight with a hornet or a robber. */
export function provoke(bee: Entity, enemy: Entity) {
  if (bee.isBee && (enemy.isHornet || enemy.isRival)) bee.provoked = NEWCOMER.provoked;
}

/** Share of the damage that the animals of the meadow do to the bee of a player. */
export function damageShareOf(entity: Entity): number {
  if (!entity.owner) return 1;
  const experience = Math.min(1, playedSeconds(entity.owner.profile) / NEWCOMER.protectedFor);
  return NEWCOMER.damage + (1 - NEWCOMER.damage) * experience;
}

/** Once per second: the player hears when the protection is over for good. */
export function reviewProtection(client: Client, entity: Entity) {
  const isNew = isNewcomer(entity);
  if (client.isNewcomer && !isNew && entity.isBee) client.event({ t: 'unprotected' });
  client.isNewcomer = isNew;
}
