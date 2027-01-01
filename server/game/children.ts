// The profile of a child who plays beside a parent. It is always a bee and takes half of the damage, and it and the players
// on the side of the hornets leave each other alone. It neither reads nor writes in the chat, strangers can neither invite
// it nor ask for its friendship, it is not in the league, and its visits are stored without the address.
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** It has turned out that a player is a child, or too young for the chat: nobody has to know where they come from. */
export function forgetAddresses({ store, journal }: Game, account: string) {
  store.visits.forgetAddresses(account);
  journal.forgetAddresses(account);
}

const isHornetPlayer = (entity: Entity) => entity.isHornet && !!entity.owner;

/** A child and a hornet that is a player: neither can harm the other. Hornets without a player still hunt. */
export const keepPeace = (one: Entity, other: Entity) =>
  (one.isChild && isHornetPlayer(other)) || (other.isChild && isHornetPlayer(one));
