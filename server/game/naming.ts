// The names of the players. What a page sends goes through the filter in names.ts. A name that the admin has taken away from
// a player does not come back: the page still knows it, and sends it again at every visit.
import type { Game } from '../game.ts';
import { cleanName, nameKey } from '../names.ts';
import type { Profile } from '../persist.ts';

/** So many names that were taken away are remembered for each player. */
const MAX_TAKEN = 20;

const neutralName = (lang: string) => (lang === 'tr' ? 'Arı' : 'Bee');

/** The name for this visit. `isRefused`: it is not the one that the player has asked for, who has to hear of it. */
export function nameFor({ name, meta }: Profile, wanted: string, lang: string): { name: string; isRefused: boolean } {
  const clean = cleanName(wanted, '');
  if (clean && !meta.taken?.includes(nameKey(clean))) return { name: clean, isRefused: false };
  return { name: name || neutralName(lang), isRefused: !!wanted.trim() };
}

/**
 * Takes a name away from a player, who is called Bee from now on and can choose another one. It can be one from before.
 * Returns false when there is nothing to take away.
 */
export function takeName(game: Game, account: string, bad: string): boolean {
  const { store, owned } = game;
  const being = owned.get(account);
  const lang = being?.client?.lang ?? store.accounts.get(account)?.lang ?? '';
  const profile = game.profileOf(account);
  const neutral = neutralName(lang);
  if (!profile || !bad || bad === neutral) return false;

  const key = nameKey(bad);
  const isPresent = nameKey(profile.name) === key;
  const edit = (one: Profile) => {
    one.meta.taken = [...new Set([...(one.meta.taken ?? []), key])].slice(-MAX_TAKEN);
    if (isPresent) one.name = neutral;
  };
  if (being?.owner) {
    edit(being.owner.profile);
    game.save(being);
  } else store.accounts.change(account, edit);
  game.chat.withdrawName(account, profile.meta.key ?? '', bad);
  if (isPresent) showName(game, account, neutral);
  return true;
}

/** Everybody who sees the player learns the new name, the player as well. */
function showName({ entities, clients }: Game, account: string, name: string) {
  for (const entity of entities) {
    if (entity.owner?.id !== account) continue;
    entity.name = name;
    // the pages learn a name together with the being: for them it is a new one
    for (const { known } of clients) known.delete(entity.id);
    entity.client?.raw({ t: 'renamed', name });
  }
  for (const client of clients) if (client.account?.id === account) client.account.name = name;
}
