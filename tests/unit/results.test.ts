// The end of a week in the honey league and of a year of the colony: who is remembered, what the best ones get, who wears
// the crown, and who hears of it when.
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import type { Game } from '../../server/game.ts';
import type { Finisher } from '../../server/hall.ts';
import { lineageOf, lineagePoints } from '../../server/lineage.ts';
import { Store } from '../../server/persist.ts';
import { countExperience, currentWeek, pointsOf, talliesOf } from '../../server/ranking.ts';
import { Kind, YEAR_S } from '../../shared/constants.ts';
import { LOOKS, styleOf } from '../../shared/lineage.ts';
import { MIN_POINTS, type Ranking } from '../../shared/ranking.ts';
import { CROWN_LOOK, MIN_YEAR_POINTS, type Past, PRIZES, prizeFor } from '../../shared/results.ts';
import { advance, createGame, epochFor, type GameSetup, makeExperienced, Player } from './helpers.ts';

const SECOND = 1000;
const WEEK = 7 * 86400 * SECOND;
/** The last seconds of a week. */
const SUNDAY_NIGHT = Date.UTC(2027, 0, 10, 23, 59, 50);

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: SUNDAY_NIGHT });
});

interface Arrival {
  name: string;
  kind?: number;
  /** points for the league */
  points?: number;
  token?: string;
  child?: 1;
}

function enter(game: Game, { points = 0, ...options }: Arrival): Player {
  const player = new Player(game).join({ ...options });
  makeExperienced(player.entity);
  player.entity.duty = null;
  if (points) game.gain(player.entity, 'forager', points / 10);
  return player;
}

/** Somebody who has played this week and left. */
function addAccount({ store }: Game, name: string, points: number) {
  const { id, token } = store.keys.create();
  const profile = { name, bee: null, hornet: null, meta: { lives: 1, best: 0, seen: 0, inv: '' } };
  countExperience(profile, Kind.bee, 'guard', points / 10);
  store.put(id, profile);
  return { id, token };
}

/** The clock of the week moves on, and the game with it. */
function wait(game: Game, milliseconds: number) {
  mock.timers.tick(milliseconds);
  advance(game, 0.2);
}

const flowerOf = (player: Player) => {
  player.entity.refresh();
  return styleOf(player.entity.net.style, 'flower');
};

const rankingFor = (game: Game, player: Player, token = player.token): Ranking => {
  game.message(player.client, { t: 'ranking', token, long: 1 });
  return player.lastMessage('ranking');
};

test('the best players of a week are written down, get their prize and hear of it', () => {
  const game = createGame();
  const ada = enter(game, { name: 'Ada', points: 4000 });
  const bora = enter(game, { name: 'Bora', kind: Kind.hornet, points: 3000 });
  const cem = enter(game, { name: 'Cem', points: MIN_POINTS - 10 });
  const child = enter(game, { name: 'Papatya', child: 1, points: 9000 });
  const deniz = addAccount(game, 'Deniz', 3500);
  const cheat = addAccount(game, 'Hile', 90000);
  game.store.addBan({ player: cheat.id, network: '', name: 'Hile', reason: '', at: 0, until: 0 });
  const week = currentWeek();
  const before = [ada, bora].map(({ entity }) => lineagePoints(entity.owner!.profile));
  advance(game, 0.2);
  assert.equal(ada.lastMessage('results'), undefined, 'the week is not over yet');

  wait(game, 11 * SECOND);
  const result = ada.lastMessage('results');
  assert.deepEqual(result.week, {
    no: week,
    place: 1,
    points: 4000,
    players: 3,
    prize: PRIZES.week.best[0],
    top: [
      { place: 1, name: 'Ada', kind: Kind.bee, points: 4000, me: 1 },
      { place: 2, name: 'Deniz', kind: Kind.bee, points: 3500 },
      { place: 3, name: 'Bora', kind: Kind.hornet, points: 3000 },
    ],
  });
  assert.equal(result.missed, undefined);
  assert.equal(bora.lastMessage('results').week.place, 3);
  assert.equal(cem.lastMessage('results'), undefined, 'without a place there is nothing to tell');
  assert.equal(child.lastMessage('results'), undefined);

  const prizes = [ada, bora].map(({ entity }, i) => lineagePoints(entity.owner!.profile) - before[i]!);
  assert.deepEqual(prizes, [PRIZES.week.best[0], PRIZES.week.best[2]]);
  assert.equal(lineagePoints(game.store.get(deniz.id)!), 3500 + PRIZES.week.best[1]!, 'also for somebody who is away');
  assert.equal(pointsOf(talliesOf(ada.entity.owner!.profile).all), 4000, 'the league stays as it was');
  const news = ada.messages('chat').flatMap(({ l }) => l);
  assert.deepEqual(
    news.filter(({ what }) => what === 'champion').map(({ note }) => note),
    ['Ada'],
  );
  wait(game, 60 * SECOND);
  assert.equal(ada.messages('results').length, 1);
});

test('the crown is worn for a week, in place of a flower', () => {
  const store = new Store(':memory:');
  const first = createGame({ store });
  const ada = enter(first, { name: 'Ada', points: 900 });
  const bora = enter(first, { name: 'Bora', points: 800 });
  assert.ok(CROWN_LOOK > LOOKS.flower.length, 'nobody can choose it');
  assert.equal(flowerOf(ada), 0);
  wait(first, 11 * SECOND);
  assert.deepEqual([ada, bora].map(flowerOf), [CROWN_LOOK, 0]);
  first.message(ada.client, { t: 'peek', token: ada.token });
  assert.equal(styleOf(ada.lastMessage('peek').me.style, 'flower'), CROWN_LOOK, 'on the start page as well');
  assert.equal(rankingFor(first, bora).champion?.name, 'Ada');
  first.saveAll(true);

  // after a restart it is still there, and a new life keeps it
  const second = createGame({ store });
  const again = enter(second, { name: 'Ada', token: ada.token });
  assert.equal(flowerOf(again), CROWN_LOOK);
  const other = enter(second, { name: 'Bora', token: bora.token, points: 500 });
  assert.equal(flowerOf(other), 0);
  wait(second, WEEK);
  assert.deepEqual([again, other].map(flowerOf), [0, CROWN_LOOK]);
  wait(second, WEEK);
  assert.deepEqual([again, other].map(flowerOf), [0, 0], 'nobody has played last week');
  assert.equal(rankingFor(second, other).champion, null);
});

test('weeks that end while no server is running are not lost', () => {
  const store = new Store(':memory:');
  const game = createGame({ store });
  const ada = enter(game, { name: 'Ada', points: 700 });
  const week = currentWeek();
  game.saveAll(true);
  ada.leave();
  mock.timers.tick(WEEK);
  const deniz = addAccount(game, 'Deniz', 600);
  mock.timers.tick(WEEK);
  const next = createGame({ store });
  assert.deepEqual(
    next.store.hall.best('week', 0).map(({ no, name, place }) => [no - week, name, place]),
    [
      [1, 'Deniz', 1],
      [0, 'Ada', 1],
    ],
  );
  assert.ok(next.weeks.isChampion(deniz.id));
  assert.equal(next.weeks.closed, currentWeek() - 1);
});

test('at the very first start nobody has won last week', () => {
  const game = createGame();
  const id = addAccount(game, 'Ada', 700).id;
  assert.deepEqual([game.weeks.closed, game.weeks.winner()], [currentWeek() - 1, null]);
  wait(game, 11 * SECOND);
  assert.ok(game.weeks.isChampion(id));
});

test('whoever was away hears of it at the next visit, and only once', () => {
  const game = createGame();
  const ada = enter(game, { name: 'Ada', points: 700 });
  const { token } = ada;
  ada.leave();
  advance(game, 1);
  wait(game, 11 * SECOND);
  const back = enter(game, { name: 'Ada', token });
  const { week, year, missed } = back.lastMessage('results');
  assert.deepEqual([week.place, week.prize, year, missed], [1, PRIZES.week.best[0], undefined, 1]);
  back.leave();
  advance(game, 1);
  assert.equal(enter(game, { name: 'Ada', token }).lastMessage('results'), undefined);
});

test('the prizes end with the tenth place, and only the best three stay in the books', () => {
  assert.deepEqual(
    [0, 1, 3, 4, 10, 11].map((place) => prizeFor('week', place)),
    [0, 2000, 800, 300, 300, 0],
  );
  assert.deepEqual(
    [1, 3, 4].map((place) => prizeFor('year', place)),
    [200, 80, 0],
  );
  const { hall } = new Store(':memory:');
  const finishers: Finisher[] = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, kind: 0, points: 100 - i }));
  for (let no = 1; no <= 6; no++) hall.add('week', no, finishers);
  assert.deepEqual(
    [1, 2, 3, 6].map((no) => hall.countPlaces('week', no)),
    [3, 3, 12, 12],
  );
  assert.deepEqual(hall.trophiesOf('p0'), { week: [6, 0, 0], year: [0, 0, 0] });
  assert.deepEqual(hall.trophiesOf('p2').week, [0, 0, 6]);
  assert.deepEqual(hall.trophiesOf('p5').week, [0, 0, 0]);
});

// ---- the year of the colony ----

/** Seconds before winter begins. */
const BEFORE_WINTER = 3;
const createLateGame = (setup: GameSetup = {}) => createGame({ epoch: epochFor(3) + YEAR_S - BEFORE_WINTER, ...setup });

test('when winter begins the year is over', () => {
  const game = createLateGame();
  const ada = enter(game, { name: 'Ada', points: 500 });
  const bora = enter(game, { name: 'Bora', kind: Kind.hornet, points: 900 });
  const cem = enter(game, { name: 'Cem', points: MIN_YEAR_POINTS - 10 });
  enter(game, { name: 'Papatya', child: 1, points: 5000 });
  game.year.count('swarms');
  game.year.count('won');
  game.year.count('won');
  const { now } = rankingFor(game, ada).past!;
  assert.deepEqual([now.no, now.me, now.top.map(({ name }) => name)], [1, { place: 2, points: 500 }, ['Bora', 'Ada']]);
  assert.ok(now.left <= BEFORE_WINTER, `${now.left} s left`);

  advance(game, BEFORE_WINTER + 2);
  const { year } = bora.lastMessage('results');
  assert.deepEqual([year.no, year.place, year.points, year.players, year.prize], [1, 1, 900, 2, PRIZES.year.best[0]]);
  assert.deepEqual(
    year.top.map(({ name, kind, me }: { name: string; kind: number; me?: 1 }) => [name, kind, me]),
    [
      ['Bora', Kind.hornet, 1],
      ['Ada', Kind.bee, undefined],
    ],
  );
  const { pop, honey, swarms, won, lost, queens } = year.figures;
  assert.deepEqual([swarms, won, lost, queens], [1, 2, 0, 0]);
  assert.ok(pop > 20 && honey > 0);
  assert.equal(year.record, undefined, 'there is nothing to compare it with');
  assert.equal(lineageOf(bora.entity.owner!.profile).won, PRIZES.year.best[0]);
  assert.deepEqual([cem.lastMessage('results').year.place, cem.lastMessage('results').year.prize], [0, 0]);
  const past = rankingFor(game, ada).past!;
  assert.deepEqual([past.now.no, past.now.me, past.now.top], [2, null, []], 'the next year begins');
  assert.ok(past.now.left > YEAR_S - 10);
  assert.equal(past.years[0]!.top[1]!.me, 1);
  assert.deepEqual(past.trophies, { week: [0, 0, 0], year: [0, 1, 0] });
});

test('a year goes on after a restart, and ends also while no server is running', () => {
  const store = new Store(':memory:');
  const epoch = epochFor(1);
  const game = createGame({ store, epoch });
  const ada = enter(game, { name: 'Ada', points: 500 });
  game.year.count('foes');
  game.saveAll(true);

  const second = createGame({ store, epoch: epoch + 60 });
  const again = enter(second, { name: 'Ada', token: ada.token, points: 100 });
  assert.deepEqual(second.year.now(ada.account).me, { place: 1, points: 600 });
  second.saveAll(true);

  const third = createGame({ store, epoch: epoch + YEAR_S });
  advance(third, 2);
  const back = enter(third, { name: 'Ada', token: again.token });
  const { year, week, missed } = back.lastMessage('results');
  assert.deepEqual([year.place, year.points, year.figures.foes, week, missed], [1, 600, 1, undefined, 1]);
});

test('a year with more honey than any before is a record', () => {
  const game = createLateGame();
  const ada = enter(game, { name: 'Ada', points: 500 });
  const figures = { pop: 60, honey: 1, swarms: 0, queens: 0, won: 0, lost: 0, foes: 0, storeys: 0, prey: 0 };
  game.store.hall.addYear(1, 0, figures);
  const late = createLateGame({ store: game.store });
  const again = enter(late, { name: 'Ada', token: ada.token });
  advance(late, BEFORE_WINTER + 2);
  const { year } = again.lastMessage('results');
  assert.deepEqual([year.no, year.record], [2, 1]);
});

// ---- the page with the champions ----

test('the champions of the last weeks and years, the latest first', () => {
  const game = createGame();
  const { hall } = game.store;
  const ada = enter(game, { name: 'Ada', points: 100 });
  const deniz = addAccount(game, 'Deniz', 100);
  const week = game.weeks.closed;
  const places = (...ids: string[]) => ids.map((id, i) => ({ id, kind: 0, points: 500 - i }));
  hall.add('week', week - 20, places(ada.account));
  hall.add('week', week - 1, places(deniz.id, ada.account));
  hall.add('week', week, places(ada.account, deniz.id));
  game.message(ada.client, { t: 'family', do: 'found', name: 'Kovan', emblem: 2, color: 3 });
  const family = game.store.families.idOf(ada.account);
  hall.add('family', week, [{ id: String(family), kind: 0, points: 900 }]);
  const { weeks, years, trophies } = rankingFor(game, ada).past as Past;
  assert.deepEqual(
    weeks.map(({ no, top, family }) => [week - no, top.map(({ name }) => name), family?.name]),
    [
      [0, ['Ada', 'Deniz'], 'Kovan'],
      [1, ['Deniz', 'Ada'], undefined],
    ],
    'the week long ago is not shown',
  );
  assert.deepEqual([weeks[0]!.top[0]!.me, weeks[1]!.top[0]!.me], [1, undefined]);
  assert.deepEqual([years, trophies], [[], { week: [2, 1, 0], year: [0, 0, 0] }], 'but it still counts');
  const stranger = new Player(game);
  assert.equal(rankingFor(game, stranger, 'nobody').past!.trophies, null);
});
