// The bonus for many different flowers in one flight, see shared/haul.ts. Beginners in their lessons are spared.

import { HAUL_FROM, HAUL_FULL, haulXp } from '../../shared/haul.ts';
import { POINTS_PER_XP } from '../../shared/ranking.ts';
import { STORM } from '../../shared/storm.ts';
import { hasFinishedLessons } from '../duty.ts';
import type { Entity } from '../entity.ts';
import { note } from '../game/notebook.ts';
import type { Game } from '../game.ts';

/** Share of nectar and pollen that a wounded bee spills. */
const SPILLED = 0.5;
const ENERGY_PER_XP = 2;

/** Before a storm the loads are worth more. */
const xpFor = (game: Game, flowers: number) => haulXp(flowers) * (game.events.isStorm ? STORM.haul : 1);
const pointsFor = (game: Game, entity: Entity, flowers: number) =>
  Math.round(xpFor(game, flowers) * entity.learning * POINTS_PER_XP);

/** A flower was visited. Only different ones count. */
export function extendHaul(game: Game, entity: Entity, flowerId: number) {
  if (!entity.owner || !entity.isBee || !hasFinishedLessons(entity)) return;
  const { haul } = entity;
  if (haul.length >= HAUL_FULL || haul.includes(flowerId)) return;
  haul.push(flowerId);
  tellHaul(game, entity);
}

/** Shows the player the flowers of this flight and what they are worth now. */
export function tellHaul(game: Game, entity: Entity) {
  const flowers = entity.haul.length;
  entity.client?.event({ t: 'haul', n: flowers, pts: pointsFor(game, entity, flowers) });
}

/** The load has arrived on the comb. */
export function payHaul(game: Game, entity: Entity) {
  const flowers = entity.haul.length;
  if (!flowers) return;
  entity.haul = [];
  const xp = xpFor(game, flowers);
  if (xp > 0) {
    entity.energy = Math.min(100, entity.energy + xp * ENERGY_PER_XP);
    entity.client?.event({ t: 'haulpaid', n: flowers, pts: pointsFor(game, entity, flowers) });
    game.gain(entity, 'forager', xp);
    note(entity, 'moment', 'haul');
  }
  tellHaul(game, entity);
}

/** A wounded bee loses the bonus and spills part of its load. */
export function loseHaul(game: Game, entity: Entity) {
  const flowers = entity.haul.length;
  if (flowers < HAUL_FROM) return;
  entity.haul = [];
  entity.nectar *= 1 - SPILLED;
  entity.pollen *= 1 - SPILLED;
  entity.client?.event({ t: 'haullost', n: flowers, pts: pointsFor(game, entity, flowers) });
  tellHaul(game, entity);
}
