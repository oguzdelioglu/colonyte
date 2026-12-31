// The honey league as the start page shows it: the best players of the week and of all time, and where the asking player
// stands.
import {
  BOARD_SIZE,
  type Board,
  endOfWeek,
  MIN_POINTS,
  type Period,
  type RankedPlayer,
  titleFor,
} from '../../shared/ranking.ts';
import type { Client } from '../client.ts';
import type { Game } from '../game.ts';
import { hashOf, type RankedProfile } from '../persist.ts';
import { currentWeek, mainJobOf, mainKindOf, pointsOf, talliesOf } from '../ranking.ts';

/** The boards are read again after this time. Everyone who looks in between gets the same ones. */
const CACHE_MS = 4000;

interface CachedBoard {
  rows: { id: string; player: RankedPlayer }[];
  players: number;
  readAt: number;
}
const caches = new WeakMap<Game, Map<Period, CachedBoard>>();

function describe({ id, profile }: RankedProfile, period: Period, online: ReadonlySet<string>): RankedPlayer {
  const tallies = talliesOf(profile);
  const tally = tallies[period];
  return {
    name: profile.name,
    kind: mainKindOf(tally),
    points: pointsOf(tally),
    title: titleFor(pointsOf(tallies.all)),
    job: mainJobOf(tally),
    deeds: Object.fromEntries(Object.entries(tally.deeds).map(([deed, count]) => [deed, Math.floor(count)])),
    lives: profile.meta.lives + 1,
    ...(online.has(id) ? { online: 1 as const } : {}),
  };
}

function readBoard(game: Game, period: Period): CachedBoard {
  let cache = caches.get(game);
  if (!cache) {
    cache = new Map();
    caches.set(game, cache);
  }
  const known = cache.get(period);
  if (known && Date.now() - known.readAt < CACHE_MS) return known;
  const online = new Set<string>();
  for (const { entity } of game.clients) if (entity?.owner) online.add(hashOf(entity.owner.token));
  const board = {
    rows: game.store
      .best(period, currentWeek(), MIN_POINTS, BOARD_SIZE)
      .map((row) => ({ id: row.id, player: describe(row, period, online) })),
    players: game.store.countRanked(period, currentWeek(), MIN_POINTS),
    readAt: Date.now(),
  };
  cache.set(period, board);
  return board;
}

function boardFor(game: Game, period: Period, token: string): Board {
  const { rows, players } = readBoard(game, period);
  const id = token && hashOf(token);
  return {
    top: rows.map((row) => (row.id === id ? { ...row.player, me: 1 } : row.player)),
    players,
    me: token ? game.store.standing(token, period, currentWeek(), MIN_POINTS) : null,
  };
}

export function sendRanking(game: Game, client: Client, token: unknown) {
  const key = typeof token === 'string' ? token : '';
  client.raw({
    t: 'ranking',
    left: Math.max(0, Math.round(endOfWeek(currentWeek()) - Date.now() / 1000)),
    week: boardFor(game, 'week', key),
    all: boardFor(game, 'all', key),
  });
}
