// Points are paid for work and not for repeating it, every contribution counts, and no duty is given that cannot be done.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { struggle } from '../../server/combat/grip.ts';
import { possible } from '../../server/duty/conditions.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Button, DT, Kind } from '../../shared/constants.ts';
import { FLOWERS, GARDEN, HIVE, NEST, Surface } from '../../shared/world.ts';
import { advance, combCell, createGame, MIDDLE_CELL, Player, placeInAir, workOn } from './helpers.ts';

/** Seconds between two rewards for saving the same bee. */
const RESCUE_PAUSE = 300;
/** Experience for a rescue. */
const RESCUE_XP = 14;
const LESSONS_DONE = 3;

/** A grown player who has finished the lessons. */
function addAdult(game: Game, name = 'Ada', kind: number = Kind.bee) {
  const player = new Player(game).join({ name, kind });
  advance(game, 0.2, [player]);
  const { entity } = player;
  if (entity.isBee) game.emerge(entity);
  entity.owner!.profile.meta.taught = LESSONS_DONE;
  Object.assign(entity, { age: 22, energy: 90, hp: 100, heat: 37, trait: '', perks: [] });
  return player;
}

/** Keeps a player well while the game runs. */
const care = (entity: Entity) => Object.assign(entity, { energy: 90, heat: 37 });

// ---- the dance ----

/** Presses the dance key once and lets the time pass. */
function dance(game: Game, players: Player[], seconds: number) {
  const [dancer] = players as [Player];
  dancer.input.btn = Button.dance;
  advance(game, 0.1, players);
  assert.equal(dancer.entity.body.mode, Mode.dance);
  dancer.input.btn = 0;
  advance(game, seconds, players, () => void players.map(({ entity }) => care(entity)));
}

function stopDancing(game: Game, players: Player[]) {
  players[0]!.input.wy = 1;
  advance(game, 0.3, players);
  players[0]!.input.wy = 0;
  assert.equal(players[0]!.entity.body.mode, Mode.walk);
}

test('a dance pays for three circuits about one place, and once for everybody who watches', () => {
  const game = createGame({ bees: 0 });
  const players = [addAdult(game, 'Dancer'), addAdult(game, 'Watcher')];
  const [dancer, watcher] = players.map(({ entity }) => entity) as [Entity, Entity];
  const standTogether = () => {
    game.stand(dancer, game.world.cell(MIDDLE_CELL));
    game.stand(watcher, game.world.cell(combCell(2, 40, 34)));
  };
  standTogether();
  // no event with a reward of its own
  game.events.next = 1e9;
  dancer.site = { x: 720, z: -160, sp: 2, q: 9 };
  dance(game, players, 240);
  assert.ok(dancer.xp.forager >= 4 && dancer.xp.forager <= 5, `dancer: ${dancer.xp.forager.toFixed(1)}`);
  assert.ok(watcher.xp.forager > 0 && watcher.xp.forager <= 1.2, `watcher: ${watcher.xp.forager.toFixed(1)}`);
  assert.ok(players[1]!.messages('dance').length > 10, 'the place is still told in every circuit');

  // starting again changes nothing
  const paid = dancer.xp.forager;
  stopDancing(game, players);
  standTogether();
  dance(game, players, 60);
  assert.equal(dancer.xp.forager, paid);

  // another flight, another place to tell about: gathering puts a new site in its place
  stopDancing(game, players);
  standTogether();
  dancer.site = { ...dancer.site };
  dance(game, players, 60);
  assert.ok(dancer.xp.forager > paid + 3);
});

// ---- the rescue ----

test('saving the same bee again and again pays once in five minutes', () => {
  const game = createGame({ bees: 0 });
  const players = [addAdult(game, 'Wounded'), addAdult(game, 'Friend'), addAdult(game, 'Other')];
  const [wounded, friend, other] = players.map(({ entity }) => entity) as [Entity, Entity, Entity];
  /** What the friend earns by saving this bee. */
  const save = (patient: Entity) => {
    const before = friend.xp.nurse;
    game.combat.hurt(patient, 999, null, 'hornet');
    assert.equal(patient.hp, 0);
    game.revive(patient, friend);
    assert.ok(patient.hp > 0);
    return friend.xp.nurse - before;
  };
  const wait = (seconds: number) =>
    advance(game, seconds, players, () => void players.map(({ entity }) => care(entity)));
  assert.ok(save(wounded) >= RESCUE_XP);
  for (let i = 0; i < 3; i++) {
    // long enough for another call for help
    wait(70);
    assert.equal(save(wounded), 0, 'the same bee');
  }
  assert.ok(save(other) >= RESCUE_XP, 'another bee');
  wait(RESCUE_PAUSE);
  assert.ok(save(wounded) >= RESCUE_XP, 'five minutes later');
});

test('whoever is wounded cannot be hurt further: the time runs on', () => {
  const game = createGame({ bees: 0 });
  const player = addAdult(game);
  const { entity } = player;
  placeInAir(entity, GARDEN.x, game.world.height(GARDEN.x, GARDEN.z) + 20, GARDEN.z);
  advance(game, 0.2, [player]);
  game.combat.hurt(entity, 999, null, 'hornet');
  const total = entity.downSeconds;
  advance(game, 4, [player]);
  // a cloud of pesticide over the garden
  Object.assign(game.hazards.spray, { on: true, warn: game.time - 1, until: game.time + 60 });
  advance(game, 8, [player]);
  assert.ok(entity.downSeconds < total - 11, `${entity.downSeconds.toFixed(0)} of ${total} s left`);
  assert.equal(player.messages('down').length, 1);
});

// ---- contributions to an event ----

test('an event rewards the account: also after a new birth, and while the life card is open', () => {
  const game = createGame({ bees: 0 });
  const players = ['Reborn', 'Reader', 'Idler', 'Last'].map((name) => addAdult(game, name));
  const [reborn, reader, , last] = players as [Player, Player, Player, Player];
  game.events.start('flow');
  const { zone, goal } = game.events.current!;
  for (const player of [reborn, reader]) {
    game.events.contribute(player.entity, 'sip', zone, 2);
    player.entity.cause = 'age';
    game.fall(player.entity, null);
  }
  game.message(reborn.client, { t: 'reborn', trait: '', kind: Kind.bee });
  assert.ok(reborn.entity.alive);
  const points = players.map(({ entity }) => entity.owner!.profile.meta.tally?.all.xp.forager ?? 0);
  game.events.contribute(last.entity, 'sip', zone, goal);
  advance(game, 0.1, players);
  const gains = players.map(({ entity }, i) => (entity.owner!.profile.meta.tally?.all.xp.forager ?? 0) - points[i]!);
  assert.ok(gains[0]! > 10, 'reborn');
  assert.ok(gains[1]! > 10, 'still reading the card');
  assert.equal(gains[2], 0, 'has done nothing');
  assert.deepEqual(
    players.map((player) => player.lastMessage('evend')?.mine),
    [1, 1, 0, 1],
  );
});

// ---- duties that can be done ----

test('three species to taste are asked for only when three are in bloom', () => {
  const game = createGame({ bees: 0 });
  const { entity } = addAdult(game);
  const { world } = game;
  assert.ok(possible(game, entity, 'taste'));
  const inBloom = world.open.flatMap((isOpen, species) => (isOpen ? [species] : []));
  assert.ok(inBloom.length >= 3);
  for (const species of inBloom.slice(2)) world.open[species] = false;
  assert.ok(!possible(game, entity, 'taste'));
});

/** Puts a load of resin down at the entrance of the hive. */
function putDownResin(game: Game, player: Player, resin: number) {
  const { entity } = player;
  entity.resin = resin;
  const place = { x: HIVE.x, y: game.world.hiveY + HIVE.mouthY - 6, z: HIVE.z + 66 };
  Object.assign(entity.body, { ...place, mode: Mode.walk, tag: Surface.wood, nx: 0, ny: 1, nz: 0 });
  player.input.btn = Button.use;
  advance(game, 8, [player], () => entity.resin <= 0);
  player.input.btn = 0;
}

test('resin is asked for only while the entrance has room, and can always be put down', () => {
  const game = createGame({ bees: 0 });
  const player = addAdult(game);
  const { entity } = player;
  assert.ok(possible(game, entity, 'resin'));
  game.colony.gate = 1;
  assert.ok(!possible(game, entity, 'resin'));
  // whoever comes with resin all the same is not stuck with it, but it earns nothing
  putDownResin(game, player, 0.6);
  assert.equal(entity.resin, 0);
  assert.ok(entity.xp.guard < 0.5, `${entity.xp.guard}`);
});

test('after the resin there is room for pollen again', () => {
  const game = createGame({ bees: 0 });
  const player = addAdult(game);
  const { entity } = player;
  putDownResin(game, player, 1);
  assert.equal(entity.resin, 0, 'nothing sticks to the baskets');
  assert.ok(entity.xp.guard > 8);
  const flower = game.world.flowers.find(
    ({ species }) => game.world.open[species] && FLOWERS[species]!.pollen && !FLOWERS[species]!.nectar,
  )!;
  // a drop that is too small to be worth a way home does not close the baskets either
  entity.resin = 0.005;
  workOn(game, entity, Hint.pollen, flower.id, () => entity.pollen > 0.05);
  assert.ok(entity.pollen > 0.05);
});

// ---- the grip ----

/** The share of healthy bots that break free before their time is over. */
function shareOfEscapes(seconds: number, hold: (game: Game, bee: Entity) => void) {
  const game = createGame({ bees: 1 });
  const bee = game.entities.find(({ isBee, bot }) => isBee && bot)!;
  game.emerge(bee);
  const TRIES = 300;
  let escapes = 0;
  for (let i = 0; i < TRIES; i++) {
    placeInAir(bee, 300, game.world.height(300, 200) + 60, 200);
    Object.assign(bee, { hp: 100, energy: 90, struggle: 0 });
    bee.body.mode = Mode.held;
    hold(game, bee);
    for (let time = 0; time < seconds && bee.body.mode === Mode.held; time += DT) struggle(game, bee, DT);
    if (bee.body.mode !== Mode.held) escapes++;
    game.combat.drop(bee.holder ?? bee, true);
    bee.web = -1;
  }
  return escapes / TRIES;
}

test('a bot that is caught breaks free now and then, but not always', () => {
  const hornets = new WeakMap<Game, Entity>();
  const fromJaws = shareOfEscapes(10, (game, bee) => {
    const hornet = hornets.get(game) ?? game.spawn(Kind.hornet);
    hornets.set(game, hornet);
    Object.assign(hornet, { hp: 100, stun: 0 });
    placeInAir(hornet, 300, 90, 200);
    bee.holder = hornet;
    hornet.holding = bee;
  });
  assert.ok(fromJaws > 0.06 && fromJaws < 0.3, `jaws: ${fromJaws}`);
  const fromWeb = shareOfEscapes(12, (game, bee) => {
    game.hazards.broken[0] = -1;
    bee.web = 0;
  });
  assert.ok(fromWeb > 0.25 && fromWeb < 0.7, `web: ${fromWeb}`);
});

// ---- the hornet at home ----

test('a hornet that shivers in its own nest does not warm the bees', () => {
  const game = createGame({ bees: 0, season: 3.05 });
  const player = addAdult(game, 'Vespa', Kind.hornet);
  const { entity } = player;
  advance(game, 2, [player]);
  assert.ok(entity.inside > 0.5 && Math.abs(entity.body.x - NEST.x) < 90, 'at home in the nest');
  player.input.btn = Button.warm;
  advance(game, 20, [player]);
  assert.ok(game.sky.temp < 10, 'a winter day');
  assert.equal(entity.xp.nurse, 0);
  // one player gives 0.9, what there is comes from the bots that keep themselves warm
  assert.ok(game.colony.warmth < 0.4, `the hive gets no heat from the nest: ${game.colony.warmth}`);
});
