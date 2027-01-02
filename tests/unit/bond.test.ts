// The bond between two players: how it grows, what it gives to both, and that it is still there on another day.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Game } from '../../server/game.ts';
import { applyLineage, lineageOf } from '../../server/lineage.ts';
import { Store } from '../../server/persist.ts';
import { Mode } from '../../shared/actions.ts';
import { BOND_GIFTS, BOND_STEPS, bondExtra, bondStep, TOGETHER, TWIN_LOOK, wayToBondStep } from '../../shared/bond.ts';
import { DOWN_S, Kind, SIGNALS } from '../../shared/constants.ts';
import { LOOK_PLACES, LOOKS, packStyle, styleOf } from '../../shared/lineage.ts';
import { SURGE } from '../../shared/surge.ts';
import { advance, createGame, joinAsPair, Player } from './helpers.ts';

const COME = SIGNALS.indexOf('come');

/** Two players who are in one party, with so many points already. */
function createPair(points = 0, kind: number = Kind.bee, game: Game = createGame({ hornets: false })) {
  const [ada, bora] = joinAsPair(game, kind);
  if (points) {
    const bond = { points, seconds: points * 60, tasks: 0, relay: 0, since: 1000, seen: 1000, asked: 0, more: {} };
    game.store.bonds.put([ada.account, bora.account].sort() as [string, string], bond);
    // what was known before has to be read again
    (game.bonds as any).known.clear();
  }
  const place = (player: Player, x: number) => {
    const { body } = player.entity;
    Object.assign(body, { x, y: 120, z: 900, mode: Mode.fly, vx: 0, vy: 0, vz: 0 });
    Object.assign(player.entity, { energy: 100, heat: 36, inside: 0 });
  };
  const meet = (distance: number) => {
    place(ada, 0);
    place(bora, distance);
  };
  return { game, ada, bora, meet };
}

/** Both stay where they are and keep playing. */
function playFor({ game, ada, bora, meet }: ReturnType<typeof createPair>, seconds: number, distance: number) {
  for (let i = 0; i < seconds; i++) {
    meet(distance);
    for (const { client } of [ada, bora]) client.activeAt = game.time;
    advance(game, 1);
  }
}

const bondOf = (player: Player) => player.lastMessage('party').l.find(({ bond }: any) => bond).bond;

test('the steps, and what is missing for the next one', () => {
  assert.equal(BOND_STEPS.length, 5);
  assert.deepEqual([0, 9.9, 10, 45, 1000, 9999].map(bondStep), [0, 0, 1, 2, 5, 5]);
  assert.deepEqual(wayToBondStep(25), { missing: 20, share: (25 - 10) / 35 });
  assert.equal(wayToBondStep(1000), null);
  const extras = [0, 1, 2, 3, 4, 5].map(bondExtra);
  assert.deepEqual(extras, [0, 0.05, 0.06, 0.07, 0.08, 0.1]);
});

test('a bond grows by a point for every minute side by side, and not while the two are apart', () => {
  const pair = createPair();
  playFor(pair, 120, 50);
  const { points, seconds } = pair.game.store.bonds.get(
    [pair.ada.account, pair.bora.account].sort() as [string, string],
  ) ?? { points: 0, seconds: 0 };
  assert.ok(points > 1.4 && points < 2.1, `${points} points after two minutes, stored every half a minute`);
  assert.ok(seconds > 85 && seconds < 125);
  const before = bondOf(pair.ada);
  assert.equal(before.minutes, bondOf(pair.bora).minutes, 'both are told the same');
  playFor(pair, 120, TOGETHER + 100);
  assert.deepEqual(bondOf(pair.ada), before, 'further apart nothing happens');
});

test('somebody who is not at the keys does not strengthen a bond', () => {
  const pair = createPair();
  const { game, ada, bora, meet } = pair;
  for (let i = 0; i < 240; i++) {
    meet(40);
    ada.client.activeAt = game.time;
    advance(game, 1);
  }
  assert.ok(bondOf(bora).minutes <= 2, `${bondOf(bora).minutes} minutes`);
});

test('a new step is told to both, and brings more points while they are together', () => {
  const pair = createPair(BOND_STEPS[0] - 0.2);
  const { ada, bora } = pair;
  assert.equal(ada.entity.learning, 1);
  playFor(pair, 15, 40);
  assert.deepEqual(
    [ada.lastMessage('bond'), bora.lastMessage('bond')].map(({ by, lv }: any) => [by, lv]),
    [
      ['Bora', 1],
      ['Ada', 1],
    ],
  );
  assert.equal(ada.entity.learning, 1 + bondExtra(1));
  playFor(pair, 3, TOGETHER + 50);
  assert.equal(ada.entity.learning, 1, 'apart it does not work');
});

test('the second step: "come here" leads the other one to the caller from everywhere', () => {
  const pair = createPair(BOND_STEPS[1]);
  const { game, ada, bora } = pair;
  playFor(pair, 2, 1400);
  game.message(ada.client, { t: 'sig', k: COME });
  advance(game, 1);
  assert.equal(bora.lastMessage('sig'), undefined, 'the scent does not reach that far');
  assert.deepEqual([bora.lastMessage('call').by, bora.lastMessage('call').s], ['Ada', BOND_GIFTS.call.seconds]);
  advance(game, 2);
  game.message(ada.client, { t: 'sig', k: COME });
  assert.equal(bora.messages('call').length, 1, 'not again and again');

  const weak = createPair(BOND_STEPS[1] - 1);
  playFor(weak, 2, 1400);
  weak.game.message(weak.ada.client, { t: 'sig', k: COME });
  advance(weak.game, 1);
  assert.equal(weak.bora.lastMessage('call'), undefined);
});

test('the third step: more time for the rescue, and a quicker one', () => {
  const pair = createPair(BOND_STEPS[2]);
  const { game, ada, bora } = pair;
  playFor(pair, 2, 300);
  assert.equal(ada.entity.rescueSeconds, DOWN_S + BOND_GIFTS.care.seconds, 'also while the other one is far away');
  assert.ok(game.bonds.gives('care', ada.entity, bora.entity));
  ada.entity.hp = 0;
  game.fall(ada.entity, null);
  const before = bondOf(bora).points;
  game.revive(ada.entity, bora.entity);
  advance(game, 1);
  assert.equal(bondOf(bora).points, before + 3, 'whoever saves the other one strengthens the bond');
  game.message(bora.client, { t: 'party', do: 'leave' });
  advance(game, 2);
  assert.equal(ada.entity.rescueSeconds, DOWN_S, 'without the party there is nobody to wait for');
});

test('hornets with a strong bond recover twice as fast beside each other', () => {
  const [close, loose] = [BOND_STEPS[2], BOND_STEPS[1]].map((points) => {
    const pair = createPair(points, Kind.hornet);
    playFor(pair, 3, 30);
    const { entity } = pair.ada;
    entity.hp = 40;
    playFor(pair, 20, 30);
    return entity.hp - 40;
  }) as [number, number];
  assert.ok(loose > 2, `${loose} health in 20 seconds`);
  assert.ok(Math.abs(close / loose - BOND_GIFTS.care.recovery) < 0.05, `${close} and ${loose}`);
});

test('the fourth step: a drop of royal jelly strengthens both', () => {
  const pair = createPair(BOND_STEPS[3]);
  const { game, ada, bora } = pair;
  playFor(pair, 2, 60);
  ada.entity.surge = SURGE.tasks;
  game.message(ada.client, { t: 'surge' });
  assert.equal(ada.entity.surgeSeconds, SURGE.seconds);
  assert.equal(bora.entity.surgeSeconds, SURGE.seconds * BOND_GIFTS.jelly.share);
  advance(game, 0.2);
  assert.equal(bora.lastMessage('surge').by, 'Ada');
  assert.equal(ada.lastMessage('surge').by, undefined);
  assert.equal(bora.entity.surge, 0, 'the own drop is not used up');
});

test('the fifth step: both look alike while they are together', () => {
  const pair = createPair(BOND_STEPS[4]);
  const { ada, bora } = pair;
  lineageOf(ada.entity.owner!.profile).look = { crest: 1, flower: 1 };
  applyLineage(ada.entity);
  playFor(pair, 2, 60);
  for (const { entity } of [ada, bora]) {
    assert.equal(styleOf(entity.net.style, 'shimmer'), TWIN_LOOK);
    assert.equal(styleOf(entity.net.style, 'trail'), TWIN_LOOK);
  }
  assert.equal(styleOf(ada.entity.net.style, 'crest'), 1, 'the emblem stays');
  assert.equal(styleOf(ada.entity.net.style, 'flower'), 1);
  assert.equal(styleOf(ada.lastMessage('me').style, 'shimmer'), TWIN_LOOK, 'the own bee as well');
  playFor(pair, 3, TOGETHER + 200);
  assert.equal(ada.entity.net.style, packStyle({ crest: 1, flower: 1 }));
  for (const place of LOOK_PLACES) assert.ok(LOOKS[place].length < TWIN_LOOK, `${place}: nobody can choose it`);
});

test('a bond lasts: after thirty days it goes on where it was', () => {
  const store = new Store(':memory:');
  const first = createPair(BOND_STEPS[2], Kind.bee, createGame({ hornets: false, store }));
  playFor(first, 61, 50);
  first.game.saveAll();
  const { points, tasks, since } = bondOf(first.ada);
  const tokens = [first.ada.token, first.bora.token];

  const game = createGame({ hornets: false, store, epoch: Date.now() / 1000 + 30 * 86400 });
  const [ada, bora] = tokens.map((token, i) => new Player(game).join({ token, name: ['Ada', 'Bora'][i]! })) as [
    Player,
    Player,
  ];
  game.message(ada.client, { t: 'party', do: 'invite', id: bora.entity.id });
  game.message(bora.client, { t: 'party', do: 'accept' });
  advance(game, 1);
  assert.deepEqual([bondOf(ada).points >= points, bondOf(ada).tasks, bondOf(ada).since], [true, tasks, since]);
  assert.equal(store.bonds.of(ada.account).length, 1);
  store.bonds.removeOrphans();
  assert.equal(store.bonds.of(bora.account).length, 1, 'both accounts are still there');
});
