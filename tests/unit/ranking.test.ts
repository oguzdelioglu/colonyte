// The honey league: who gets points, how the boards are sorted, and that old databases keep their players.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { crownedBeings } from '../../server/game/league.ts';
import type { Profile } from '../../server/persist.ts';
import { Store } from '../../server/persist.ts';
import { countExperience, currentWeek, pointsOf, talliesOf } from '../../server/ranking.ts';
import { Kind } from '../../shared/constants.ts';
import { endOfWeek, MIN_POINTS, type Ranking, titleFor, weekOf } from '../../shared/ranking.ts';
import { createGame, Player } from './helpers.ts';

const profileOf = (name: string): Profile => ({
  name,
  bee: null,
  hornet: null,
  meta: { lives: 0, best: 0, heir: null, trait: '', seen: 0, inv: '', card: null },
});

/** Stores a player with this many points. */
function addPlayer(store: Store, name: string, points: number, kind: number = Kind.bee) {
  const profile = profileOf(name);
  countExperience(profile, kind, 'forager', points / 10);
  const token = store.token();
  store.put(token, profile);
  return { token, profile };
}

const rankingFor = (player: Player, game: ReturnType<typeof createGame>, token = player.token): Ranking => {
  game.message(player.client, { t: 'ranking', token });
  return player.lastMessage('ranking');
};

test('weeks begin on Monday and end seven days later', () => {
  const monday = Date.UTC(2026, 11, 28) / 1000;
  assert.equal(weekOf(monday - 1) + 1, weekOf(monday));
  assert.equal(weekOf(monday + 6.9 * 86400), weekOf(monday));
  assert.equal(endOfWeek(weekOf(monday)), monday + 7 * 86400);
});

test('titles rise with the points', () => {
  assert.deepEqual([0, 99, 100, 2500, 1e6].map(titleFor), [0, 0, 1, 4, 7]);
});

test('work of a player gives points and deeds, work of a bot does not', () => {
  const game = createGame();
  const player = new Player(game).join();
  const { entity } = player;
  game.gain(entity, 'forager', 20);
  game.count(entity, 'flowers', 3);
  game.count(entity, 'dash', 3);
  const bot = game.entities.find((other) => other.bot && other.isBee)!;
  game.gain(bot, 'forager', 500);
  game.save(entity);
  const { week, all } = rankingFor(player, game);
  assert.deepEqual(week, all);
  assert.equal(all.players, 1);
  const [first] = all.top;
  assert.equal(first!.points, 200);
  assert.deepEqual(first!.deeds, { flowers: 3 });
  assert.deepEqual([first!.me, first!.online, first!.job, first!.kind], [1, 1, 'forager', Kind.bee]);
  assert.deepEqual(all.me, { place: 1, points: 200, rival: null });
});

test('points stay after death and grow in the next life', () => {
  const game = createGame();
  const player = new Player(game).join();
  game.gain(player.entity, 'guard', 10);
  player.entity.cause = 'age';
  game.die(player.entity, null);
  game.message(player.client, { t: 'reborn', kind: 0 });
  game.gain(player.entity, 'guard', 5);
  game.save(player.entity);
  const { all } = rankingFor(player, game);
  assert.equal(all.top[0]!.points, 150);
  assert.equal(all.top[0]!.lives, 2);
});

test('everyone sees the best ten, the own place and the next rival', () => {
  const store = new Store(':memory:');
  for (let n = 1; n <= 14; n++) addPlayer(store, `Bee ${n}`, n * 100);
  addPlayer(store, 'Newcomer', MIN_POINTS - 10);
  const { token } = addPlayer(store, 'Hunter', 350, Kind.hornet);
  const game = createGame({ store });
  const visitor = new Player(game);
  const { all, left } = rankingFor(visitor, game, token);
  assert.equal(all.players, 15);
  assert.equal(all.top.length, 10);
  assert.equal(all.top[0]!.name, 'Bee 14');
  assert.deepEqual(all.me, { place: 12, points: 350, rival: { name: 'Bee 4', points: 400 } });
  assert.ok(left > 0 && left <= 7 * 86400);
  const stranger = rankingFor(visitor, game, 'unknown');
  assert.equal(stranger.all.me, null);
  assert.ok(!JSON.stringify(stranger).includes(token));
  const leader = store.standing(addPlayer(store, 'Leader', 5000).token, 'all', currentWeek(), MIN_POINTS);
  assert.deepEqual(leader, { place: 1, points: 5000, rival: { name: 'Bee 14', points: 1400 } });
});

test('someone further down sees the players right ahead and right behind', () => {
  const store = new Store(':memory:');
  for (let n = 1; n <= 14; n++) addPlayer(store, `Bee ${n}`, n * 100);
  const { token } = addPlayer(store, 'Hunter', 350, Kind.hornet);
  const last = addPlayer(store, 'Last', 60);
  const game = createGame({ store });
  const visitor = new Player(game);
  const { near } = rankingFor(visitor, game, token).all;
  assert.deepEqual(
    near!.map(({ place, name, points, me }) => [place, name, points, me]),
    [
      [11, 'Bee 4', 400, undefined],
      [12, 'Hunter', 350, 1],
      [13, 'Bee 3', 300, undefined],
    ],
  );
  const ofLast = rankingFor(visitor, game, last.token).all.near!;
  assert.deepEqual(
    ofLast.map(({ place, name }) => [place, name]),
    [
      [15, 'Bee 1'],
      [16, 'Last'],
    ],
  );
  const { token: leader } = addPlayer(store, 'Leader', 5000);
  assert.equal(rankingFor(visitor, createGame({ store }), leader).all.near, undefined);
});

test('a player who asks during the game sees the points of the last task at once', () => {
  const game = createGame();
  const player = new Player(game).join();
  game.gain(player.entity, 'nurse', 12);
  const { week } = rankingFor(player, game);
  assert.deepEqual(week.me, { place: 1, points: 120, rival: null });
  assert.equal(week.top[0]!.points, 120);
});

test('the best three of the week who are in the game wear a crown', (context) => {
  const game = createGame();
  const players = [5, 40, 30, 20].map((experience) => {
    const player = new Player(game).join();
    game.gain(player.entity, 'forager', experience);
    game.save(player.entity);
    return player;
  });
  const [, first, second, third] = players;
  // the board is read again after some seconds
  context.mock.timers.enable({ apis: ['Date'], now: Date.now() + 5000 });
  assert.deepEqual(crownedBeings(game), [first!.entity.id, second!.entity.id, third!.entity.id]);
});

test('a new week starts from zero, the total stays', () => {
  const store = new Store(':memory:');
  const { token, profile } = addPlayer(store, 'Veteran', 900);
  talliesOf(profile).no -= 1;
  countExperience(profile, Kind.bee, 'nurse', 10);
  store.put(token, profile);
  const [ofWeek] = store.best('week', currentWeek(), MIN_POINTS, 10);
  assert.equal(pointsOf(talliesOf(ofWeek!.profile).week), 100);
  const [ofAll] = store.best('all', currentWeek(), MIN_POINTS, 10);
  assert.equal(pointsOf(talliesOf(ofAll!.profile).all), 1000);
  assert.deepEqual(store.best('week', currentWeek() + 1, MIN_POINTS, 10), []);
  assert.equal(store.standing(token, 'week', currentWeek() + 1, MIN_POINTS)!.place, 0);
});

test('a database from before the ranking gives its players the points of their stored lives', () => {
  const directory = mkdtempSync(join(tmpdir(), 'colonyte-ranking-'));
  try {
    const file = join(directory, 'old.db');
    const old = new DatabaseSync(file);
    old.exec('CREATE TABLE players(id TEXT PRIMARY KEY,code TEXT,updated INTEGER,data TEXT)');
    const profile = { ...profileOf('Pioneer'), bee: { xp: { nurse: 30 }, stat: { feed: 7.5 } } };
    old.prepare('INSERT INTO players VALUES(?,NULL,?,?)').run('x', Date.now(), JSON.stringify(profile));
    old.close();
    for (let start = 0; start < 2; start++) {
      const store = new Store(file);
      const [pioneer] = store.best('all', currentWeek(), MIN_POINTS, 10);
      assert.equal(pioneer!.profile.name, 'Pioneer');
      assert.equal(pointsOf(talliesOf(pioneer!.profile).all), 300);
      const account = store.accounts.get('x')!;
      assert.deepEqual([store.accounts.nameOf('x'), account.kind, account.ip], ['Pioneer', 0, '']);
      store.close();
    }
  } finally {
    rmSync(directory, { recursive: true });
  }
});
