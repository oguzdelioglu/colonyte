// A player wants to be forgotten: the account goes, with everything that it has reached, and every trace of the player in
// the world, with the others and in the database. There is no way back. The pages /delete-account/ and /privacy/ name what
// is deleted here, so they change together with this file.
import { Mode } from '../../shared/actions.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** Returns whether there was such an account. */
export function eraseAccount(game: Game, id: string): boolean {
  const profile = game.profileOf(id);
  if (!profile) return false;
  const { name, meta } = profile;
  const key = meta.key ?? '';
  // as long as the being is in the world, the others can still be told
  game.parties.erase(id);
  game.families.erase(id);
  leaveWorld(game, id, name);
  game.bonds.erase(id);
  if (key) game.friends.erase(key);
  game.chat.erase(id, { name, key });
  game.year.erase(id);
  game.weeks.erase(id);
  game.heirNursings.delete(id);
  game.events.current?.who.delete(id);
  game.journal.erase(id);
  game.store.erase(id, key);
  game.reports.erase(id);
  game.journal.add('erased', null);
  return true;
}

/** The bee or hornet is gone at once, and every page that is open with this account hears why. */
function leaveWorld(game: Game, id: string, name: string) {
  for (const client of game.clients) {
    if (client.account?.id !== id) continue;
    client.raw({ t: 'erased' });
    if (client.entity) client.entity.client = null;
    Object.assign(client, { entity: null, account: null, token: '', visit: 0 });
  }
  // also the one that flies home by itself, and the body of a life that has just ended
  const isOwn = ({ owner, body, name: own }: Entity) =>
    owner ? owner.id === id : body.mode === Mode.dead && own === name;
  for (const entity of game.entities.filter(isOwn)) game.remove(entity);
}
