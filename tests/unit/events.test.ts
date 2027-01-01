// World events with a story of their own: the swarm that moves out, the night of frost and the mouse in the hive, and how
// the schedule chooses the next event. The simpler ones are in wild.test.ts and surge-storm.test.ts.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Entity } from '../../server/entity.ts';
import type { Exodus } from '../../server/events/exodus.ts';
import type { Game } from '../../server/game.ts';
import { Act, Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { HOLE, hollowFor } from '../../shared/hollows.ts';
import { HIVE, Surface } from '../../shared/world.ts';
import { advance, createGame, type GameSetup, MIDDLE_CELL, makeExperienced, Player, placeInAir } from './helpers.ts';

/** A fine morning in early summer, the middle of a winter night, and a winter noon. */
const MORNING = { season: 0.8, day: 0.35 };
const NIGHT = { season: 3.5, day: 0 };
const NOON = { season: 3.3, day: 0.5 };

/** Grown bees of players who know the game, on the comb. */
function start(setup: GameSetup, count = 1) {
  const game = createGame({ bees: 8, ...setup });
  const players = Array.from({ length: count }, (_, i) => new Player(game).join({ name: `Bee ${i}` }));
  for (const { entity } of players) {
    makeExperienced(entity);
    game.emerge(entity);
    Object.assign(entity, { age: 22, energy: 100, hp: 100, heat: 37 });
    game.stand(entity, game.world.cell(MIDDLE_CELL + 2 * players.length));
  }
  advance(game, 0.2, players);
  for (const player of players) player.received.length = 0;
  return { game, players, player: players[0]! };
}

/** Runs until the event is over and returns what the player is told about its end. */
function outcomeFor(player: Player, game: Game, players: Player[], onTick = () => {}) {
  const event = game.events.current;
  advance(game, 260, players, () => {
    onTick();
    return game.events.current !== event;
  });
  // messages go out with the next tick
  advance(game, 0.1, players);
  return player.lastMessage('evend');
}

const queensOf = (game: Game) => game.entities.filter(({ kind, alive, gone }) => kind === Kind.queen && alive && !gone);

// ---- the swarm ----

/** A colony that is about to divide, with its queen on the way. */
function startExodus(setup: GameSetup = {}, count = 1) {
  const stage = start({ ...MORNING, ...setup }, count);
  const { game } = stage;
  game.colony.pop = 4000;
  game.colony.succession.mood = 1;
  game.events.start('exodus');
  const event = game.events.current as Exodus;
  const queen = game.entities.find(({ id }) => id === event.details().id)!;
  return { ...stage, event, queen };
}

/** Keeps the player in the air beside the queen as soon as she is outside. */
function stayBeside({ entity }: Player, queen: Entity) {
  if (queen.inside > 0.3) return;
  Object.assign(entity, { energy: 100, heat: 37 });
  const { x, y, z } = queen.body;
  if (entity.distanceSquaredTo(queen.body) > 30 ** 2) placeInAir(entity, x + 6, y + 6, z + 6);
}

test('a swarm that is ready moves out on a fine morning without waiting for its turn', () => {
  const { game, players } = start(MORNING);
  const current = () => game.events.current?.k;
  game.events.next = 1e9;
  advance(game, 2, players);
  assert.equal(current(), undefined);
  game.colony.pop = 4000;
  game.colony.succession.mood = 1;
  game.sky.force = 'rain';
  advance(game, 60, players);
  assert.equal(current(), undefined, 'not in the rain');
  game.sky.force = 'clear';
  advance(game, 90, players, () => current() !== undefined);
  assert.equal(current(), 'exodus');
});

test('with an escort the old queen reaches the hollow tree, and half of the bees move with her', () => {
  const { game, player, players, event, queen } = startExodus();
  const { pop, generation } = game.colony;
  const home = hollowFor(game.world, generation);
  const stages = new Set<unknown>();
  const end = outcomeFor(player, game, players, () => {
    stages.add(event.details().stage);
    stayBeside(player, queen);
  });
  assert.deepEqual([...stages], ['leaving', 'gathering', 'flying', 'arrived']);
  const { body } = queen;
  assert.ok(Math.hypot(body.x - home.x, body.y - home.y, body.z - home.z) < HOLE.radius * 2, 'she is at the hole');
  assert.deepEqual([end.k, end.ok, end.mine], ['exodus', 1, 1]);
  assert.ok(game.colony.pop < pop * 0.65, `${game.colony.pop} of ${pop}`);
  assert.equal(game.colony.generation, generation + 1);
  assert.equal(queensOf(game).length, 0, 'the young queen has not hatched yet');
  assert.ok(!game.colony.succession.hasQueen);
  assert.ok(game.colony.count[Cell.queen]! > 0);
});

test('without an escort the swarm waits in the air, and in the end the queen flies home', () => {
  const { game, player, players, event, queen } = startExodus();
  const { pop, generation } = game.colony;
  advance(game, 120, players);
  assert.equal(event.details().stage, 'flying');
  assert.equal(event.details().alone, 1);
  const waiting = { ...queen.body };
  advance(game, 20, players);
  const moved = Math.hypot(queen.body.x - waiting.x, queen.body.y - waiting.y, queen.body.z - waiting.z);
  assert.ok(moved < 30, `she has flown ${moved} cm further`);
  assert.equal(outcomeFor(player, game, players).ok, 0);
  assert.equal(game.colony.generation, generation);
  assert.ok(game.colony.pop > pop * 0.9);
  advance(game, 60, players, () => !queen.bot!.isReturning);
  assert.equal(queen.body.tag, Surface.comb, 'she walks over the comb again');
  assert.ok(game.colony.succession.hasQueen);
});

test('hornets lie in wait for the swarm; when the queen falls the hive has to raise a new one', () => {
  const { game, player, players, queen } = startExodus({ hornets: true }, 2);
  const escort = () => {
    for (const helper of players) stayBeside(helper, queen);
  };
  let raiders = 0;
  advance(game, 200, players, () => {
    escort();
    raiders = Math.max(raiders, game.entities.filter(({ bot }) => bot?.role === 'hornet' && bot.isRaider).length);
    return raiders > 0;
  });
  assert.equal(raiders, 1, 'the first time only one comes');
  const end = outcomeFor(player, game, players, escort);
  assert.equal(end.ok, 0, 'nobody has fought');
  assert.ok(!queen.alive);
  assert.ok(!game.colony.succession.isSwarming);
  assert.ok(!game.colony.succession.hasQueen);
  assert.ok(game.colony.count[Cell.queen]! > 0, 'young queens grow up');
});

test('a hornet player wants the opposite: biting the queen pays when the swarm fails', () => {
  const { game, player, players, queen } = startExodus();
  const hornet = new Player(game).join({ name: 'Hornet', kind: Kind.hornet });
  makeExperienced(hornet.entity);
  advance(game, 0.3, [...players, hornet]);
  assert.equal(hornet.lastMessage('event')?.k, 'exodus', 'it hears of the swarm');
  game.events.contribute(hornet.entity, 'hit', Kind.queen, 1);
  game.events.contribute(player.entity, 'hit', Kind.hornet, 1);
  game.combat.hurt(queen, 9999, hornet.entity, 'hornet');
  const ofBee = outcomeFor(player, game, [...players, hornet]);
  const ofHornet = hornet.lastMessage('evend');
  assert.deepEqual([ofHornet.ok, ofHornet.mine], [1, 1]);
  assert.deepEqual([ofBee.ok, ofBee.mine], [0, 0]);
});

// ---- frost ----

test('a night of frost: shivering in the cluster, warming numb bees and sealed honey help the hive over it', () => {
  const { game, player, players } = start(NIGHT);
  game.events.next = 1e9;
  const { pop } = game.colony;
  const coldest = game.sky.temp;
  game.events.start('frost');
  const event = game.events.current!;
  player.input.btn = Button.warm;
  advance(game, 20, players);
  assert.ok(event.n > 15 && event.n < 25, `${event.n}`);
  assert.ok(game.sky.temp < coldest - 5, 'it gets much colder');
  assert.ok(game.winter.numb().length >= 2, 'some bees have strayed');
  const before = event.n;
  game.events.contribute(player.entity, 'warm', 0, 6);
  assert.equal(event.n, before + 6);
  const end = outcomeFor(player, game, players, () => {
    player.entity.energy = 90;
  });
  assert.deepEqual([end.k, end.ok, end.mine], ['frost', 1, 1]);
  assert.ok(game.colony.pop > pop * 0.97);
  assert.equal(game.sky.frost, 0);
});

test('two bees that shiver side by side lose less warmth', () => {
  const { game, players } = start(NIGHT, 2);
  const [ada, bora] = players as [Player, Player];
  game.events.start('frost');
  const event = game.events.current!;
  for (const { entity, input } of players) {
    assert.ok(Math.sqrt(ada.entity.distanceSquaredTo(entity.body)) < 6);
    input.btn = Button.warm;
  }
  advance(game, 20, players);
  const together = event.n;
  assert.equal(bora.entity.act, Act.shiver);
  bora.input.btn = 0;
  advance(game, 20, players);
  const alone = event.n - together;
  assert.ok(together > alone * 2.4, `${together} together, ${alone} alone`);
});

test('when nobody keeps the cluster warm bees and brood die and the wax breaks', () => {
  const { game, player, players } = start(NIGHT);
  const { pop } = game.colony;
  const worn = game.colony.count[Cell.worn]!;
  game.events.start('frost');
  assert.equal(outcomeFor(player, game, players).ok, 0);
  assert.ok(game.colony.pop < pop * 0.95, `${game.colony.pop} of ${pop}`);
  assert.ok(game.colony.count[Cell.worn]! > worn + 30);
});

// ---- the mouse ----

function startMouse(setup: GameSetup = {}) {
  const stage = start({ ...NOON, ...setup });
  const { game } = stage;
  game.events.start('mouse');
  const mouse = game.entities.find(({ kind }) => kind === Kind.mouse)!;
  return { ...stage, mouse };
}

test('a mouse comes through the entrance, eats from the comb and leaves with the night', () => {
  const { game, player, players, mouse } = startMouse({ bees: 0 });
  placeInAir(player.entity, 0, 130, 0);
  game.winter.drift = 0.8;
  const worn = game.colony.count[Cell.worn]!;
  const { honey } = game.colony;
  assert.ok(Math.hypot(mouse.body.x - HIVE.x, mouse.body.z - HIVE.z) > HIVE.r0, 'it starts outside');
  advance(game, 10, players, () => mouse.body.tag === Surface.comb);
  assert.equal(mouse.body.tag, Surface.comb);
  assert.ok(game.winter.drift < 0.5, 'it has dug through the snow');
  const end = outcomeFor(player, game, players);
  assert.deepEqual([end.k, end.ok], ['mouse', 0]);
  assert.ok(end.lost > 200, `${end.lost}`);
  assert.ok(game.colony.count[Cell.worn]! > worn + 40);
  assert.ok(game.colony.honey < honey);
  advance(game, 10, players, () => mouse.gone);
  assert.ok(mouse.gone, 'it has run out again');
});

test('stings do not kill the mouse: it leaps from comb to comb, and in the end it runs away', () => {
  const { game, player, players, mouse } = startMouse();
  advance(game, 10, players, () => mouse.body.tag === Surface.comb);
  const places = new Set<string>();
  let isLeaping = false;
  const end = outcomeFor(player, game, players, () => {
    isLeaping ||= mouse.act === Act.carry;
    if (mouse.body.tag === Surface.comb) places.add(`${mouse.body.ref} ${Math.sign(mouse.body.nx)}`);
    if (game.tick % 30 === 0) game.combat.hurt(mouse, 40, player.entity, 'sting');
  });
  assert.ok(isLeaping);
  assert.ok(places.size >= 2, [...places].join(', '));
  assert.deepEqual([end.k, end.ok, end.mine], ['mouse', 1, 1]);
  assert.ok(!mouse.gone && mouse.alive, 'it is still running');
  game.combat.hurt(mouse, 40, player.entity, 'sting');
  advance(game, 10, players, () => mouse.gone);
  assert.ok(mouse.gone);
  assert.equal(player.messages('slain').length, 1, 'whoever has hurt it hears that it is gone');
});

test('the mouse warns before it snaps, and only who is still at that place is hit', () => {
  const { game, player, players, mouse } = startMouse({ bees: 0 });
  const bee = player.entity;
  const standInFront = () => {
    const { body } = mouse;
    const cell = game.world.nearestCell(body.ref, body.nx, body.y + body.hy * 4.5, body.z + body.hz * 4.5);
    if (cell >= 0) game.stand(bee, game.world.cell(cell));
  };
  advance(game, 10, players, () => mouse.body.tag === Surface.comb && mouse.act !== Act.carry);
  const waitForWarning = () =>
    advance(game, 20, players, () => {
      if (mouse.act === Act.guard) return true;
      standInFront();
      bee.hp = 100;
      return false;
    });
  waitForWarning();
  player.received.length = 0;
  advance(game, 1.6, players);
  assert.equal(player.lastMessage('hurt')?.c, 'mouse', 'whoever stays is hit');
  waitForWarning();
  player.received.length = 0;
  // flies away in the last moment
  advance(game, 1.6, players, (elapsed) => {
    if (elapsed > 0.7 && bee.body.mode === Mode.walk) placeInAir(bee, bee.body.x, bee.body.y + 8, bee.body.z + 8);
    return false;
  });
  assert.equal(player.lastMessage('hurt'), undefined);
  assert.equal(player.messages('dodge').length, 1);
});

test('bees of the hive mob the mouse on their comb, but do not drive it off alone', () => {
  const { game, player, players, mouse } = startMouse({ bees: 28 });
  placeInAir(player.entity, 0, 130, 0);
  let most = 0;
  const end = outcomeFor(player, game, players, () => {
    const mobbing = game.entities.filter(({ bot }) => bot?.state === 'duel' && bot.opponent === mouse).length;
    most = Math.max(most, mobbing);
  });
  assert.equal(end.ok, 0);
  assert.ok(most >= 2 && most <= 5, `${most} bees at a time`);
  assert.ok(mouse.hp > mouse.maxHp * 0.3, `${mouse.hp}`);
});

test('an entrance that was narrowed with propolis keeps the mouse out', () => {
  const { game, players } = start({ season: 3.3, day: 0.5 });
  game.colony.gate = 1;
  for (let i = 0; i < 12; i++) {
    game.events.next = 0.1;
    advance(game, 2, players);
    assert.notEqual(game.events.current?.k, 'mouse');
    game.events.end(true);
  }
});

// ---- the schedule ----

test('the winter has events by day and by night, and the same one does not come twice in a row', () => {
  for (const [season, day] of [
    [3.05, 0.05],
    [3.3, 0.5],
    [3.6, 0],
  ] as const) {
    const { game, players } = start({ season, day });
    const kinds: string[] = [];
    for (let i = 0; i < 2; i++) {
      game.events.next = 0.1;
      advance(game, 2, players);
      kinds.push(game.events.current?.k ?? 'none');
      if (game.events.current) game.events.end(true);
    }
    assert.notEqual(kinds[0], 'none', `season ${season}`);
    assert.notEqual(kinds[0], kinds[1]);
  }
});
