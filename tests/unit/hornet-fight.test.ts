// A hornet player against the bees that ball it and against the web spider.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Brain } from '../../server/bots.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Mode } from '../../shared/actions.ts';
import { BALL, Button, Kind } from '../../shared/constants.ts';
import { advance, createGame, Player } from './helpers.ts';

const COLONY = 28;

/** A hornet player in the open air, and bots that only do what the test tells them. */
function createHornet() {
  const game = createGame({ bees: COLONY });
  const player = new Player(game).join({ kind: Kind.hornet });
  for (const entity of game.entities) if (entity.isBee) entity.bot = new Brain(game, entity, 'idle');
  const hornet = player.entity;
  Object.assign(hornet.body, { x: 60, y: game.world.height(60, -400) + 60, z: -400, mode: Mode.fly, air: 1 });
  return { game, player, hornet };
}

function ballUp(game: Game, hornet: Entity, count: number) {
  const bees = game.entities.filter((entity) => entity.isBee).slice(0, count);
  for (const bee of bees) {
    bee.energy = 100;
    Object.assign(bee.body, { x: hornet.body.x + 1, y: hornet.body.y, z: hornet.body.z, mode: Mode.fly });
    game.combat.cling(bee, hornet);
  }
}

test('heat ball: the hornet feels it from the start and never loses its health all at once', () => {
  const { game, player, hornet } = createHornet();
  ballUp(game, hornet, BALL.max);
  let lowestStep = 0;
  let healthBefore = hornet.hp;
  let healthWhenDeadly = 0;
  const seconds = advance(game, 60, [player], () => {
    hornet.energy = 90;
    lowestStep = Math.max(lowestStep, healthBefore - hornet.hp);
    healthBefore = hornet.hp;
    if (!healthWhenDeadly && hornet.ballTemperature > BALL.lethal) healthWhenDeadly = hornet.hp;
    return !hornet.alive;
  });
  const blows = player.messages('hurt');
  assert.ok(!hornet.alive);
  assert.equal(hornet.cause, 'ball');
  assert.ok(seconds > 13, `even the largest ball leaves time to get out: ${seconds.toFixed(1)} s`);
  assert.ok(lowestStep < 12, `largest loss at once: ${lowestStep.toFixed(1)}`);
  assert.ok(healthWhenDeadly < 100, 'the stings are felt before the heat is deadly');
  assert.ok(blows.length >= 12, `the player is told about every blow: ${blows.length}`);
});

test('heat ball: the dash key shakes the bees off, and they need a moment to come back', () => {
  const { game, player, hornet } = createHornet();
  ballUp(game, hornet, BALL.maxBots);
  const [first] = hornet.clingers;
  let tick = 0;
  const seconds = advance(game, 30, [player], () => {
    hornet.energy = 90;
    player.input.btn = tick++ % 6 < 3 ? Button.dash : 0;
    return !hornet.clingers.size;
  });
  assert.ok(hornet.alive && hornet.hp > 60, `health ${hornet.hp.toFixed(0)}`);
  assert.ok(seconds > 4 && seconds < 20, `${seconds.toFixed(1)} s`);
  assert.ok(player.messages('shaken').length >= 3);

  Object.assign(first!.body, { ...hornet.body });
  first!.clingPauseEnds = game.time + 2;
  first!.input.btn = Button.guard;
  first!.bot = null;
  game.combat.step(first!, 1 / 30);
  assert.equal(hornet.clingers.size, 0, 'a bee that was thrown off cannot hold on at once');
  first!.clingPauseEnds = 0;
  game.combat.step(first!, 1 / 30);
  assert.equal(hornet.clingers.size, 1);
});

/** Puts the player beside the middle of the first web without touching it, and keeps it there. */
function hoverAtSpider(game: Game, entity: Entity) {
  const web = game.world.webs[0]!;
  Object.assign(entity.body, { x: web.x + web.nx * 2.4, y: web.y, z: web.z + web.nz * 2.4, vx: 0, vy: 0, vz: 0 });
  entity.body.mode = Mode.fly;
  entity.energy = 90;
  return Math.atan2(web.nx, web.nz);
}

for (const kind of [Kind.hornet, Kind.bee])
  test(`web spider and ${kind === Kind.hornet ? 'hornet' : 'bee'} can attack each other`, () => {
    const game = createGame({ bees: COLONY });
    const player = new Player(game).join({ kind });
    const { entity } = player;
    if (kind === Kind.bee) game.emerge(entity);
    entity.heat = 38;
    const spider = game.hazards.spiders[0]!.animal;
    advance(game, 6, [player], () => {
      player.input.yaw = hoverAtSpider(game, entity);
      return player.messages('hurt').length > 0;
    });
    assert.ok(player.lastMessage('aim'), 'the strike is announced');
    assert.equal(player.lastMessage('hurt').c, 'spider');

    let tick = 0;
    advance(game, 12, [player], () => {
      player.input.yaw = hoverAtSpider(game, entity);
      player.input.btn = tick++ % 6 < 3 ? Button.attack : 0;
      return !spider.alive;
    });
    assert.ok(!spider.alive, `the spider has ${spider.hp} left`);
    assert.ok(entity.hp > 20, `the winner has ${entity.hp.toFixed(0)} left`);
    assert.equal(player.lastMessage('hit').k, Kind.spider);

    player.input.btn = 0;
    entity.body.y += 40;
    advance(game, 130, []);
    const next = game.hazards.spiders[0]!.animal;
    assert.ok(next.alive && next !== spider && game.entities.includes(next), 'another spider takes over the web');
  });

test('a dash at the right moment avoids the strike of the spider', () => {
  const { game, player, hornet } = createHornet();
  advance(game, 6, [player], () => {
    player.input.yaw = hoverAtSpider(game, hornet);
    const isAimedAt = game.hazards.spiders[0]!.target === hornet && game.hazards.spiders[0]!.aimLeft < 0.15;
    player.input.btn = isAimedAt ? Button.dash : 0;
    player.input.wy = isAimedAt ? 1 : 0;
    return player.messages('dodge').length > 0;
  });
  assert.ok(player.lastMessage('dodge'));
  assert.equal(player.messages('hurt').length, 0);
});

test('a hornet player gets caught in a web and tears itself free sooner than a bee', () => {
  const { game, player, hornet } = createHornet();
  const web = game.world.webs[0]!;
  Object.assign(hornet.body, { x: web.x + web.nx * 0.4, y: web.y, z: web.z + web.nz * 0.4 });
  advance(game, 0.2, [player]);
  assert.equal(hornet.body.mode, Mode.held);
  let tick = 0;
  const seconds = advance(game, 14, [player], () => {
    player.input.btn = tick++ % 6 < 3 ? Button.up : 0;
    return hornet.body.mode === Mode.fly;
  });
  assert.ok(seconds > 0.8 && seconds < 5, `${seconds.toFixed(1)} s`);
});
