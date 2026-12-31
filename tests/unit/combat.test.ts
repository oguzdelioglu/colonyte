// Bees against bees: when a sting touches, where it lands, wrestling, and robbers from another colony.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Brain } from '../../server/bots.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Mode } from '../../shared/actions.ts';
import { Button, GRAPPLE, Kind, ROBBER, STRIKE } from '../../shared/constants.ts';
import { advance, createGame, faceTowards, Player, placeInAir } from './helpers.ts';

/** A grown-up bee of a player in the open air. All bots stand still. */
function createFighter() {
  const game = createGame({ bees: 6 });
  const player = new Player(game).join();
  const { entity } = player;
  Object.assign(entity, { age: 18, energy: 90, heat: 36 });
  entity.owner!.profile.meta.lives = 1;
  for (const other of game.entities) if (other.bot) other.bot = new Brain(game, other, 'idle');
  placeInAir(entity, 40, game.world.height(40, -300) + 70, -300);
  return { game, player, entity };
}

/** A robber beside the player that does nothing, with its head in the direction (hx, hz). */
function addRobber(game: Game, { body }: Entity, distance: number, hx: number, hz: number) {
  const robber = game.robbers.send();
  robber.bot = new Brain(game, robber, 'idle');
  placeInAir(robber, body.x, body.y, body.z - distance);
  robber.input.yaw = Math.atan2(-hx, -hz);
  advance(game, 0.3);
  return robber;
}

/** One press of the attack key; returns the loss of the robber and the seconds until it was hit. */
function stingOnce(game: Game, player: Player, robber: Entity) {
  faceTowards(player.entity, robber);
  Object.assign(player.input, { yaw: 0, pitch: 0, btn: Button.attack });
  const before = robber.hp;
  const seconds = advance(game, 0.5, [player], () => robber.hp < before);
  const damage = before - robber.hp;
  player.input.btn = 0;
  advance(game, 0.1, [player]);
  return { damage, seconds };
}

test('sting: touches when the animation does, and whoever is gone by then is safe', () => {
  const { game, player, entity } = createFighter();
  const robber = addRobber(game, entity, 2, 1, 0);
  const { damage, seconds } = stingOnce(game, player, robber);
  assert.ok(damage > 10, `damage ${damage}`);
  assert.ok(seconds > STRIKE.sting * 0.6 && seconds < STRIKE.sting + 0.1, `${seconds.toFixed(3)} s`);

  const health = entity.hp;
  const attack = () => {
    advance(game, 1.5, [player]);
    placeInAir(robber, entity.body.x, entity.body.y, entity.body.z - 2);
    Object.assign(robber.input, { yaw: Math.PI, btn: Button.attack });
    robber.bot!.think = () => {};
    advance(game, 0.05, [player]);
    assert.ok(robber.strikeIn > 0);
  };
  attack();
  robber.body.z -= 12;
  advance(game, 0.4, [player]);
  assert.equal(entity.hp, health);
  robber.input.btn = 0;
  attack();
  advance(game, 0.4, [player]);
  assert.ok(entity.hp < health);
});

test('sting: goes in deeper from behind, and is parried from the front', () => {
  const lossFrom = (hz: number) => {
    const { game, player, entity } = createFighter();
    const robber = addRobber(game, entity, 2, 0, hz);
    const { damage } = stingOnce(game, player, robber);
    const hit = player.lastMessage('hit');
    assert.equal(hit.k, ROBBER);
    return { damage, isSoft: hit.soft === 1, venom: robber.venom };
  };
  // the player is at larger z, so a robber with its head towards -z shows its back
  const behind = lossFrom(-1);
  const front = lossFrom(1);
  assert.ok(behind.isSoft && !front.isSoft);
  assert.ok(behind.damage > front.damage * 1.8, `${behind.damage.toFixed(1)} against ${front.damage.toFixed(1)}`);
  assert.ok(behind.venom > front.venom);
});

test('a bee can neither sting nor clasp a bee of its own colony', () => {
  const { game, player, entity } = createFighter();
  const friend = game.entities.find((other) => other.isBee && other.bot)!;
  placeInAir(friend, entity.body.x, entity.body.y, entity.body.z - 1.5);
  const health = friend.hp;
  player.input.btn = Button.attack | Button.guard;
  advance(game, 1.5, [player]);
  assert.equal(friend.hp, health);
  assert.equal(entity.grapple, null);
});

test('wrestling: tapping the attack key wins, the winner stings and both fly apart', () => {
  const { game, player, entity } = createFighter();
  const robber = addRobber(game, entity, 2, 1, 0);
  player.input.btn = Button.guard;
  advance(game, 0.2, [player]);
  assert.equal(entity.body.mode, Mode.grapple);
  assert.equal(robber.body.mode, Mode.grapple);
  assert.equal(player.lastMessage('grapple').id, robber.id);
  let tick = 0;
  let farthest = 0;
  const health = robber.hp;
  const seconds = advance(game, GRAPPLE.seconds, [player], () => {
    player.input.btn = tick++ % 6 < 3 ? Button.attack : 0;
    if (entity.grapple) farthest = Math.max(farthest, Math.sqrt(entity.distanceSquaredTo(robber.body)));
    return !entity.grapple;
  });
  assert.ok(seconds > 1 && seconds < 4, `${seconds.toFixed(1)} s`);
  assert.ok(farthest < 1, 'they hold each other all the time');
  advance(game, 0.1, [player]);
  assert.ok(player.lastMessage('pinned'));
  assert.ok(robber.hp < health - 30, `the final sting: ${health} -> ${robber.hp.toFixed(0)}`);
  assert.equal(entity.stat.grapple, 1);
  advance(game, 0.5, [player]);
  assert.ok(entity.distanceSquaredTo(robber.body) > 9);
  assert.equal(entity.body.mode, Mode.fly);
});

test('wrestling: whoever does nothing loses but survives, and the dash key tears loose', () => {
  const { game, player, entity } = createFighter();
  const robber = addRobber(game, entity, 2, 1, 0);
  player.input.btn = Button.guard;
  advance(game, 0.2, [player]);
  player.input.btn = Button.dash;
  advance(game, 0.2, [player]);
  assert.equal(entity.grapple, null);
  assert.equal(entity.hp > 99, true);

  advance(game, 3.5, [player]);
  placeInAir(entity, 40, 90, -300);
  placeInAir(robber, 40, 90, -302);
  player.input.btn = 0;
  advance(game, 0.1, [player]);
  player.input.btn = Button.guard;
  advance(game, 0.2, [player]);
  assert.ok(entity.grapple);
  player.input.btn = 0;
  advance(game, GRAPPLE.seconds + 0.5, [player]);
  assert.equal(entity.grapple, null);
  assert.ok(entity.hp > 40 && entity.hp < 100, `health ${entity.hp.toFixed(0)}`);
});

test('robbers: an unguarded hive loses honey, and the robber flies off with it', () => {
  const game = createGame({ bees: 2 });
  const robber = game.robbers.send();
  let stolen = 0;
  game.events.stolen = (levels: number) => {
    stolen += levels;
  };
  const seconds = advance(game, 120, [], () => robber.gone);
  assert.ok(robber.gone, `state ${robber.bot!.state}`);
  assert.ok(seconds > 20);
  assert.ok(stolen >= 12, `levels ${stolen}`);
});

test('robbers: the guards of a full colony stop most of them, and no bee has to die for it', () => {
  const game = createGame({ bees: 28 });
  advance(game, 20);
  const robbers = Array.from({ length: 5 }, () => game.robbers.send());
  let grapples = 0;
  let previous: unknown = null;
  advance(game, 150, [], () => {
    const [latest] = game.combat.grapples.slice(-1);
    if (latest && latest !== previous) grapples++;
    previous = latest ?? previous;
    return robbers.every((robber) => robber.gone || !robber.alive);
  });
  const stopped = robbers.filter((robber) => !robber.alive).length;
  assert.ok(stopped >= 3, `stopped ${stopped} of 5`);
  assert.ok(grapples >= 2, `${grapples} matches`);
  assert.ok(game.countAlive(Kind.bee) >= 27);
});

test('robbers: a player is attacked by one at a time and lives through it, a new player is left alone', () => {
  for (const lives of [1, 0]) {
    const { game, player, entity } = createFighter();
    entity.age = lives ? 18 : 1;
    entity.owner!.profile.meta.lives = lives;
    const [x, y, z] = game.world.gate(30);
    const robbers = Array.from({ length: 3 }, () => game.robbers.send());
    let most = 0;
    advance(game, 40, [player], () => {
      placeInAir(entity, x, y, z);
      entity.energy = 90;
      most = Math.max(most, robbers.filter(({ bot }) => bot?.state === 'duel' && bot.opponent === entity).length);
      return false;
    });
    if (!lives) {
      assert.equal(player.messages('hurt').length, 0);
      continue;
    }
    assert.ok(player.messages('hurt').length > 0);
    assert.equal(most, 1);
    assert.ok(entity.hp > 15, `health ${entity.hp.toFixed(0)}`);
  }
});
