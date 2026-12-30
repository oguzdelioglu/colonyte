// A player leaves, and lives are stored.
import { Mode } from '../../shared/actions.ts';
import { Brain } from '../bots.ts';
import type { Client } from '../client.ts';
import type { Ent, Owner } from '../ent.ts';
import type { Game } from '../game.ts';

/** A bee whose player was cut off outside flies home on its own for this long, in seconds. */
const ORPHAN_SECONDS = 60;

/** Stores the life and takes the bee out of the world. */
export function park(game: Game, ent: Ent) {
  game.save(ent);
  game.remove(ent);
}

export function leave(game: Game, client: Client) {
  game.clients.delete(client);
  const { ent } = client;
  client.ent = null;
  if (!ent || ent.client !== client) return;
  ent.client = null;
  if (!ent.alive) {
    ent.owner = null;
    return;
  }
  game.save(ent);
  ent.queue = [];
  const isSafeAtHome = ent.inside > 0.6 && ent.hp > 0 && !ent.holder;
  if (isSafeAtHome) {
    park(game, ent);
    return;
  }
  ent.bot = new Brain(game, ent, 'homing');
  ent.orphan = ORPHAN_SECONDS;
  ent.input = { ...ent.input, wx: 0, wy: 0, wz: 0, btn: 0 };
}

export function save(game: Game, ent: Ent) {
  if (!ent.owner) return;
  const { token, profile } = ent.owner;
  if (ent.alive) {
    // a bee that has not left its cell is born again next time
    if (ent.isBee) profile.bee = ent.body.mode === Mode.cell ? null : ent.save();
    else profile.hornet = ent.save();
  }
  game.store.put(token, profile);
}

/** `isRestarting`: connected players who come back in time continue where they were. */
export function saveAll(game: Game, isRestarting: boolean) {
  for (const ent of game.ents) {
    if (!ent.owner || !ent.alive) continue;
    if (isRestarting) rememberPlace(ent, ent.owner);
    game.save(ent);
  }
  game.store.setWorld('colony', { colony: game.colony.save(), nest: game.nest, at: game.now() });
}

function rememberPlace(ent: Ent, { profile }: Owner) {
  if (!ent.client || ent.hp <= 0 || ent.body.mode === Mode.cell) return;
  profile.meta.at = { t: Date.now(), kind: ent.kind, body: { ...ent.body } };
}
