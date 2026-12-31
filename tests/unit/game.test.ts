// Rules of the game: quota, heat ball, dance, saving, lost connections, injuries and webs, all in the real game loop at high speed.

import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Brain } from '../../server/bots.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { cleanName } from '../../server/names.ts';
import { Store } from '../../server/persist.ts';
import { Act, Hint, Mode } from '../../shared/actions.ts';
import { Button, hornetCap, Kind } from '../../shared/constants.ts';
import { DANCE } from '../../shared/move.ts';
import { bearing, sunDir } from '../../shared/seasons.ts';
import { HIVE } from '../../shared/world.ts';
import { advance, combCell, createGame, MIDDLE_CELL, Player } from './helpers.ts';

const DEGREES = 57.3;
const distanceBetween = (a: Entity['body'], b: Entity['body']) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('the quota of hornets cannot be exceeded; when it is full, bots keep up the number of bees', () => {
  const game = createGame({ bees: 28, hornets: true });
  const players = Array.from({ length: 12 }, () => new Player(game).join({ kind: Kind.hornet }));
  const accepted = players.filter((player) => player.client.entity);
  const rejected = players.filter((player) => player.lastMessage('quota'));
  assert.equal(accepted.length, hornetCap(28));
  assert.equal(accepted.length, 4);
  assert.equal(rejected.length, 8);
  advance(game, 6);
  const bees = game.countAlive(Kind.bee);
  assert.ok(bees >= 28);
  assert.ok(game.hornetPlayers <= Math.floor(bees / 7));
  assert.equal(game.countAlive(Kind.hornet), 4, 'bot hornets made room for the players');
  accepted[0]!.leave();
  advance(game, 65);
  rejected[0]!.join({ kind: Kind.hornet });
  assert.ok(rejected[0]!.client.entity, 'a free place can be taken');
});

for (const [count, kills] of [
  [7, false],
  [8, true],
] as const)
  test(`heat ball: ${count} bees ${kills ? 'kill' : 'cannot kill'} a hornet`, () => {
    const game = createGame({ bees: count });
    const hornet = game.spawn(Kind.hornet);
    hornet.bot = new Brain(game, hornet, 'idle');
    Object.assign(hornet.body, { x: 60, y: game.world.height(60, -400) + 60, z: -400, mode: Mode.fly });
    const bees = game.entities.filter((entity) => entity.isBee).slice(0, count);
    for (const bee of bees) {
      bee.energy = 100;
      Object.assign(bee.body, { x: hornet.body.x + 1, y: hornet.body.y, z: hornet.body.z, mode: Mode.fly });
      game.combat.cling(bee, hornet);
    }
    let highest = 0;
    const seconds = advance(game, 110, [], () => {
      hornet.energy = 90;
      for (const bee of bees) bee.energy = Math.max(bee.energy, 60);
      highest = Math.max(highest, hornet.ballTemperature);
      return !hornet.alive;
    });
    assert.equal(!hornet.alive, kills, `highest chest temperature ${highest.toFixed(2)} °C, ${seconds.toFixed(0)} s`);
    if (kills) assert.equal(hornet.cause, 'ball');
    else assert.ok(highest < 44 && hornet.clingers.size === count);
  });

/** Lets a player dance for a site and reads direction and distance the way a watching bee does. */
function measureDance(game: Game, player: Player, side: number, x: number, z: number) {
  const bee = player.entity;
  const { body } = bee;
  game.stand(bee, game.world.cell(combCell(side, 40, 30)));
  bee.site = { x, z, sp: 0, q: 9 };
  bee.setAct(Act.none);
  player.input = { wx: 0, wy: 0, wz: 0, yaw: 0, pitch: 0, btn: 0 };
  advance(game, 0.2, [player]);
  player.input.btn = Button.dance;
  advance(game, 0.1, [player]);
  player.input.btn = 0;
  assert.equal(body.mode, Mode.dance);

  // the angle is read from the real movement in the straight run: clockwise from the top, seen from outside the comb
  const runSeconds = body.vz;
  const face = body.nx;
  advance(game, 0.15, [player]);
  const startY = body.y;
  const startZ = body.z;
  advance(game, runSeconds * 0.7, [player]);
  const toTheRight = -(body.z - startZ) * face;
  const danceAngle = Math.atan2(toTheRight, body.y - startY);
  const sun = sunDir(game.sky.calendar.day);
  const direction = danceAngle + bearing(sun[0], sun[2]);
  const expectedDirection = bearing(x - HIVE.x, z - HIVE.z);
  const turn = direction - expectedDirection;
  const distance = Math.hypot(x - HIVE.x, z - HIVE.z);
  assert.equal(body.mode, Mode.dance);

  player.input.btn = Button.up;
  advance(game, 0.1, [player]);
  player.input.btn = 0;
  assert.notEqual(body.mode, Mode.dance);
  return {
    directionError: Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * DEGREES,
    distanceError: Math.abs(DANCE.dist(runSeconds) - distance) / distance,
  };
}

test('direction and distance of the dance are right within 10° and 10%', () => {
  const game = createGame();
  const player = new Player(game).join();
  let worstDirection = 0;
  let worstDistance = 0;
  for (const [x, z] of [
    [-780, 280],
    [720, -160],
    [0, -230],
    [-1250, -450],
    [330, 560],
    [950, 700],
  ] as const)
    for (const side of [2, 3]) {
      const { directionError, distanceError } = measureDance(game, player, side, x, z);
      worstDirection = Math.max(worstDirection, directionError);
      worstDistance = Math.max(worstDistance, distanceError);
    }
  assert.ok(worstDirection <= 10, `largest error of the direction ${worstDirection.toFixed(1)}°`);
  assert.ok(worstDistance <= 0.1, `error of the distance ${(worstDistance * 100).toFixed(0)}%`);
});

test('a player who watches a dance learns the place it tells about', () => {
  const game = createGame();
  const dancer = new Player(game).join({ name: 'Dancer' });
  const watcher = new Player(game).join({ name: 'Watcher' });
  game.stand(dancer.entity, game.world.cell(MIDDLE_CELL));
  game.stand(watcher.entity, game.world.cell(MIDDLE_CELL + 4));
  dancer.entity.site = { x: 720, z: -160, sp: 2, q: 9 };
  advance(game, 0.2, [dancer, watcher]);
  dancer.input.btn = Button.dance;
  advance(game, 0.1, [dancer, watcher]);
  dancer.input.btn = 0;
  advance(game, 9, [dancer, watcher]);
  const message = watcher.lastMessage('dance');
  assert.ok(message, 'the watcher was told');
  assert.equal(message.x, 720);
  assert.equal(message.by, 'Dancer');
  assert.ok(dancer.entity.xp.forager > 3);
});

test('after a restart of the server, player and colony go on where they were', () => {
  const NAME = 'Zoë';
  const file = join(tmpdir(), `colonyte-${process.pid}.db`);
  const firstStore = new Store(file);
  const firstGame = createGame({ store: firstStore });
  const player = new Player(firstGame).join({ name: NAME });
  const bee = player.entity;
  advance(firstGame, 1, [player]);
  firstGame.stand(bee, firstGame.world.cell(12000));
  Object.assign(bee, { age: 17.25, nectar: 0.6, wear: 0.31, trait: 'wise' });
  bee.xp.builder = 77;
  firstGame.count(bee, 'flowers', 41);
  advance(firstGame, 20, [player]);
  firstGame.saveAll();
  const { honey, pop } = firstGame.colony;
  const age = bee.age;
  firstGame.stop();
  firstStore.close();

  const secondStore = new Store(file);
  const secondGame = createGame({ store: secondStore });
  const returned = new Player(secondGame).join({ token: player.token, name: '' });
  const sameBee = returned.entity;
  assert.equal(secondGame.colony.honey, honey);
  assert.ok(Math.abs(secondGame.colony.pop - pop) < 1e-6);
  assert.equal(returned.token, player.token);
  assert.equal(sameBee.name, NAME);
  assert.ok(Math.abs(sameBee.age - age) < 1e-9);
  assert.equal(sameBee.xp.builder, 77);
  assert.equal(sameBee.stat.flowers, 41);
  assert.equal(sameBee.trait, 'wise');
  assert.ok(sameBee.inside > 0.5, 'wakes up in the hive');
  secondStore.close();
  for (const suffix of ['', '-wal', '-shm']) rmSync(file + suffix, { force: true });
});

test('after an update of the server a flying player goes on in place, a late one wakes up in the hive', () => {
  const store = new Store(':memory:');
  const name = 'Traveller';
  const stopForUpdate = (game: Game, player: Player) => {
    game.stop();
    game.saveAll(true);
    player.leave();
  };
  const firstGame = createGame({ store });
  const player = new Player(firstGame).join({ name });
  Object.assign(player.entity.body, { x: 300, y: 80, z: 120, mode: Mode.fly, nx: 0, ny: 1, nz: 0 });
  Object.assign(player.entity, { nectar: 0.6, energy: 70, heat: 36 });
  advance(firstGame, 0.2, [player]);
  const lastPlace = { ...player.entity.body };
  const { token } = player;
  stopForUpdate(firstGame, player);

  const secondGame = createGame({ store });
  const returned = new Player(secondGame).join({ name, token });
  assert.ok(distanceBetween(returned.entity.body, lastPlace) < 0.01, 'the place was not kept');
  assert.equal(returned.entity.body.mode, Mode.fly);
  assert.ok(Math.abs(returned.entity.nectar - 0.6) < 0.01);
  stopForUpdate(secondGame, returned);

  const profile = store.get(token)!;
  profile.meta.at!.t -= 1e6;
  store.put(token, profile);
  const thirdGame = createGame({ store });
  const late = new Player(thirdGame).join({ name, token });
  const { x, z, mode } = late.entity.body;
  assert.ok(Math.hypot(x - lastPlace.x, z - lastPlace.z) > 100, 'a late player belongs in the hive');
  assert.equal(mode, Mode.walk);
  thirdGame.stop();
});

test('a player who drops out outside flies home within 60 s; the same token brings the bee back', () => {
  const game = createGame({ bees: 4 });
  const player = new Player(game).join();
  const bee = player.entity;
  game.emerge(bee);
  Object.assign(bee.body, { mode: Mode.fly, x: 120, y: 90, z: -420 });
  bee.energy = 90;
  bee.heat = 37;
  advance(game, 1, [player]);
  const { id } = bee;
  player.leave();
  advance(game, 3);
  assert.ok(game.byId.has(id), 'still in the world');
  const quickReturn = new Player(game).join({ token: player.token });
  assert.equal(quickReturn.entity.id, id, 'the same body after a short break');

  quickReturn.leave();
  const seconds = advance(game, 61, [], () => bee.gone);
  assert.ok(bee.gone && seconds < 60.5, `${seconds.toFixed(0)} s`);
  const { age } = bee;
  const lateReturn = new Player(game).join({ token: player.token });
  assert.notEqual(lateReturn.entity.id, id);
  assert.ok(Math.abs(lateReturn.entity.age - age) < 1e-6, 'does not age while offline');
  assert.ok(lateReturn.entity.inside > 0.5);
});

test('a hurt bee can be saved; otherwise it dies after 60 s and is born again with a card and an inheritance', () => {
  const game = createGame();
  const victim = new Player(game).join({ name: 'Victim' });
  const rescuer = new Player(game).join({ name: 'Rescuer' });
  const firstBee = victim.entity;
  game.stand(firstBee, game.world.cell(MIDDLE_CELL));
  game.stand(rescuer.entity, game.world.cell(MIDDLE_CELL + 2));
  game.combat.hurt(firstBee, 500, null, 'hornet');
  assert.equal(firstBee.body.mode, Mode.down);
  rescuer.input.btn = Button.use;
  advance(game, 6, [victim, rescuer], () => firstBee.hp > 0);
  assert.ok(victim.lastMessage('down'), 'the player was told');
  assert.ok(firstBee.hp > 0, 'saved');
  assert.equal(rescuer.entity.stat.rescue, 1);

  firstBee.xp.forager = 80;
  firstBee.xp.nurse = 40;
  rescuer.input.btn = 0;
  Object.assign(rescuer.entity.body, { mode: Mode.fly, x: 300, z: -300, y: 100 });
  game.combat.hurt(firstBee, 500, null, 'frog');
  const seconds = advance(game, 62, [victim], () => !firstBee.alive);
  assert.ok(!firstBee.alive && Math.abs(seconds - 60) < 1, `${seconds.toFixed(1)} s`);
  advance(game, 0.2, [victim]);
  const { card } = victim.lastMessage('death');
  assert.equal(card.cause, 'frog');
  assert.equal(card.rescues, 0);

  game.message(victim.client, { t: 'reborn', trait: 'crop' });
  const secondBee = victim.entity;
  assert.notEqual(secondBee, firstBee);
  assert.equal(secondBee.trait, 'crop');
  assert.equal(secondBee.xp.forager >= 20 && secondBee.xp.forager < 24, true);
  assert.equal(secondBee.body.mode, Mode.cell);
  assert.ok(secondBee.age < 0.01);
});

test('a player who closes the page at the life card begins a new life at the next visit', () => {
  const game = createGame();
  const player = new Player(game).join({ name: 'Zeynep' });
  const { token } = player;
  advance(game, 1, [player]);
  player.entity.cause = 'age';
  game.fall(player.entity, null);
  advance(game, 1, [player]);
  assert.ok(player.lastMessage('death'), 'the player sees the life card');
  player.leave();
  const back = new Player(game).join({ token, name: 'Zeynep' });
  assert.ok(back.lastMessage('welcome'), 'the same token opens the game again');
  assert.equal(back.lastMessage('welcome').lives, 1);
  assert.equal(back.entity.alive, true);
});

test('leaving the cell, the first meal and the first cleaning take less than three minutes', () => {
  const WALKING_PACE = 0.2;
  const game = createGame({ bees: 28, seed: 9 });
  const player = new Player(game).join();
  const { input, entity: bee } = player;
  input.btn = Button.use;
  const secondsToLeave = advance(game, 9, [player], () => bee.body.mode === Mode.walk);
  assert.ok(secondsToLeave < 8, `left the cell after ${secondsToLeave.toFixed(1)} s`);
  assert.equal(bee.duty!.k, 'ask');

  input.btn = 0;
  let ticksAsking = 0;
  const walkToNurseAndAsk = () => {
    const nurse = game.entities.find((other) => other.bot?.newborn === bee);
    if (!nurse || bee.duty!.k !== 'ask') return;
    if (bee.hint === Hint.ask) {
      ticksAsking++;
      Object.assign(input, { btn: Button.use, wy: 0, wz: 0 });
      return;
    }
    const y = nurse.body.y - bee.body.y;
    const z = nurse.body.z - bee.body.z;
    const distance = Math.hypot(y, z) || 1;
    Object.assign(input, { btn: 0, wy: (y / distance) * WALKING_PACE, wz: (z / distance) * WALKING_PACE });
  };
  const secondsToEat = advance(game, 40, [player], () => {
    walkToNurseAndAsk();
    return bee.duty!.k !== 'ask';
  });
  assert.equal(bee.duty!.k, 'clean', `got food from the nurse? (asked for ${ticksAsking} ticks)`);

  player.playAs('cleaner');
  const secondsToClean = advance(game, 60, [player], () => bee.duty!.k === 'feed');
  assert.equal(bee.duty!.k, 'feed');
  const seconds = secondsToEat + secondsToClean;
  assert.ok(seconds < 100, `${seconds.toFixed(0)} s`);
});

test('a bee caught in a spider web breaks free by struggling', () => {
  const game = createGame();
  const player = new Player(game).join();
  const web = game.world.webs[0]!;
  const bee = player.entity;
  game.emerge(bee);
  bee.heat = 38;
  Object.assign(bee.body, {
    mode: Mode.fly,
    x: web.x + web.nx * 0.4,
    y: web.y,
    z: web.z + web.nz * 0.4,
    air: 1,
  });
  advance(game, 0.2, [player]);
  assert.equal(bee.body.mode, Mode.held);
  assert.ok(player.lastMessage('web'));
  let tick = 0;
  const seconds = advance(game, 14, [player], () => {
    const isKeyDown = tick % 6 < 3;
    player.input.btn = isKeyDown ? Button.up : 0;
    tick++;
    return bee.body.mode === Mode.fly;
  });
  assert.equal(bee.body.mode, Mode.fly);
  assert.ok(seconds > 1.5 && seconds < 9, `${seconds.toFixed(1)} s`);
});

test('a recovery code opens the same life on another device and ends the old token', () => {
  const game = createGame();
  const player = new Player(game).join({ name: 'Wanderer' });
  game.emerge(player.entity);
  player.entity.age = 9;
  advance(game, 6, [player]);
  game.message(player.client, { t: 'code' });
  const { code } = player.lastMessage('code');
  assert.match(code, /^[0-9A-Z]{5}-[0-9A-Z]{5}$/);
  player.leave();
  advance(game, 61);

  const otherDevice = new Player(game);
  game.message(otherDevice.client, { t: 'recover', code: code.toLowerCase() });
  const { token } = otherDevice.lastMessage('recovered');
  assert.ok(token && token !== player.token);
  otherDevice.join({ token, name: '' });
  assert.equal(otherDevice.entity.name, 'Wanderer');
  assert.ok(otherDevice.entity.age >= 9);
  assert.equal(game.store.get(player.token), null);
  assert.equal(game.store.recover(code), null, 'a code works once');
});

test('name filter', () => {
  const FALLBACK = 'Bee';
  assert.equal(cleanName('  Ali\u0000  Veli ', FALLBACK), 'Ali Veli');
  assert.equal(cleanName('<b>x</b>', FALLBACK), 'bx/b');
  assert.equal(cleanName('S1kT1r', FALLBACK), FALLBACK, 'a swear word in disguise');
  assert.equal(cleanName('', FALLBACK), FALLBACK);
  assert.equal(cleanName('Klasik', FALLBACK), 'Klasik', 'a harmless word');
  assert.ok([...cleanName('🐝'.repeat(30), FALLBACK)].length <= 16);
});
