// The profile of a child: a bee that takes half of the damage, out of reach of players, without chat, invitations and league.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendRanking } from '../../server/game/league.ts';
import type { Game } from '../../server/game.ts';
import { currentWeek } from '../../server/ranking.ts';
import { Mode } from '../../shared/actions.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { CHILD } from '../../shared/rules.ts';
import { advance, createGame, makeExperienced, Player, placeInAir } from './helpers.ts';

const FORAGED = 100;

function addPlayer(game: Game, name: string, options: Record<string, unknown> = {}) {
  const player = new Player(game).join({ name, ...options });
  advance(game, 0.2, [player]);
  const { entity } = player;
  if (entity.isBee) game.emerge(entity);
  makeExperienced(entity);
  Object.assign(entity, { age: 22, energy: 90, hp: 100, heat: 37, trait: '', perks: [] });
  return player;
}

/** In the air, right in front of each other. */
function faceToFace(game: Game, one: Player, other: Player) {
  const height = game.world.height(300, 200) + 60;
  placeInAir(one.entity, 300, height, 200);
  placeInAir(other.entity, 300, height, 198);
  one.input.yaw = 0;
  other.input.yaw = Math.PI;
  for (const { entity } of [one, other]) Object.assign(entity, { energy: 90, heat: 37, attackCooldown: 0, stun: 0 });
  // an attack looks a few ticks back, to where the player has seen the others
  advance(game, 0.4, [one, other]);
}

function press(game: Game, attacker: Player, button: number, all: Player[]) {
  attacker.input.btn = button;
  advance(game, 0.1, all);
  attacker.input.btn = 0;
  advance(game, 0.6, all);
}

test('a child and the players on the side of the hornets leave each other alone', () => {
  const game = createGame({ bees: 0 });
  const hornet = addPlayer(game, 'Vespa', { kind: Kind.hornet });
  const child = addPlayer(game, 'Mina', { child: 1 });
  const all = [hornet, child];
  for (const button of [Button.attack, Button.guard, Button.guard, Button.guard]) {
    faceToFace(game, hornet, child);
    press(game, hornet, button, all);
    assert.notEqual(child.entity.body.mode, Mode.held);
  }
  assert.equal(child.entity.hp, 100);
  assert.ok(hornet.messages('spared').length > 0, 'the hornet is told why');
  for (const button of [Button.attack, Button.guard]) {
    faceToFace(game, hornet, child);
    press(game, child, button, all);
    assert.notEqual(child.entity.body.mode, Mode.cling);
  }
  assert.equal(hornet.entity.hp, 100);
});

test('hornets without a player still hunt a child, but it takes only half of the damage', () => {
  const game = createGame({ bees: 0 });
  const [child, other] = [addPlayer(game, 'Mina', { child: 1 }), addPlayer(game, 'Ada')];
  const hornet = game.spawn(Kind.hornet);
  for (const { entity } of [child, other]) game.combat.hurt(entity, 30, hornet, 'hornet');
  const [lost, usual] = [child, other].map(({ entity }) => 100 - entity.hp);
  assert.ok(Math.abs(usual! - 30) < 0.1);
  assert.ok(Math.abs(lost! - 30 * CHILD.damage) < 0.1);
});

test('a child is always a bee, also in the next life', () => {
  const game = createGame({ bees: 0 });
  const child = new Player(game).join({ name: 'Mina', kind: Kind.hornet, child: 1 });
  assert.equal(child.entity.kind, Kind.bee);
  assert.equal(child.lastMessage('welcome').child, 1);
  child.entity.cause = 'age';
  game.die(child.entity, null);
  game.message(child.client, { t: 'reborn', trait: '', kind: Kind.hornet, token: child.token });
  assert.equal(child.entity.kind, Kind.bee);
  const again = new Player(game).join({ token: child.token, kind: Kind.hornet, child: 0 });
  assert.equal(again.entity.kind, Kind.bee, 'the page cannot turn it off by joining');
});

test('a child neither reads nor writes in the chat, and its name is no news', () => {
  const game = createGame();
  const ada = new Player(game).join({ name: 'Ada' }).acceptRules();
  const child = new Player(game).join({ name: 'Mina', child: 1 }).acceptRules();
  game.message(child.client, { t: 'chat', ch: 'all', m: 'hello' });
  game.message(ada.client, { t: 'chat', ch: 'all', m: 'good morning' });
  const linesOf = (player: Player) => player.messages('chat').flatMap(({ l }) => l);
  assert.deepEqual(linesOf(child), []);
  assert.ok(linesOf(ada).some(({ m }) => m === 'good morning'));
  assert.ok(!linesOf(ada).some(({ m, name }) => m === 'hello' || name === 'Mina'));
});

test('strangers can neither find nor invite a child nor ask for its friendship', () => {
  const game = createGame();
  const ada = new Player(game).join({ name: 'Ada' });
  const child = new Player(game).join({ name: 'Mina', child: 1 });
  advance(game, 2);
  game.message(ada.client, { t: 'party', do: 'list' });
  assert.deepEqual(ada.lastMessage('people').l, []);
  game.message(ada.client, { t: 'party', do: 'invite', id: child.entity.id });
  assert.equal(ada.lastMessage('partynews').k, 'closed');
  game.message(ada.client, { t: 'friends', do: 'add', id: child.entity.id });
  assert.equal(ada.lastMessage('partynews').k, 'closed');
  assert.equal(child.messages('invited').length + child.messages('friendask').length, 0);
  assert.equal(child.lastMessage('friends').l.length, 0);
});

test('a child is in no ranking, and its visits are stored without the address', () => {
  const game = createGame();
  const [ada, child] = [addPlayer(game, 'Ada'), addPlayer(game, 'Mina', { child: 1 })];
  for (const { entity } of [ada, child]) {
    game.gain(entity, 'forager', FORAGED);
    game.save(entity);
  }
  assert.equal(game.store.countRanked('all', currentWeek(), 1), 1);
  sendRanking(game, child.client, child.token, true);
  const { week, all } = child.lastMessage('ranking');
  assert.deepEqual([week.me, all.me, all.top.length], [null, null, 1]);
  assert.equal(game.store.visits.of(child.account, 1)[0]!.ip, '');
  assert.notEqual(game.store.visits.of(ada.account, 1)[0]!.ip, '');
  assert.deepEqual(game.store.visits.neighboursOf(child.account, 5), []);
});

test('a parent turns the profile of a child on and off', () => {
  const game = createGame();
  const player = addPlayer(game, 'Mina', { child: 1 });
  game.gain(player.entity, 'forager', FORAGED);
  const turn = (on: number) => {
    advance(game, 1);
    game.message(player.client, { t: 'account', do: 'child', token: player.token, on });
    return player.lastMessage('account').child;
  };
  assert.equal(turn(0), 0);
  assert.equal(player.entity.isChild, false);
  assert.equal(game.store.countRanked('all', currentWeek(), 1), 1);
  game.message(player.client, { t: 'peek', token: player.token });
  assert.equal(player.lastMessage('peek').me.child, undefined);
  assert.equal(turn(1), 1);
  assert.equal(game.store.countRanked('all', currentWeek(), 1), 0);
  game.message(player.client, { t: 'peek', token: player.token });
  assert.equal(player.lastMessage('peek').me.child, 1);
});
