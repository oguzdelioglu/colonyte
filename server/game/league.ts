// The honey league: the best players of the week and of all time, and where the asking player stands. The start page
// shows it, and so does the panel in the game.
import {
  BOARD_SIZE,
  type Board,
  CROWNED_PLACES,
  endOfWeek,
  MIN_POINTS,
  type Neighbour,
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
/** The points of someone who asks during the game are stored first, but not more often than this. */
const FRESH_POINTS_MS = 3000;

interface CachedBoard {
  rows: { id: string; player: RankedPlayer }[];
  players: number;
  readAt: number;
}
const caches = new WeakMap<Game, Map<Period, CachedBoard>>();

/** The keys, as the database knows them, of everyone who is in the game. */
function onlinePlayers(game: Game): Map<string, number> {
  const online = new Map<string, number>();
  for (const { entity } of game.clients) if (entity?.owner) online.set(hashOf(entity.owner.token), entity.id);
  return online;
}

function describe({ id, profile }: RankedProfile, period: Period, online: ReadonlyMap<string, number>): RankedPlayer {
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

function readBoard(game: Game, period: Period, mustBeFresh = false): CachedBoard {
  let cache = caches.get(game);
  if (!cache) {
    cache = new Map();
    caches.set(game, cache);
  }
  const known = cache.get(period);
  if (known && !mustBeFresh && Date.now() - known.readAt < CACHE_MS) return known;
  const online = onlinePlayers(game);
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
  const board = readBoard(game, period);
  const me = token ? game.store.standing(token, period, currentWeek(), MIN_POINTS) : null;
  if (!me) return { top: board.rows.map(({ player }) => player), players: board.players, me: null };
  const id = hashOf(token);
  const placeOnBoard = ({ rows }: CachedBoard) => rows.findIndex((row) => row.id === id);
  // whoever plays sees the own points at once, not those of a few seconds ago
  const known = placeOnBoard(board);
  const isOutdated =
    known < 0 ? me.place > 0 && me.place <= BOARD_SIZE : board.rows[known]!.player.points !== me.points;
  const { rows, players } = isOutdated ? readBoard(game, period, true) : board;
  const index = isOutdated ? placeOnBoard({ rows, players, readAt: 0 }) : known;
  // with equal points the order on the board counts
  if (index >= 0) me.place = index + 1;
  return {
    top: rows.map((row) => (row.id === id ? { ...row.player, me: 1 } : row.player)),
    players,
    me,
    ...(index < 0 && me.place > 0 ? { near: neighboursOf(game, period, token, me.place, me.points) } : {}),
  };
}

/** The own row between the players right ahead and right behind. */
function neighboursOf(game: Game, period: Period, token: string, place: number, points: number): Neighbour[] {
  const { store } = game;
  const week = currentWeek();
  const id = hashOf(token);
  const online = onlinePlayers(game);
  const rowOf = (row: RankedProfile, at: number): Neighbour => {
    const { name, kind, title, points: theirs } = describe(row, period, online);
    return { place: at, name, kind, title, points: theirs, ...(online.has(row.id) ? { online: 1 as const } : {}) };
  };
  const ahead = store.next('ahead', { id, points }, period, week, MIN_POINTS);
  const behind = store.next('behind', { id, points }, period, week, MIN_POINTS);
  const profile = store.get(token);
  const rows: Neighbour[] = [];
  if (ahead) rows.push(rowOf(ahead, Math.min(place - 1, store.placeOf(ahead.points, period, week, MIN_POINTS))));
  if (profile) rows.push({ ...rowOf({ id, profile }, place), me: 1 });
  if (behind) rows.push(rowOf(behind, place + 1));
  return rows;
}

export function sendRanking(game: Game, client: Client, token: unknown) {
  const { entity } = client;
  const key = entity?.owner?.token ?? (typeof token === 'string' ? token : '');
  if (entity?.owner && Date.now() - client.pointsSavedAt > FRESH_POINTS_MS) {
    client.pointsSavedAt = Date.now();
    game.save(entity);
  }
  client.raw({
    t: 'ranking',
    left: Math.max(0, Math.round(endOfWeek(currentWeek()) - Date.now() / 1000)),
    week: boardFor(game, 'week', key),
    all: boardFor(game, 'all', key),
  });
}

/** The beings of the best players of the week, by place; 0 for someone who is not in the game. */
export function crownedBeings(game: Game): number[] {
  const online = onlinePlayers(game);
  if (!online.size) return [];
  return readBoard(game, 'week')
    .rows.slice(0, CROWNED_PLACES)
    .map(({ id }) => online.get(id) ?? 0);
}
