// Golden dew: now and then a flower nearby carries a rare drop for one player. It never takes longer than a fixed number
// of flowers, and whoever leaves it loses nothing.
import { GOLD } from '../../shared/gold.ts';
import { GIFT } from '../../shared/lineage.ts';
import { POINTS_PER_XP } from '../../shared/ranking.ts';
import { FLOWERS } from '../../shared/world.ts';
import { hasFinishedLessons } from '../duty.ts';
import type { Entity } from '../entity.ts';
import { note } from '../game/notebook.ts';
import type { Game } from '../game.ts';

/** The flower with the drop, and until when. */
export interface GoldenDew {
  flower: number;
  until: number;
}

/** A drop is worth a flight only on a flower with at least this share of its nectar. */
const MIN_NECTAR = 0.4;

/** A flower was visited: it may be the one with the drop, or bring the next one closer. */
export function lookForGold(game: Game, entity: Entity, flowerId: number) {
  if (!entity.owner || !entity.isBee || !hasFinishedLessons(entity)) return;
  const { gold } = entity;
  if (gold && gold.until > game.time) {
    if (gold.flower === flowerId) takeGold(game, entity);
    return;
  }
  entity.gold = null;
  const { sinceGold } = entity;
  if (sinceGold.includes(flowerId)) return;
  sinceGold.push(flowerId);
  const chance = GOLD.chance * (entity.hasGift('honey', 1) ? GIFT.gold : 1);
  const isDue = sinceGold.length >= GOLD.latest || (sinceGold.length >= GOLD.earliest && game.rng.chance(chance));
  if (isDue) placeGold(game, entity);
}

/** Without a suitable flower nearby the next visit tries again. */
function placeGold(game: Game, entity: Entity) {
  const { world, flora, rng, time } = game;
  const { x, z } = entity.body;
  const suitable = world.flowers.filter((flower) => {
    if (!world.open[flower.species] || !FLOWERS[flower.species]!.nectar || flora.nectar[flower.id]! < MIN_NECTAR)
      return false;
    const distance = Math.hypot(flower.x - x, flower.z - z);
    return distance > GOLD.nearest && distance < GOLD.farthest && !entity.sinceGold.includes(flower.id);
  });
  if (!suitable.length) return;
  entity.gold = { flower: rng.pick(suitable).id, until: time + GOLD.seconds };
  entity.sinceGold = [];
  tellGold(game, entity);
}

export function tellGold(game: Game, entity: Entity) {
  const { gold } = entity;
  if (gold && gold.until > game.time)
    entity.client?.event({ t: 'gold', i: gold.flower, s: Math.round(gold.until - game.time) });
}

function takeGold(game: Game, entity: Entity) {
  entity.gold = null;
  entity.energy = Math.min(100, entity.energy + GOLD.energy);
  entity.hp = Math.min(entity.maxHp, entity.hp + GOLD.hp);
  entity.client?.event({ t: 'goldgot', pts: Math.round(GOLD.xp * entity.learning * POINTS_PER_XP) });
  game.gain(entity, 'forager', GOLD.xp);
  note(entity, 'moment', 'gold');
}
