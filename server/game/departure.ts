// A player leaves, or loses the connection. At home the bee sleeps until the player comes back. Elsewhere it flies home by
// itself, and nobody can touch it on the way: a bad connection does not cost a life.
import { Mode } from '../../shared/actions.ts';
import { Brain } from '../bots.ts';
import type { Client } from '../client.ts';
import type { Entity, Owner } from '../entity.ts';
import type { Game } from '../game.ts';
import { sendHelpers } from './casualties.ts';
import { depthAtHome } from './surroundings.ts';

/** A bee whose player was cut off outside flies home on its own for this long, in seconds. */
const ORPHAN_SECONDS = 60;
/** From here on a being is inside its own home: 0 outside … 1 inside. */
const AT_HOME = 0.6;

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

/** The player lets go of the bee or hornet. */
export function release(game: Game, client: Client) {
  const { entity } = client;
  endVisit(game, client);
  client.entity = null;
  if (!entity || entity.client !== client) return;
  game.families.farewell(entity);
  entity.client = null;
  sendHome(game, entity);
  // the others go on without this one from now on, whatever happens until the next look at the party
  game.teams.step();
}

/** A being that nobody steers any more: at home it sleeps, elsewhere it finds the way home by itself. */
export function sendHome(game: Game, entity: Entity) {
  if (!entity.alive) {
    game.disown(entity);
    return;
  }
  const { combat } = game;
  combat.release(entity);
  // a wounded bee is still carried home, but prey is not
  if (entity.isHornet) combat.drop(entity, true);
  if (depthAtHome(game, entity) > AT_HOME && !entity.isInTrouble) {
    if (entity.owner) rememberPlace(entity, entity.owner);
    park(game, entity);
    return;
  }
  game.save(entity);
  entity.queue = [];
  entity.bot = new Brain(game, entity, 'homing');
  entity.orphan = ORPHAN_SECONDS;
  entity.input = { ...entity.input, wx: 0, wy: 0, wz: 0, btn: 0 };
  // its player cannot call for help any more
  if (entity.hp <= 0) sendHelpers(game, entity);
}

/** Whether a being without its player is where it can sleep, or has been on the way for long enough. */
export function hasArrived(game: Game, entity: Entity): boolean {
  return !entity.isInTrouble && (entity.orphan <= 0 || depthAtHome(game, entity) > AT_HOME);
}

function endVisit(game: Game, client: Client) {
  if (client.visit) game.store.visits.extend(client.visit);
  client.visit = 0;
}

export function save(game: Game, entity: Entity) {
  if (!entity.owner) return;
  const { id, profile } = entity.owner;
  if (entity.alive) {
    // a bee that has not left its cell is born again next time
    if (entity.isBee) profile.bee = entity.body.mode === Mode.cell ? null : entity.save();
    else profile.hornet = entity.save();
  }
  game.store.put(id, profile);
}

/** `isRestarting`: connected players who come back in time continue where they were. */
export function saveAll(game: Game, isRestarting: boolean) {
  for (const entity of game.entities) {
    if (!entity.owner || !entity.alive) continue;
    if (isRestarting && entity.client) rememberPlace(entity, entity.owner);
    game.save(entity);
  }
  for (const { visit } of game.clients) if (visit) game.store.visits.extend(visit);
  game.bonds.save();
  game.families.save(isRestarting);
  game.year.save();
  game.store.setWorld('colony', { colony: game.colony.save(), nest: game.nest.save(), at: game.now() });
}

/** Whoever comes back soon goes on in the same place. */
function rememberPlace(entity: Entity, { profile }: Owner) {
  if (entity.hp <= 0 || entity.body.mode === Mode.cell) return;
  profile.meta.at = { t: Date.now(), kind: entity.kind, body: { ...entity.body } };
}
