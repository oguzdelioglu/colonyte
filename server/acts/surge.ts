// The surge, see shared/surge.ts: a player earns it with tasks and takes it with a key. Others see who has it.
import { SURGE } from '../../shared/surge.ts';
import type { Entity } from '../entity.ts';
import { note } from '../game/notebook.ts';
import type { Game } from '../game.ts';

/** Others within this distance see the glow, in cm. */
const GLOW_RANGE = 500;

/** A task was finished. Nothing is collected while a drop is ready or at work. */
export function chargeSurge(entity: Entity) {
  if (!entity.owner || entity.surgeSeconds > 0 || entity.surge >= SURGE.tasks) return;
  entity.surge++;
  tellSurge(entity);
}

/** Tells the player how many tasks are collected, and how long the surge still lasts. */
export function tellSurge(entity: Entity) {
  entity.client?.event({ t: 'surge', n: entity.surge, s: +entity.surgeSeconds.toFixed(1) });
}

export function startSurge(game: Game, entity: Entity) {
  if (entity.surge < SURGE.tasks || !entity.isOnFeet) return;
  entity.surge = 0;
  entity.surgeSeconds = SURGE.seconds;
  note(entity, 'moment', 'surge');
  tellSurge(entity);
  showGlow(game, entity);
}

/** Once per second for every player. */
export function showGlow(game: Game, entity: Entity) {
  if (entity.surgeSeconds <= 0) return;
  for (const client of game.clients) {
    const viewer = client.entity;
    if (!viewer || viewer === entity || viewer.distanceSquaredTo(entity.body) > GLOW_RANGE * GLOW_RANGE) continue;
    client.event({ t: 'glow', id: entity.id, s: +entity.surgeSeconds.toFixed(1) });
  }
}
