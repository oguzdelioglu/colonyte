// Places for players. They grow with the number of players, so that there is always room for some more of both kinds.
// Bots make up the balance: there are at least seven bees for every hornet, however many players choose to be one.
import { HORNET_RATIO } from './constants.ts';

export interface Places {
  /** Players of this kind. */
  taken: number;
  /** Places for them right now. */
  total: number;
}

/** Places for both kinds. */
export interface MeadowPlaces {
  bees: Places;
  hornets: Places;
}

/** The most players at the same time. tests/load/load.ts checks that a server can carry them. */
export const MAX_PLAYERS = 200;
/** The most bees at the same time, bots included. This limits the hornets, too. */
export const MAX_BEES = 240;

/** Places for bees: `least` without any player, `perPlayer` more for each bee player, in steps. */
const BEE_PLACES = { least: 30, perPlayer: 1.5, step: 5 } as const;
/** Places for hornets: `least`, one more for this many players of both kinds, and always some free ones. */
export const HORNET_PLACES = { least: 4, playersForOne: 4, free: 2 } as const;

export function beePlaces(bees: number): number {
  const { least, perPlayer, step } = BEE_PLACES;
  return Math.ceil((least + bees * perPlayer) / step) * step;
}

export function hornetPlaces(bees: number, hornets: number): number {
  const { least, playersForOne, free } = HORNET_PLACES;
  const share = least + Math.floor((bees + hornets) / playersForOne);
  return Math.min(Math.floor(MAX_BEES / HORNET_RATIO), Math.max(share, hornets + free));
}
