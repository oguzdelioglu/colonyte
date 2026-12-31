// The bonus for many different flowers in one flight, see shared/haul.ts. Beginners in their lessons are spared.

import { HAUL_FROM, HAUL_FULL, haulXp } from '../../shared/haul.ts';
import { POINTS_PER_XP } from '../../shared/ranking.ts';
import { hasFinishedLessons } from '../duty.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** Share of nectar and pollen that a wounded bee spills. */
const SPILLED = 0.5;
const ENERGY_PER_XP = 2;

const pointsFor = (entity: Entity, flowers: number) => Math.round(haulXp(flowers) * entity.learning * POINTS_PER_XP);

/** A flower was visited. Only different ones count. */
export function extendHaul(entity: Entity, flowerId: number) {
  if (!entity.owner || !entity.isBee || !hasFinishedLessons(entity)) return;
  const { haul } = entity;
  if (haul.length >= HAUL_FULL || haul.includes(flowerId)) return;
  haul.push(flowerId);
  tellHaul(entity);
}

/** Shows the player the flowers of this flight and what they are worth now. */
export function tellHaul(entity: Entity) {
  const flowers = entity.haul.length;
  entity.client?.event({ t: 'haul', n: flowers, pts: pointsFor(entity, flowers) });
}

/** The load has arrived on the comb. */
export function payHaul(game: Game, entity: Entity) {
  const flowers = entity.haul.length;
  if (!flowers) return;
  entity.haul = [];
  const xp = haulXp(flowers);
  if (xp > 0) {
    entity.energy = Math.min(100, entity.energy + xp * ENERGY_PER_XP);
    entity.client?.event({ t: 'haulpaid', n: flowers, pts: pointsFor(entity, flowers) });
    game.gain(entity, 'forager', xp);
  }
  tellHaul(entity);
}

/** A wounded bee loses the bonus and spills part of its load. */
export function loseHaul(entity: Entity) {
  const flowers = entity.haul.length;
  if (flowers < HAUL_FROM) return;
  entity.haul = [];
  entity.nectar *= 1 - SPILLED;
  entity.pollen *= 1 - SPILLED;
  entity.client?.event({ t: 'haullost', n: flowers, pts: pointsFor(entity, flowers) });
  tellHaul(entity);
}
