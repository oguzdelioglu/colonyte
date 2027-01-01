// New players are protected: hornets and robbers leave them alone for two hours and until the lessons are done.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entity } from '../../server/entity.ts';
import { damageShareOf } from '../../server/game/newcomers.ts';
import type { Game } from '../../server/game.ts';
import { Mode } from '../../shared/actions.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { advance, createGame, Player, placeInAir } from './helpers.ts';

const HOUR_S = 3600;
const LESSONS_DONE = 3;
/** Whoever attacks a hornet can be attacked for this long, in seconds. */
const PROVOKED_S = 120;

interface Experience {
  hours?: number;
  taught?: number;
}

function addPlayer(game: Game, name: string, kind: number, { hours = 0, taught = LESSONS_DONE }: Experience = {}) {
  const player = new Player(game).join({ name, kind });
  advance(game, 0.2, [player]);
  const { entity } = player;
  if (entity.isBee) game.emerge(entity);
  Object.assign(entity.owner!.profile.meta, { time: hours * HOUR_S, taught });
  Object.assign(entity, { age: 22, energy: 90, hp: 100, heat: 37, trait: '', perks: [] });
  return player;
}

/** High above the meadow, the bee right in front of the hornet. */
function faceToFace(game: Game, hornet: Entity, bee: Entity) {
  const height = game.world.height(300, 200) + 60;
  placeInAir(hornet, 300, height, 200);
  placeInAir(bee, 300, height, 198);
  for (const entity of [hornet, bee]) Object.assign(entity, { energy: 90, heat: 37, attackCooldown: 0, stun: 0 });
}

/** One press of a button, while both stay where they are. Returns the health that the bee has lost. */
function press(game: Game, attacker: Player, button: number, [hornet, bee]: [Player, Player]) {
  faceToFace(game, hornet.entity, bee.entity);
  // an attack looks a few ticks back, to where the player has seen the others
  advance(game, 0.4, [hornet, bee]);
  const { hp } = bee.entity;
  // the hornet looks along -z, the bee back at it
  attacker.input.yaw = attacker === bee ? Math.PI : 0;
  attacker.input.btn = button;
  advance(game, 0.1, [hornet, bee]);
  attacker.input.btn = 0;
  advance(game, 0.6, [hornet, bee]);
  return hp - bee.entity.hp;
}

function createPair(experience?: Experience) {
  const game = createGame({ bees: 0 });
  const pair: [Player, Player] = [
    addPlayer(game, 'Vespa', Kind.hornet, { hours: 5 }),
    addPlayer(game, 'Ada', Kind.bee, experience),
  ];
  return { game, pair, hornet: pair[0], bee: pair[1] };
}

test('a hornet player can neither bite nor catch a new player, and is told why', () => {
  const { game, pair, hornet, bee } = createPair();
  assert.equal(press(game, hornet, Button.attack, pair), 0);
  for (let i = 0; i < 8; i++) {
    assert.equal(press(game, hornet, Button.guard, pair), 0);
    assert.notEqual(bee.entity.body.mode, Mode.held);
  }
  assert.equal(hornet.messages('spared').length, 1);
  assert.equal(bee.messages('hurt').length, 0);
});

test('after two hours a hornet player can bite', () => {
  const { game, pair, hornet } = createPair({ hours: 2 });
  assert.ok(press(game, hornet, Button.attack, pair) > 10);
  assert.equal(hornet.messages('spared').length, 0);
});

test('whoever attacks a hornet can be attacked for two minutes', () => {
  const { game, pair, hornet, bee } = createPair();
  press(game, bee, Button.attack, pair);
  assert.ok(hornet.entity.hp < 100, 'the new player has stung the hornet');
  assert.ok(press(game, hornet, Button.attack, pair) > 10);
  bee.entity.hp = 100;
  placeInAir(hornet.entity, 600, 200, 600);
  const keepWell = () => void pair.map(({ entity }) => Object.assign(entity, { energy: 90, heat: 37, hp: 100 }));
  advance(game, PROVOKED_S, pair, keepWell);
  assert.equal(press(game, hornet, Button.attack, pair), 0);
});

test('a robber that is left in peace does no harm to a new player', () => {
  const { game, bee } = createPair();
  const robber = game.robbers.send();
  game.combat.hurt(bee.entity, 10, robber, 'robber');
  assert.equal(bee.entity.hp, 100);
  game.combat.hurt(robber, 5, bee.entity, 'sting');
  game.combat.hurt(bee.entity, 10, robber, 'robber');
  assert.equal(bee.entity.hp, 90);
});

test('the protection lasts for two hours and until the lessons are done, but not for ever', () => {
  const { bee } = createPair();
  const isProtected = (hours: number, taught: number) => {
    Object.assign(bee.entity.owner!.profile.meta, { time: hours * HOUR_S, taught });
    return bee.entity.isProtected;
  };
  assert.equal(isProtected(0, LESSONS_DONE), true);
  assert.equal(isProtected(1.9, LESSONS_DONE), true);
  assert.equal(isProtected(2, LESSONS_DONE), false);
  assert.equal(isProtected(2, 0), true);
  assert.equal(isProtected(4, 0), false);
  bee.entity.owner!.profile.meta.lives = 9;
  assert.equal(isProtected(1, LESSONS_DONE), true, 'a short life does not end it');
});

test('the player hears once that it is over', () => {
  const { game, pair, bee } = createPair({ hours: 2 - 3 / HOUR_S });
  advance(game, 8, pair);
  assert.equal(bee.messages('unprotected').length, 1);

  const other = createPair({ hours: 9 });
  advance(other.game, 8, other.pair);
  assert.equal(other.bee.messages('unprotected').length, 0);
});

test('the animals of the meadow strike a new player less hard at first', () => {
  const { bee } = createPair();
  const shareAfter = (hours: number) => {
    bee.entity.owner!.profile.meta.time = hours * HOUR_S;
    return damageShareOf(bee.entity);
  };
  assert.equal(shareAfter(0), 0.45);
  assert.ok(Math.abs(shareAfter(1) - 0.725) < 1e-9);
  assert.equal(shareAfter(2), 1);
  assert.equal(shareAfter(50), 1);
});
