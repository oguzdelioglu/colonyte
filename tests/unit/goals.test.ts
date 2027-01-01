// The goals of the week: three for everybody, others in the next week, and what they bring.
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { lineagePoints } from '../../server/lineage.ts';
import { pointsOf, talliesOf } from '../../server/ranking.ts';
import { Kind } from '../../shared/constants.ts';
import { GOAL_POINTS, GOAL_ROWS, GOALS, GOALS_A_WEEK, type Goal, type GoalKind, goalSize } from '../../shared/goals.ts';
import { advance, createGame, joinAsPair, makeExperienced, Player } from './helpers.ts';

const DAY = 24 * 3600_000;

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 6, 12) });
});

function createPlayer(kind: number = Kind.bee, game = createGame()) {
  const player = new Player(game).join({ name: 'Ada', kind });
  makeExperienced(player.entity);
  const goals = (): Goal[] => {
    advance(game, 1.1);
    return player.lastMessage('goals').own;
  };
  return { game, player, goals };
}

test('three goals, one of each row, in half the size for a young lineage', () => {
  for (const [side, kind] of [
    ['bee', Kind.bee],
    ['hornet', Kind.hornet],
  ] as const) {
    const goals = createPlayer(kind).goals();
    assert.equal(goals.length, GOALS_A_WEEK);
    for (const [index, { k, n, c }] of goals.entries()) {
      assert.ok(GOAL_ROWS[side][index]!.includes(k));
      assert.equal(n, goalSize(k, 0));
      assert.equal(c, 0);
    }
  }
  assert.equal(goalSize('duty', 0), 8);
  assert.equal(goalSize('duty', 5), GOALS.duty);
  assert.equal(goalSize('rescue', 0), 1);
});

test('there are none before the lessons are finished', () => {
  const game = createGame();
  const player = new Player(game).join({ name: 'Ada' });
  advance(game, 1.1);
  assert.deepEqual(player.lastMessage('goals').own, []);
  game.count(player.entity, 'feed', 5);
  makeExperienced(player.entity);
  advance(game, 1.1);
  assert.equal(player.lastMessage('goals').own.length, GOALS_A_WEEK);
});

test('a reached goal raises the lineage, but not the league', () => {
  const { game, player, goals } = createPlayer();
  const [, { k, n }] = goals() as [Goal, Goal, Goal];
  const { profile } = player.entity.owner!;
  // a task that happens to ask for the same would bring points of its own
  player.entity.duty = null;
  const league = pointsOf(talliesOf(profile).all);
  const before = lineagePoints(profile);
  game.count(player.entity, k, n - 1);
  assert.equal(goals()[1]!.c, n - 1);
  assert.equal(player.lastMessage('goal'), undefined);
  game.count(player.entity, k, 1);
  game.count(player.entity, k, 50);
  advance(game, 1.1);
  const { own, won, left } = player.lastMessage('goals');
  assert.deepEqual([own[1].c, won], [n, GOAL_POINTS]);
  assert.ok(left > 4 * 24 * 3600 && left < 5 * 24 * 3600, 'until Monday');
  assert.equal(player.messages('goal').length, 1);
  assert.deepEqual((({ pts, left: open }) => [pts, open])(player.lastMessage('goal')), [GOAL_POINTS, 2]);
  assert.equal(pointsOf(talliesOf(profile).all), league);
  assert.equal(lineagePoints(profile), before + GOAL_POINTS);
});

test('finished tasks count', () => {
  const { game, player, goals } = createPlayer();
  const { entity } = player;
  const before = goals()[0]!;
  assert.deepEqual([before.k, before.c], ['duty', 0]);
  entity.duty = { k: 'feed', goal: 1, n: 0, job: 'nurse', step: -1 } as any;
  game.count(entity, 'feed', 1);
  assert.equal(goals()[0]!.c, 1);
});

test('the next week brings others, and the same account always gets the same ones', () => {
  const { game, player, goals } = createPlayer();
  const first = goals();
  game.count(player.entity, 'duty', 3);
  mock.timers.tick(7 * DAY);
  const second = goals();
  assert.deepEqual(
    second.map(({ c }) => c),
    [0, 0, 0],
  );
  assert.notEqual(second[1]!.k, first[1]!.k);
  assert.notEqual(second[2]!.k, first[2]!.k);
  const kinds = new Set<GoalKind>();
  for (let week = 0; week < 12; week++) {
    mock.timers.tick(7 * DAY);
    for (const { k } of goals()) kinds.add(k);
  }
  assert.ok(kinds.size >= 7, `only ${[...kinds]}`);
  assert.ok(!kinds.has('joint'), 'nobody is there to do it with');
});

test('a task for two is only asked from somebody who has company', () => {
  const game = createGame();
  const [ada] = joinAsPair(game);
  makeExperienced(ada.entity);
  const kinds = new Set<GoalKind>();
  for (let week = 0; week < 12; week++) {
    advance(game, 1.1);
    for (const { k } of ada.lastMessage('goals').own as Goal[]) kinds.add(k);
    mock.timers.tick(7 * DAY);
  }
  assert.ok(kinds.has('joint'));
});

test('whoever changes the side gets goals of that side, as long as nothing of the others is done', () => {
  const game = createGame();
  const { player, goals } = createPlayer(Kind.bee, game);
  goals();
  game.count(player.entity, 'duty', 2);
  const { token } = player;
  const play = (kind: number) => {
    const next = new Player(game).join({ name: 'Ada', kind, token });
    makeExperienced(next.entity);
    advance(game, 1.1);
    return { next, own: next.lastMessage('goals').own as Goal[] };
  };
  player.leave();
  const hornet = play(Kind.hornet);
  assert.ok(GOAL_ROWS.hornet[1]!.includes(hornet.own[1]!.k));
  assert.equal(hornet.own[0]!.c, 2, 'the tasks stay');
  game.count(hornet.next.entity, hornet.own[1]!.k, 1);
  hornet.next.leave();
  assert.deepEqual(play(Kind.bee).own[1], { ...hornet.own[1], c: 1 });
});
