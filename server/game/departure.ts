// A player leaves, and lives are stored.
import { Mode } from '../../shared/actions.ts';
import { Brain } from '../bots.ts';
import type { Client } from '../client.ts';
import type { Entity, Owner } from '../entity.ts';
import type { Game } from '../game.ts';

/** A bee whose player was cut off outside flies home on its own for this long, in seconds. */
const ORPHAN_SECONDS = 60;

/** Stores the life and takes the bee out of the world. */
export function park(game: Game, entity: Entity) {
  game.save(entity);
  game.remove(entity);
}

/** The connection has ended. */
export function leave(game: Game, client: Client) {
  if (game.clients.delete(client)) game.journal.add(client.entity ? 'leave' : 'gone', client);
  release(game, client);
}

/** The player lets go of the bee or hornet: at home it sleeps, elsewhere it finds the way home by itself. */
export function release(game: Game, client: Client) {
  const { entity } = client;
  endVisit(game, client);
  client.entity = null;
  if (!entity || entity.client !== client) return;
  entity.client = null;
  if (!entity.alive) {
    // the key of the player must not lead to the dead body: the next visit begins a new life
    if (entity.owner) game.owned.delete(entity.owner.token);
    entity.owner = null;
    return;
  }
  game.save(entity);
  entity.queue = [];
  const isSafeAtHome = entity.inside > 0.6 && entity.hp > 0 && !entity.holder;
  if (isSafeAtHome) {
    park(game, entity);
    return;
  }
  entity.bot = new Brain(game, entity, 'homing');
  entity.orphan = ORPHAN_SECONDS;
  entity.input = { ...entity.input, wx: 0, wy: 0, wz: 0, btn: 0 };
}

function endVisit(game: Game, client: Client) {
  if (client.visit) game.store.visits.extend(client.visit);
  client.visit = 0;
}

export function save(game: Game, entity: Entity) {
  if (!entity.owner) return;
  const { token, profile } = entity.owner;
  if (entity.alive) {
    // a bee that has not left its cell is born again next time
    if (entity.isBee) profile.bee = entity.body.mode === Mode.cell ? null : entity.save();
    else profile.hornet = entity.save();
  }
  game.store.put(token, profile);
}

/** `isRestarting`: connected players who come back in time continue where they were. */
export function saveAll(game: Game, isRestarting: boolean) {
  for (const entity of game.entities) {
    if (!entity.owner || !entity.alive) continue;
    if (isRestarting) rememberPlace(entity, entity.owner);
    game.save(entity);
  }
  for (const { visit } of game.clients) if (visit) game.store.visits.extend(visit);
  game.store.setWorld('colony', { colony: game.colony.save(), nest: game.nest, at: game.now() });
}

function rememberPlace(entity: Entity, { profile }: Owner) {
  if (!entity.client || entity.hp <= 0 || entity.body.mode === Mode.cell) return;
  profile.meta.at = { t: Date.now(), kind: entity.kind, body: { ...entity.body } };
}
