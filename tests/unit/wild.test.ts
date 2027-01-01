// The wild: how every animal behaves, its warning time, dodging and striking back, shares of a kill, tasks, choices,
// abilities and world events.

import assert from 'node:assert/strict';
import test from 'node:test';
import { force, possible, take } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import type { Beast } from '../../server/wild.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Button, DASH, Kind, MAX_PERKS, ROBBER } from '../../shared/constants.ts';
import { ABILITY_AT, PLACE_AT } from '../../shared/lineage.ts';
import { ringAt } from '../../shared/rings.ts';
import { AREAS, blooms, dewSpots, GROUNDS, WILD } from '../../shared/wild.ts';
import { World, ZONE_KEYS } from '../../shared/world.ts';
import { advance, createGame, type GameSetup, makeExperienced, Player, placeInAir, workOn } from './helpers.ts';

const FOREST_ZONE = 7;
const HIVE_ZONE = 8;

/** A grown bee (or hornet) that can fly and has finished its lessons. */
function startAdult(setup: GameSetup = {}, kind: number = Kind.bee) {
  const game = createGame({ bees: 4, ...setup });
  const player = new Player(game).join({ kind });
  advance(game, 0.2, [player]);
  const entity = player.entity;
  if (kind === Kind.bee) game.emerge(entity);
  makeExperienced(entity);
  Object.assign(entity, { age: 22, energy: 90, hp: 100, heat: 37 });
  return { game, player, entity };
}
const placeBeside = (entity: Entity, beast: Beast, dx: number, dy: number, dz: number) =>
  placeInAir(entity, beast.animal.body.x + dx, beast.animal.body.y + dy, beast.animal.body.z + dz);

test('hunting grounds: the animals of every zone settle, names and centres agree', () => {
  const world = new World();
  assert.equal(GROUNDS.length, ZONE_KEYS.length);
  assert.equal(AREAS.length, ZONE_KEYS.length);
  for (let zone = 0; zone < 8; zone++) assert.equal(world.zone(AREAS[zone]!.x, AREAS[zone]!.z), zone, ZONE_KEYS[zone]);
  assert.equal(dewSpots(world).length, 5);
  for (const spot of dewSpots(world)) assert.equal(world.zone(spot.x, spot.z), FOREST_ZONE);

  const { game } = startAdult({ wild: true, season: 1.2 });
  advance(game, 30);
  GROUNDS.forEach((ground, zone) => {
    for (const [kind, expected] of ground.foes) {
      const alive = game.wild.countAlive(kind, zone);
      assert.ok(alive === expected, `${ZONE_KEYS[zone]}: ${WILD[kind]!.key} ${alive}/${expected}`);
    }
  });
  for (const beast of game.wild.list) {
    const { x, y, z } = beast.animal.body;
    assert.ok(y > game.world.height(x, z) - 0.5 && Number.isFinite(y), WILD[beast.animal.kind]!.key);
  }
});

/** Waits for the attack of an animal, with or without dodging it. Returns the seconds of the warning and of the outcome. */
function faceAttack(kind: number, zone: number, offset: readonly [number, number, number], dodges: boolean) {
  const { game, player, entity } = startAdult();
  const beast = game.wild.spawn(kind, zone)!;
  assert.ok(beast, 'the animal could not settle');
  beast.attackCooldown = 0;
  game.sky.windX = 0;
  game.sky.windZ = 0;
  placeBeside(entity, beast, ...offset);
  const startBody = { ...entity.body };
  /** A dragonfly hunts in the air by itself, all others need a victim that stays in reach. */
  const stayInReach = () => {
    if (kind !== Kind.dragonfly) Object.assign(entity.body, startBody);
  };
  const outcome = dodges ? 'dodge' : 'hurt';
  let warnedAt = -1;
  let decidedAt = -1;
  let hasDashed = false;
  advance(game, 14, [player], (elapsed) => {
    if (warnedAt < 0) {
      stayInReach();
      const aim = player.lastMessage('aim');
      if (aim) {
        warnedAt = elapsed;
        assert.equal(aim.k, kind);
        assert.equal(entity.hp >= 99, true, 'struck without a warning');
      }
    } else if (!dodges) stayInReach();

    const isAboutToStrike = warnedAt >= 0 && elapsed > warnedAt + WILD[kind]!.aim - 0.12;
    if (dodges && isAboutToStrike && !hasDashed) {
      hasDashed = true;
      Object.assign(player.input, { btn: Button.dash, wx: 1, wy: 0.4, wz: 0 });
    } else if (hasDashed) player.input.btn = 0;

    if (!player.lastMessage(outcome)) return false;
    decidedAt = elapsed;
    return true;
  });
  return { game, player, entity, warnedAt, decidedAt };
}

for (const [kind, zone, ...offset] of [
  [Kind.crab, 0, 0.4, 0.8, 0.4],
  [Kind.mantis, 1, 3, 4, 3],
  [Kind.lizard, 2, 6, 3, 6],
  [Kind.dragonfly, 6, 30, 0, 0],
] as const) {
  const { key, aim, dmg } = WILD[kind]!;
  test(`${key}: warns before it strikes; a dash escapes and earns a strike back`, () => {
    for (const dodges of [false, true]) {
      const { game, player, entity, warnedAt, decidedAt } = faceAttack(kind, zone, offset, dodges);
      assert.ok(warnedAt >= 0, 'never attacked');
      assert.ok(decidedAt >= 0, dodges ? 'could not escape' : 'could not hit');
      assert.ok(decidedAt - warnedAt > aim * 0.8, `short warning: ${(decidedAt - warnedAt).toFixed(2)}`);
      if (dodges) {
        assert.equal(player.lastMessage('hurt'), undefined);
        assert.ok(entity.riposte > game.time);
        assert.ok((entity.stat.dash ?? 0) >= 1);
      } else assert.ok(entity.hp < 100 - dmg * 0.7 && entity.hp > 0, `health ${entity.hp}`);
    }
  });
}

test('dash: speeds up, costs energy, does not repeat before it has recharged, needs energy', () => {
  const { game, player, entity } = startAdult();
  placeInAir(entity, 0, 120, 0);
  advance(game, 0.2, [player]);
  const startX = entity.body.x;
  const startEnergy = entity.energy;
  Object.assign(player.input, { wx: 1, btn: Button.dash });
  advance(game, DASH.time, [player]);
  const flown = entity.body.x - startX;
  assert.ok(flown > 26, `${flown.toFixed(1)} cm`);
  assert.ok(startEnergy - entity.energy > 2);

  const dashes = entity.stat.dash;
  advance(game, 1.2, [player]);
  assert.equal(entity.stat.dash, dashes);
  advance(game, 1.2, [player]);
  assert.equal(entity.stat.dash, dashes! + 1);

  entity.energy = 2;
  advance(game, 3, [player]);
  const dashesWhenTired = entity.stat.dash;
  advance(game, 3, [player]);
  assert.equal(entity.stat.dash, dashesWhenTired, 'no dash without energy');
});

test('hunting: a strike back is strong, the killer and everyone who hit it get their share', () => {
  const { game, player: killer, entity: killerBee } = startAdult();
  const helper = new Player(game).join();
  const helperBee = helper.entity;
  advance(game, 0.1, [killer, helper]);
  game.emerge(helperBee);
  Object.assign(helperBee, { age: 22, hp: 100, heat: 37 });
  const crab = game.wild.spawn(Kind.crab, 0)!;
  crab.attackCooldown = 99;
  crab.stateTimeLeft = 99;
  for (const bee of [killerBee, helperBee]) {
    placeBeside(bee, crab, 0.3, 0.9, 0.3);
    bee.input.yaw = Math.atan2(0.3, 0.3);
  }
  advance(game, 0.4, [killer]);
  placeBeside(killerBee, crab, 0.3, 0.9, 0.3);
  game.combat.hurt(crab.animal, 5, helperBee, 'sting');

  killerBee.riposte = game.time + 9;
  const helperSkill = helperBee.xp.guard;
  const crabHealth = crab.animal.hp;
  Object.assign(killer.input, { btn: Button.attack, yaw: Math.PI / 4, pitch: -0.6 });
  advance(game, 0.25, [killer]);
  const damage = crabHealth - crab.animal.hp;
  assert.ok(damage > 28, `${damage.toFixed(0)} damage`);
  assert.equal(killer.lastMessage('hit').crit, 1);

  game.combat.hurt(crab.animal, 99, killerBee, 'sting');
  advance(game, 0.2, [killer, helper]);
  assert.equal(killer.lastMessage('slain').own, 1);
  assert.equal(helper.lastMessage('slain').own, 0);
  assert.ok(helperBee.xp.guard > helperSkill);
  assert.equal(killerBee.stat.crab, 1);
});

test('pine honeydew guarded by an ant: the crop fills quickly, the ant bites', () => {
  const { game, player, entity } = startAdult();
  const spot = dewSpots(game.world)[0]!;
  const ant = game.wild.spawn(Kind.ant, FOREST_ZONE)!;
  assert.ok(ant);
  force(game, entity, 'dew');
  entity.nectar = 0;
  Object.assign(entity.body, {
    mode: Mode.walk,
    x: spot.x + spot.nx * 0.38,
    y: spot.y,
    z: spot.z + spot.nz * 0.38,
    nx: spot.nx,
    ny: 0,
    nz: spot.nz,
    hx: 0,
    hy: 1,
    hz: 0,
  });
  advance(game, 0.3, [player]);
  assert.equal(entity.hint, Hint.dew);
  player.input.btn = Button.use;
  const seconds = advance(game, 8, [player], () => entity.duty!.k !== 'dew');
  assert.ok(seconds < 6, `${seconds}`);
  assert.ok(entity.nectar > 0.45);

  Object.assign(ant.animal.body, { x: entity.body.x, y: entity.body.y - 2.5, z: entity.body.z });
  ant.attackCooldown = 0;
  advance(game, 5, [player], () => !!player.lastMessage('hurt'));
  assert.equal(player.lastMessage('hurt').c, 'ant');
});

test('a wax moth soils the comb and dies from a sting', () => {
  const { game, player, entity } = startAdult({ day: 0 });
  const moth = game.wild.spawn(Kind.moth, HIVE_ZONE)!;
  assert.ok(moth);
  game.stand(entity, game.world.cell(100));
  const dirtyBefore = game.colony.count[Cell.dirty]!;
  advance(game, 45, [player]);
  assert.ok(game.colony.count[Cell.dirty]! !== dirtyBefore || moth.animal.gone);
  assert.ok(moth.animal.alive);
  game.combat.hurt(moth.animal, 30, entity, 'sting');
  assert.equal(entity.stat.moth, 1);
});

test('the tasks waste, ring race, field round and expedition can be done from start to end', async (t) => {
  const { game, player, entity } = startAdult();
  const { world } = game;
  const flyThroughRing = (index: number, seconds: number) => {
    const [x, y, z] = ringAt(world, 'race', index, entity.duty!.course);
    placeInAir(entity, x, y, z);
    advance(game, seconds, [player]);
  };
  const flyToArea = (zone: number) => {
    const { x, z } = AREAS[zone]!;
    placeInAir(entity, x, world.height(x, z) + 30, z);
    advance(game, 0.2, [player]);
  };

  await t.test('waste', () => {
    force(game, entity, 'trash');
    for (let load = 0; load < 2; load++) {
      const cell = game.colony.pick(Cell.dirty, 20, () => game.rng.next());
      entity.hint = Hint.take;
      entity.hintTarget = cell;
      game.stand(entity, world.cell(cell));
      workOn(game, entity, Hint.take, cell, () => entity.cargo > 0);
      assert.equal(entity.cargo, 1);
      placeInAir(entity, ...world.gate(80));
      advance(game, 0.2, [player]);
      assert.equal(entity.cargo, 0);
    }
    assert.equal(player.lastMessage('done').k, 'trash');
  });

  await t.test('ring race', () => {
    force(game, entity, 'race');
    for (let index = 0; index < 6; index++) flyThroughRing(index, 0.1);
    advance(game, 0.1, [player]);
    assert.equal(player.lastMessage('done').k, 'race');
  });

  await t.test('ring race starts over when the time is up', () => {
    force(game, entity, 'race');
    flyThroughRing(0, 1);
    assert.equal(entity.duty!.n, 1);
    assert.ok(entity.duty!.ttl! > 20);
    placeInAir(entity, 0, 200, 900);
    advance(game, 32, [player], () => !!player.lastMessage('late'));
    assert.equal(entity.duty!.n, 0);
  });

  await t.test('field round', () => {
    force(game, entity, 'field');
    for (const flower of blooms(world, entity.duty!.zone!).slice(0, 6)) {
      entity.lastFlower = -1;
      entity.hint = Hint.pollen;
      entity.pollen = 0;
      entity.hintTarget = flower.id;
      entity.body.mode = Mode.walk;
      game.flora.pollen[flower.id] = 1;
      for (const button of [0, Button.use]) {
        entity.input.btn = button;
        game.acts.run(entity, 0.1);
      }
    }
    advance(game, 0.1, [player]);
    assert.equal(player.lastMessage('done').k, 'field');
  });

  await t.test('expedition with nectar', () => {
    force(game, entity, 'trip');
    flyToArea(entity.duty!.zone!);
    assert.equal(entity.duty!.n, 1);
    game.count(entity, 'sip', 4.1);
    assert.equal(entity.duty!.n, 2);
    game.stand(entity, world.cell(100));
    advance(game, 0.2, [player]);
    assert.equal(player.lastMessage('done').k, 'trip');
  });

  await t.test('expedition with pollen', () => {
    force(game, entity, 'trip');
    const zone = entity.duty!.zone!;
    entity.pollen = 0;
    flyToArea(zone);
    assert.equal(entity.duty!.n, 1);
    entity.pollen = 1;
    flyToArea(zone);
    assert.equal(entity.duty!.n, 2, 'a full basket is enough, so a field that gives only pollen is no dead end');
  });
});

test('choices: three different tasks, more danger pays more, the chosen one becomes the task, a streak counts', () => {
  const { game, player, entity } = startAdult({ wild: true, seed: 5 });
  advance(game, 5, [player]);
  let offersOfThree = 0;
  let riskyTasks = 0;
  const kinds = new Set<string>();
  for (let round = 0; round < 40; round++) {
    force(game, entity, 'patrol');
    game.count(entity, 'patrol', 5);
    advance(game, 0.1, [player]);
    const offer = player.lastMessage('offer');
    assert.ok(offer);
    const tasks = offer.l as { k: string; risk: number; e: number }[];
    if (tasks.length === 3) offersOfThree++;
    assert.equal(new Set(tasks.map((task) => task.k)).size, tasks.length);
    assert.equal(tasks[offer.cur]!.k, entity.duty!.k);
    for (const task of tasks) {
      kinds.add(task.k);
      assert.ok(possible(game, entity, task.k), task.k);
      if (task.risk > 1) riskyTasks++;
    }
    for (let i = 1; i < tasks.length; i++)
      assert.ok(tasks[i]!.risk >= tasks[i - 1]!.risk && tasks[i]!.e >= tasks[i - 1]!.e);
    const choice = (offer.cur + 1) % tasks.length;
    assert.ok(take(game, entity, choice));
    assert.equal(entity.duty!.k, tasks[choice]!.k);
    entity.energy = 40;
  }
  assert.ok(offersOfThree > 32, `offers of three: ${offersOfThree}`);
  assert.ok(riskyTasks > 40);
  assert.ok(kinds.size >= 14, [...kinds].join());

  assert.equal(entity.streak, 5);
  force(game, entity, 'mantis');
  game.count(entity, 'mantis', 1);
  advance(game, 0.1, [player]);
  assert.equal(player.lastMessage('done').xp, Math.round(18 * 1.4));
  assert.equal(player.lastMessage('done').risk, 3);
  game.fall(entity, null);
  assert.equal(entity.streak, 0);
  assert.equal(take(game, entity, 0), false, 'no choice while down');
});

test('abilities: experience offers three, the chosen one works, it can be passed on', () => {
  const { game, player, entity } = startAdult();
  const offers = () => player.messages('perk').length;
  const before = offers();
  game.gain(entity, 'forager', ABILITY_AT[0] - 1);
  advance(game, 1.1, [player]);
  assert.equal(offers(), before, 'not yet enough');
  game.gain(entity, 'nurse', 1);
  advance(game, 1.1, [player]);
  assert.equal(offers(), before + 1, 'the experience of all jobs counts together');
  assert.equal(player.lastMessage('perk').l.length, 3);
  game.message(player.client, { t: 'pick', k: 'nonsense' });
  assert.equal(entity.perks.length, 0);
  entity.choice = ['armor', 'quick', 'swift'];
  game.message(player.client, { t: 'pick', k: 'armor' });
  assert.deepEqual(entity.perks, ['armor']);
  assert.equal(entity.picks, 0);

  const health = entity.hp;
  game.combat.hurt(entity, 20, null, 'hornet');
  assert.ok(Math.abs(health - entity.hp - 17) < 0.01);

  game.gain(entity, 'guard', 3000);
  advance(game, 1.1, [player]);
  for (let i = 0; i < 12; i++)
    if (entity.choice.length) game.message(player.client, { t: 'pick', k: entity.choice[0] });
  // 30,000 points open both further places of the lineage
  assert.equal(entity.perks.length, MAX_PERKS + PLACE_AT.filter((level) => level <= entity.kin).length);
  assert.equal(new Set(entity.perks).size, entity.perks.length);

  game.die(entity, null);
  game.message(player.client, { t: 'reborn', trait: 'armor' });
  assert.equal(player.entity.trait, 'armor');
  assert.deepEqual(player.entity.perks, []);
});

test('world events: start, advance, reward who helped, end when the time is up', () => {
  const { game, player, entity } = startAdult();
  /** Animals that have to be beaten in an event. Nectar flow has none. */
  const EVENT_ANIMALS = {
    flow: null,
    ants: Kind.ant,
    moths: Kind.moth,
    swarm: Kind.dragonfly,
    robbers: ROBBER,
  } as const;
  for (const event of ['flow', 'ants', 'moths', 'swarm', 'robbers'] as const) {
    player.received.length = 0;
    game.events.start(event);
    advance(game, 0.2, [player]);
    const announced = player.lastMessage('event');
    assert.equal(announced.k, event);
    assert.ok(announced.goal > 0);

    const { zone, goal } = game.events.current!;
    const animal = EVENT_ANIMALS[event];
    if (animal === null) game.events.contribute(entity, 'sip', zone, goal);
    else game.events.contribute(entity, 'kill', animal, goal);
    advance(game, 0.2, [player]);
    const end = player.lastMessage('evend');
    assert.equal(end.ok, 1, event);
    assert.equal(end.mine, 1);
    assert.equal(game.events.current, null);
    assert.equal(game.wild.list.filter((beast) => beast.guest && beast.animal.kind !== Kind.moth).length, 0, event);
  }

  game.events.start('ants');
  advance(game, 100, [player]);
  assert.ok(game.wild.countAlive(Kind.ant) > 0);
  assert.ok((game.events.current?.lost ?? 0) > 0, 'the ants never reached the entrance');
  advance(game, 70, [player], () => player.lastMessage('evend')?.ok === 0);
  assert.equal(player.lastMessage('evend').k, 'ants');
});

test('hornet: a caterpillar becomes food for the nest, honey can be stolen from the comb', () => {
  const { game, player, entity } = startAdult({ bees: 8 }, Kind.hornet);
  const caterpillar = game.wild.spawn(Kind.grub, 0)!;
  force(game, entity, 'grub');
  game.combat.hurt(caterpillar.animal, 60, entity, 'hornet');
  advance(game, 0.1, [player]);
  assert.equal(entity.prey, 1);
  assert.equal(player.lastMessage('done').k, 'grub');

  entity.prey = 0;
  const fullestHoneyCell = () => game.colony.pick(Cell.honey, 30, (cell) => game.colony.level(cell));
  const timesLooted = () => entity.stat.loot ?? 0;
  game.stand(entity, game.world.cell(fullestHoneyCell()));
  entity.body.hy = 1;
  force(game, entity, 'loot');
  for (let raid = 0; raid < 3; raid++) {
    const before = timesLooted();
    workOn(game, entity, Hint.loot, fullestHoneyCell(), () => timesLooted() > before);
  }
  advance(game, 0.1, [player]);
  assert.equal(player.lastMessage('done').k, 'loot');
});
