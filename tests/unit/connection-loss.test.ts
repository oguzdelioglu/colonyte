// A lost connection, a change of the side and a death while the player is away: none of them costs a life, and none of them
// is a way out of a danger that has already begun.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { legacyOf } from '../../server/legacy.ts';
import { Store } from '../../server/persist.ts';
import { Mode } from '../../shared/actions.ts';
import { Button, DOWN_S, Kind } from '../../shared/constants.ts';
import { GARDEN, HIVE, NEST } from '../../shared/world.ts';
import { advance, createGame, faceTowards, MIDDLE_CELL, makeExperienced, Player, placeInAir } from './helpers.ts';

/** A player whose bee flies in the meadow, far from the hive. */
function playerInMeadow(game: Game, x = 300, z = 200) {
  const player = new Player(game).join({ name: 'Ada' });
  const bee = player.entity;
  Object.assign(bee, { age: 9, energy: 90, heat: 37 });
  placeInAir(bee, x, game.world.height(x, z) + 40, z);
  advance(game, 0.2, [player]);
  return { player, bee };
}

const returnAs = (game: Game, { token }: Player, kind: number) => new Player(game).join({ token, kind, name: 'Ada' });

/** Ends the life of a player at once. */
function kill(game: Game, { entity }: Player) {
  entity.cause = 'age';
  game.fall(entity, null);
}

test('nobody can touch a bee on its way home, and the way does it no harm', () => {
  const game = createGame({ bees: 0 });
  const { player, bee } = playerInMeadow(game);
  Object.assign(bee, { hp: 20, energy: 6 });
  const { age } = bee;
  player.leave();
  assert.ok(bee.isUntouchable);
  const hornet = new Player(game).join({ kind: Kind.hornet, name: 'Hornet' });
  const { x, y, z } = bee.body;
  placeInAir(hornet.entity, x + 1.5, y, z);
  faceTowards(hornet.entity, bee);
  hornet.input.yaw = Math.PI / 2;
  for (const button of [Button.attack, Button.guard]) {
    hornet.input.btn = button;
    advance(game, 1.2, [hornet]);
  }
  game.combat.hurt(bee, 500, hornet.entity, 'hornet');
  assert.deepEqual([bee.hp, bee.holder], [20, null]);
  const seconds = advance(game, 62, [hornet], () => bee.gone);
  assert.ok(bee.gone && seconds < 61, `${seconds.toFixed(0)} s`);
  const back = returnAs(game, player, Kind.bee);
  assert.ok(back.lastMessage('welcome'), 'the life goes on');
  assert.deepEqual([back.entity.hp, back.entity.age], [20, age], 'neither hunger nor age');
});

test('webs, frogs, birds and pesticide do nothing to a bee on its way home', () => {
  const game = createGame({ bees: 0 });
  const { player, bee } = playerInMeadow(game);
  player.leave();
  const [web] = game.world.webs;
  placeInAir(bee, web!.x, web!.y, web!.z);
  game.hazards.step(1 / 30);
  assert.equal(bee.web, -1);
  Object.assign(game.hazards.spray, { on: true, warn: 0, until: 1e9 });
  placeInAir(bee, GARDEN.x, game.world.height(GARDEN.x, GARDEN.z) + 20, GARDEN.z);
  advance(game, 3);
  assert.equal(bee.hp, 100);
  const [frog] = game.hazards.frogs;
  const { x, y, z } = frog!.animal.body;
  for (let i = 0; i < 300; i++) {
    placeInAir(bee, x + 6, y + 4, z);
    game.step();
  }
  assert.equal(bee.hp, 100);
});

test('what had begun before the connection was lost goes on: a grip, a wound, and the way home after it', () => {
  const game = createGame({ bees: 0 });
  const { player, bee } = playerInMeadow(game);
  makeExperienced(bee);
  const hornet = game.spawnBot(Kind.hornet);
  hornet.bot!.role = 'idle';
  placeInAir(hornet, bee.body.x, bee.body.y, bee.body.z);
  Object.assign(bee, { holder: hornet });
  hornet.holding = bee;
  bee.body.mode = Mode.held;
  player.leave();
  assert.equal(bee.isUntouchable, false);
  game.combat.hurt(bee, 10, hornet, 'hornet');
  assert.equal(bee.hp, 90, 'a player in the jaws of a hornet cannot save the bee by leaving');
  game.combat.drop(hornet, true);
  assert.equal(bee.isUntouchable, true);
  game.combat.hurt(bee, 10, hornet, 'hornet');
  assert.equal(bee.hp, 90);
});

test('a wounded bee of an absent player gets help, and the card waits when nobody is in time', () => {
  const game = createGame({ bees: 0 });
  const { player, bee } = playerInMeadow(game);
  const helper = game.spawnBot(Kind.bee, 'forager');
  placeInAir(helper, bee.body.x + 60, bee.body.y, bee.body.z);
  helper.energy = 90;
  game.combat.hurt(bee, 500, null, 'frog');
  assert.equal(bee.body.mode, Mode.down);
  player.leave();
  assert.equal(helper.bot!.patient, bee);
  game.remove(helper);
  bee.xp.forager = 80;
  bee.perks = ['scout'];
  advance(game, DOWN_S + 1);
  assert.ok(!bee.alive);
  assert.equal(game.owned.size, 0);

  const back = returnAs(game, player, Kind.bee);
  const { card } = back.lastMessage('missed');
  assert.deepEqual([card.cause, card.name, back.client.entity], ['frog', 'Ada', null]);
  const again = returnAs(game, player, Kind.bee);
  assert.ok(again.lastMessage('missed'), 'the card stays until the player has chosen');
  game.message(again.client, { t: 'reborn', token: player.token, trait: 'scout', kind: Kind.bee, name: 'Ada' });
  assert.equal(again.entity.trait, 'scout');
  assert.ok(again.entity.xp.forager >= 20);
  again.leave();
  assert.ok(returnAs(game, player, Kind.bee).lastMessage('welcome'));
});

test('a change of the side does not wake a wounded bee up at home', () => {
  const game = createGame({ bees: 0 });
  const { player, bee } = playerInMeadow(game);
  game.combat.hurt(bee, 500, null, 'frog');
  player.leave();
  const asHornet = returnAs(game, player, Kind.hornet);
  assert.ok(asHornet.entity.isHornet);
  assert.ok(!bee.gone && bee.hp <= 0, 'the bee still lies where it was wounded');
  assert.equal(bee.owner!.profile, asHornet.entity.owner!.profile, 'both belong to one player');
  advance(game, DOWN_S + 1, [asHornet]);
  assert.ok(!bee.alive);
  assert.equal(game.owned.get(player.account), asHornet.entity);
  asHornet.leave();
  assert.ok(returnAs(game, player, Kind.bee).lastMessage('missed'));
  assert.ok(returnAs(game, player, Kind.hornet).lastMessage('welcome'), 'the life of the hornet goes on');
});

test('a healthy bee flies home when its player changes the side, and can be taken over on the way', () => {
  const game = createGame({ bees: 0 });
  const { player, bee } = playerInMeadow(game);
  const asHornet = returnAs(game, player, Kind.hornet);
  assert.ok(player.lastMessage('other'), 'one player steers one being');
  assert.ok(bee.isUntouchable);
  const hornet = asHornet.entity;
  const asBee = returnAs(game, player, Kind.bee);
  assert.equal(asBee.entity, bee);
  assert.ok(hornet.gone, 'the hornet has slept in its nest since then');
  assert.equal(game.owned.get(player.account), bee);
  asBee.leave();
  advance(game, 61);
  assert.ok(bee.gone);
  assert.equal(game.owned.size, 0);
});

test('a hornet in the hive is not at home: whoever leaves in the ball stays in it', () => {
  const game = createGame({ bees: 0 });
  const player = new Player(game).join({ kind: Kind.hornet });
  const hornet = player.entity;
  Object.assign(hornet, { energy: 90, heat: 37 });
  placeInAir(hornet, HIVE.x, game.world.hiveY, HIVE.z + 20);
  const guards = Array.from({ length: 3 }, () => game.spawnBot(Kind.bee, 'idle'));
  for (const guard of guards) game.combat.cling(guard, hornet);
  advance(game, 0.1, [player]);
  assert.ok(hornet.inside > 0.8);
  player.leave();
  assert.equal(hornet.gone, false);
  assert.equal(hornet.isUntouchable, false);
  assert.equal(hornet.clingers.size, 3);

  const resting = new Player(game).join({ kind: Kind.hornet });
  const { entity } = resting;
  placeInAir(entity, NEST.x, game.world.nestY, NEST.z);
  advance(game, 0.1, [resting]);
  resting.leave();
  assert.ok(entity.gone, 'the nest is its home');
});

test('a page that is opened again gets to know the bee that is still in the air', () => {
  const game = createGame({ bees: 0 });
  const { player, bee } = playerInMeadow(game);
  bee.perks = ['swift'];
  advance(game, 1.2, [player]);
  const before = player.lastMessage('me');
  assert.deepEqual(before.perks, ['swift']);
  player.leave();
  const back = returnAs(game, player, Kind.bee);
  assert.equal(back.entity, bee);
  advance(game, 0.1, [back]);
  assert.deepEqual(back.lastMessage('me'), before, 'nothing has changed, but the page is a new one');
});

test('a moment without connection at home changes nothing', () => {
  const game = createGame();
  const player = new Player(game).join({ name: 'Ada' });
  const bee = player.entity;
  game.emerge(bee);
  game.stand(bee, game.world.cell(MIDDLE_CELL));
  Object.assign(bee, { streak: 6, surge: 3, surgeSeconds: 40, picks: 1, choice: ['swift', 'armor', 'wise'], age: 9 });
  advance(game, 0.2, [player]);
  const { x, y, z } = bee.body;
  player.leave();
  const back = returnAs(game, player, Kind.bee);
  const { entity } = back;
  assert.deepEqual([entity.streak, entity.surge, Math.round(entity.surgeSeconds)], [6, 3, 40]);
  advance(game, 0.2, [back]);
  assert.deepEqual(back.lastMessage('perk').l, ['swift', 'armor', 'wise'], 'no new choice by reconnecting');
  assert.ok(Math.hypot(entity.body.x - x, entity.body.y - y, entity.body.z - z) < 1);
});

// ---- what passes on ----

const liveAndDie = (game: Game, player: Player, xp: Partial<Entity['xp']>, trait = '', next: number = Kind.bee) => {
  Object.assign(player.entity.xp, xp);
  kill(game, player);
  game.message(player.client, { t: 'reborn', trait, kind: next });
};

test('a short life takes nothing away from what a longer one has left', () => {
  const game = createGame();
  const player = new Player(game).join();
  liveAndDie(game, player, { forager: 1000, nurse: 200 });
  assert.deepEqual([player.entity.xp.forager, player.entity.xp.nurse], [500, 100]);
  liveAndDie(game, player, {});
  liveAndDie(game, player, { nurse: 400 });
  assert.deepEqual([player.entity.xp.forager, player.entity.xp.nurse], [500, 200]);
});

test('bee and hornet keep their legacies apart', () => {
  const game = createGame();
  const player = new Player(game).join();
  liveAndDie(game, player, { forager: 1000 }, 'crop', Kind.hornet);
  const hornet = player.entity;
  assert.ok(hornet.isHornet);
  assert.deepEqual([hornet.xp.forager, hornet.trait], [0, ''], 'a larger crop is of no use to a hornet');
  hornet.perks = ['swift'];
  liveAndDie(game, player, { guard: 300 }, 'swift', Kind.bee);
  const bee = player.entity;
  assert.ok(bee.isBee);
  assert.deepEqual([bee.xp.forager, bee.xp.guard], [500, 0], 'the death of the hornet took nothing from the bee');
  assert.equal(bee.trait, 'swift', 'the last choice counts for the life that begins with it');
  liveAndDie(game, player, {}, '', Kind.hornet);
  assert.deepEqual([player.entity.xp.guard, player.entity.trait], [150, 'swift']);
});

test('profiles from the time of a single legacy keep what they had, and an old card is still shown', () => {
  const store = new Store(':memory:');
  const { id, token } = store.keys.create();
  const counters = 'flowers nectar pollen fed clean built honey dances rescues balls prey km'.split(' ');
  const card = {
    ...Object.fromEntries(counters.map((name) => [name, 0])),
    ...{ name: 'Old', kind: Kind.hornet, cause: 'bird', by: '', age: 9, full: false, pts: 120, gen: 1 },
    ...{ job: 'hunter', lv: [1, 0, 0, 0, 0], trait: 'crop', life: 3, date: 1_750_000_000_000 },
  };
  const meta = { lives: 3, best: 12, seen: 0, inv: 'X', heir: { forager: 40 }, trait: 'crop', perks: ['swift'], card };
  store.put(id, { name: 'Old', bee: null, hornet: null, meta });
  const game = createGame({ store });
  const asBee = new Player(game).join({ token, name: '' });
  assert.deepEqual([asBee.entity.xp.forager, asBee.entity.trait, asBee.entity.name], [40, 'crop', 'Old']);
  assert.equal(new Player(game).join({ token, kind: Kind.hornet }).lastMessage('missed').card.cause, 'bird');
  const stored = store.get(id)!;
  assert.deepEqual(legacyOf(stored, Kind.hornet).perks, ['swift']);
  assert.equal('heir' in stored.meta, false);
});
