// The pheromone wheel: players nearby see the signal, and bots react to it.
import { SIGNALS } from '../../shared/constants.ts';
import type { Entity, Site } from '../entity.ts';
import type { Game } from '../game.ts';

const SIGNAL_RANGE = 320;
/** Bot foragers within this distance follow a call, but no more than MAX_FOLLOWERS. */
const FOLLOW_RANGE = 220;
const MAX_FOLLOWERS = 5;

export function emitSignal(game: Game, entity: Entity, signal: number) {
  const { body } = entity;
  for (const client of game.clients) {
    const receiver = client.entity;
    if (!receiver || receiver.isHornet !== entity.isHornet) continue;
    if (receiver.distanceSquaredTo(body) >= SIGNAL_RANGE * SIGNAL_RANGE) continue;
    client.event({
      t: 'sig',
      id: entity.id,
      k: signal,
      x: Math.round(body.x),
      y: Math.round(body.y),
      z: Math.round(body.z),
    });
  }
  const name = SIGNALS[signal];
  if (name === 'come') game.bonds.call(entity);
  if (entity.isHornet) return;
  if (name === 'danger') game.combat.alarm(body.x, body.y, body.z, entity);
  if (name === 'food' || name === 'come') attractForagers(game, entity, name === 'food');
}

/** Sends foragers to the food the caller knows, or to the caller. */
function attractForagers(game: Game, caller: Entity, isFood: boolean) {
  const { x, y, z } = caller.body;
  let followers = 0;
  for (const { bot } of game.near(x, y, z, FOLLOW_RANGE)) {
    if (bot?.role !== 'forager') continue;
    if (followers >= MAX_FOLLOWERS) return;
    followers++;
    const here: Site = { x, z, sp: caller.site?.sp ?? 0, q: 5 };
    bot.tip = isFood && caller.site ? caller.site : here;
    bot.visits = 0;
    if (bot.state === 'go') bot.state = 'seek';
  }
}
