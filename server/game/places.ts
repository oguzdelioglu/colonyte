// How many players find a place. The rules for the growth are in shared/places.ts; here the server sees to it that it
// can carry everybody.
import { Kind } from '../../shared/constants.ts';
import { beePlaces, hornetPlaces, type MeadowPlaces } from '../../shared/places.ts';
import type { Game } from '../game.ts';

/** When a tick takes longer than this on average (ms), nobody else is let in. There are 33 ms for each. */
const MAX_TICK_MS = 14;
/** With less room than this share of all places, they are scarce. */
const SCARCE_SHARE = 0.1;

function countPlayersOf(game: Game, kind: number): number {
  let count = 0;
  for (const { entity } of game.clients) if (entity?.kind === kind) count++;
  return count;
}

/** Number of players, also those who look at their life card. */
export function countPlayers(game: Game): number {
  let count = 0;
  for (const { entity } of game.clients) if (entity) count++;
  return count;
}

/** How many more players the server can carry. */
export function roomForMore(game: Game): number {
  return game.tickAverage > MAX_TICK_MS ? 0 : Math.max(0, game.maxPlayers - countPlayers(game));
}

export const arePlacesScarce = (game: Game) => roomForMore(game) < game.maxPlayers * SCARCE_SHARE;

export function countPlaces(game: Game): MeadowPlaces {
  const bees = countPlayersOf(game, Kind.bee);
  const hornets = countPlayersOf(game, Kind.hornet);
  const room = roomForMore(game);
  return {
    bees: { taken: bees, total: Math.min(beePlaces(bees), bees + room) },
    // at the limit no hornet has to leave, but no other one comes
    hornets: { taken: hornets, total: Math.max(hornets, Math.min(hornetPlaces(bees, hornets), hornets + room)) },
  };
}
