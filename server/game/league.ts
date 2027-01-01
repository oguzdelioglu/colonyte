// The honey league: the best players of the week and of all time, and where the asking player stands. The start page
// shows it, and so does the panel in the game.
import {
  BOARD_SIZE,
  type Board,
  DEEDS,
  endOfWeek,
  MIN_POINTS,
  type Neighbour,
  type Period,
  type RankedPlayer,
  SHORT_BOARD_SIZE,
  SHOWN_DEEDS,
  titleFor,
} from '../../shared/ranking.ts';
import type { Client } from '../client.ts';
import type { Game } from '../game.ts';
import type { RankedProfile } from '../persist.ts';
import { currentWeek, mainJobOf, mainKindOf, pointsOf, type Tally, talliesOf } from '../ranking.ts';
import { pastFor } from './results.ts';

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

/** The accounts of everyone who is in the game, with their beings. */
function onlinePlayers(game: Game): Map<string, number> {
  const online = new Map<string, number>();
  for (const { entity } of game.clients) if (entity?.owner) online.set(entity.owner.id, entity.id);
  return online;
}

/** The most frequent deeds, tasks first. */
function mainDeedsOf({ deeds }: Tally): RankedPlayer['deeds'] {
  const counted = DEEDS.map((deed) => [deed, Math.floor(deeds[deed] ?? 0)] as const).filter(([, count]) => count > 0);
  counted.sort(([a, x], [b, y]) => Number(b === 'duty') - Number(a === 'duty') || y - x);
  return Object.fromEntries(counted.slice(0, SHOWN_DEEDS));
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
    deeds: mainDeedsOf(tally),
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

/** Whoever plays sees the own points at once, not those of a few seconds ago: only the own row is read again. */
function withFreshRow(game: Game, period: Period, id: string, points: number): CachedBoard {
  const board = readBoard(game, period);
  const known = board.rows.find((row) => row.id === id);
  if (known ? known.player.points === points : points < MIN_POINTS) return board;
  const profile = game.store.get(id);
  const rows = board.rows.filter((row) => row !== known);
  if (profile && points >= MIN_POINTS) {
    // with equal points the one who was there first stays ahead
    const position = rows.findIndex(({ player }) => player.points < points);
    rows.splice(position < 0 ? rows.length : position, 0, {
      id,
      player: describe({ id, profile }, period, onlinePlayers(game)),
    });
  }
  const players = known ? board.players : game.store.countRanked(period, currentWeek(), MIN_POINTS);
  const fresh = { ...board, rows: rows.slice(0, BOARD_SIZE), players };
  caches.get(game)!.set(period, fresh);
  return fresh;
}

function boardFor(game: Game, period: Period, id: string, size: number): Board {
  const me = id ? game.store.standing(id, period, currentWeek(), MIN_POINTS) : null;
  const { rows, players } = me ? withFreshRow(game, period, id, me.points) : readBoard(game, period);
  const shown = rows.slice(0, size);
  if (!me) return { top: shown.map(({ player }) => player), players, me: null };
  const index = rows.findIndex((row) => row.id === id);
  // with equal points the order on the board counts
  if (index >= 0) me.place = index + 1;
  const isBelow = me.place > 0 && (index < 0 || index >= size);
  return {
    top: shown.map((row) => (row.id === id ? { ...row.player, me: 1 } : row.player)),
    players,
    me,
    ...(isBelow ? { near: neighboursOf(game, period, id, me.place, me.points) } : {}),
  };
}

/** The own row between the players right ahead and right behind. */
function neighboursOf(game: Game, period: Period, id: string, place: number, points: number): Neighbour[] {
  const { store } = game;
  const week = currentWeek();
  const online = onlinePlayers(game);
  const rowOf = (row: RankedProfile, at: number): Neighbour => {
    const { name, kind, title, points: theirs } = describe(row, period, online);
    return { place: at, name, kind, title, points: theirs, ...(online.has(row.id) ? { online: 1 as const } : {}) };
  };
  const ahead = store.next('ahead', { id, points }, period, week, MIN_POINTS);
  const behind = store.next('behind', { id, points }, period, week, MIN_POINTS);
  const profile = store.get(id);
  const rows: Neighbour[] = [];
  if (ahead) rows.push(rowOf(ahead, Math.min(place - 1, store.placeOf(ahead.points, period, week, MIN_POINTS))));
  if (profile) rows.push({ ...rowOf({ id, profile }, place), me: 1 });
  if (behind) rows.push(rowOf(behind, place + 1));
  return rows;
}

/** isWatched: the player looks at the boards and gets all rows. */
export function sendRanking(game: Game, client: Client, token: unknown, isWatched: boolean) {
  const { entity } = client;
  const id = entity?.owner?.id ?? game.store.keys.accountOf(typeof token === 'string' ? token : '');
  const size = isWatched ? BOARD_SIZE : SHORT_BOARD_SIZE;
  if (entity?.owner && Date.now() - client.pointsSavedAt > FRESH_POINTS_MS) {
    client.pointsSavedAt = Date.now();
    game.save(entity);
  }
  client.raw({
    t: 'ranking',
    left: Math.max(0, Math.round(endOfWeek(currentWeek()) - Date.now() / 1000)),
    week: boardFor(game, 'week', id, size),
    all: boardFor(game, 'all', id, size),
    champion: game.weeks.winner(),
    ...(isWatched ? { families: game.families.boardFor(id), past: pastFor(game, id) } : {}),
  });
}

/** The account behind a name on a board, or ''. */
export const accountOnBoard = (game: Game, period: Period, name: string): string =>
  readBoard(game, period).rows.find(({ player }) => player.name === name)?.id ?? '';

/** Everyone in the game who is on the board of the week: number of the being and place. */
export function rankedBeings(game: Game): [id: number, place: number][] {
  const online = onlinePlayers(game);
  if (!online.size) return [];
  return readBoard(game, 'week').rows.flatMap(({ id }, index) => {
    const being = online.get(id);
    return being === undefined ? [] : [[being, index + 1] as [number, number]];
  });
}

/** Who leads the week: the account, and its being in the game or 0. */
export function leaderOfWeek(game: Game): { account: string; being: number } {
  const account = readBoard(game, 'week').rows[0]?.id ?? '';
  return { account, being: onlinePlayers(game).get(account) ?? 0 };
}
