// Players who are away from their device: after a while they are asked whether they are still there. Without an answer
// the bee goes to rest, so that its place is free for others. Nothing of its life is lost.
import { AWAY } from '../../shared/constants.ts';
import type { Client } from '../client.ts';
import type { Game } from '../game.ts';
import { release } from './departure.ts';
import { arePlacesScarce } from './places.ts';

/** Seconds without a sign of life after which a player gives up the place; 0: never. */
export function awayLimit(game: Game): number {
  return arePlacesScarce(game) ? Math.min(game.awayLimit, AWAY.scarce) : game.awayLimit;
}

/** The player did something, right now or some seconds ago. */
export function noteActivity(game: Game, client: Client, secondsAgo = 0) {
  client.activeAt = game.time - secondsAgo;
  client.askedAt = null;
}

/** Once per second: asks those who seem to be away, and lets the bees rest of those who have not answered. */
export function reviewAttendance(game: Game) {
  const limit = awayLimit(game);
  if (!limit) return;
  const secondsToAnswer = Math.min(AWAY.answer, limit / 2);
  for (const client of game.clients) {
    if (!client.entity) continue;
    if (client.askedAt !== null) {
      if (game.time - client.askedAt >= secondsToAnswer) rest(game, client);
    } else if (game.time - client.activeAt >= limit - secondsToAnswer) ask(game, client, secondsToAnswer);
  }
}

/** Someone who is looking at the life card is not asked: there is nothing to lose, and the card stays open. */
function ask(game: Game, client: Client, seconds: number) {
  client.askedAt = game.time;
  if (client.entity?.alive) client.raw({ t: 'away', s: Math.round(seconds) });
}

/** The player gives up the place and stays connected like a visitor of the start page. */
function rest(game: Game, client: Client) {
  release(game, client);
  client.askedAt = null;
  client.raw({ t: 'rest' });
}
