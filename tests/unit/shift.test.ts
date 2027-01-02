// The nectar shift: foragers come home, and somebody takes their load before they lose patience.
import assert from 'node:assert/strict';
import test from 'node:test';
import { WAITING } from '../../server/bots/guest.ts';
import { possible } from '../../server/duty.ts';
import type { Game } from '../../server/game.ts';
import { Hint } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { SHIFT } from '../../shared/scenes.ts';
import { care } from './couple.ts';
import { advance, combCell, Player } from './helpers.ts';
import {
  begin,
  partsOf,
  playUntilDone,
  type Solo,
  scenesOf,
  standOnCell,
  startPair,
  startSolo,
  walkTo,
} from './scene-play.ts';

/** On the middle comb, where the foragers land, and another place on the same side. */
const RECEPTION = combCell(2, 20, 42);
const TOP = combCell(2, 70, 10);

/** What the page is told, apart from who has come. */
const news = (player: Player) => player.messages('scene').filter(({ e }) => e !== 'came');
const guestsOf = ({ entities }: Game) => entities.filter(({ isGuest }) => isGuest);
const waiting = (game: Game) => guestsOf(game).filter(({ bot }) => bot!.state === WAITING);

function startShift(): Solo {
  const solo = startSolo();
  const { game, player } = solo;
  standOnCell(game, player, RECEPTION);
  begin(game, player, 'shift');
  return solo;
}

/** Walks to the forager that the task is about, and takes what it has brought. */
function receive(game: Game, player: Player) {
  const { entity, input } = player;
  const { part, foe } = entity.duty!;
  const forager = part === 'take' ? game.byId.get(foe![0]) : undefined;
  if (forager) walkTo(player, [forager.body.x, forager.body.y, forager.body.z], 2.5);
  else Object.assign(input, { wx: 0, wy: 0, wz: 0 });
  input.btn = entity.hint === Hint.unload && !entity.mustRelease ? Button.use : 0;
}

test('foragers come as soon as somebody is there, and each of them gives a part of a crop', () => {
  const solo = startSolo();
  const { game, player, entity } = solo;
  standOnCell(game, player, TOP);
  begin(game, player, 'shift');
  advance(game, 3, [player]);
  const { part, at } = entity.duty!;
  assert.equal(part, 'stand');
  assert.equal(guestsOf(game).length, 0, 'nobody comes to an empty place');
  const [x, y, z] = game.world.cell(RECEPTION) as [number, number, number];
  assert.ok(Math.hypot(at![0] - x, at![1] - y, at![2] - z) < at![3], 'the way leads to the lower front of the comb');

  entity.nectar = 0;
  const passed = playUntilDone(solo, 'shift', () => {
    if (entity.duty!.part === 'stand') walkTo(player, entity.duty!.at!, 5);
    else receive(game, player);
  });
  assert.ok(passed < 60, `${passed} s`);
  assert.ok(Math.abs(entity.nectar - SHIFT.foragers * SHIFT.load) < 1e-6, `${entity.nectar}`);
  assert.deepEqual(partsOf(player, 'shift').slice(0, 3), ['stand', 'wait', 'take']);
  assert.equal(news(player).length, 0, 'nobody had to wait too long');
  // those who are still there fly off, and nobody of them remains
  advance(game, 40, [player]);
  assert.equal(guestsOf(game).length, 0);
});

test('whoever waits too long flies off: it does not count, and the next one comes', () => {
  const { game, player, entity } = startShift();
  advance(game, 20, [player], () => waiting(game).length > 0);
  const [first] = waiting(game);
  assert.ok(first);
  advance(game, 0.2, [player]);
  assert.equal(entity.duty!.foe![0], first.id);
  assert.ok(entity.duty!.ttl! > SHIFT.patience - 1);
  const passed = advance(game, 30, [player], () => news(player).length > 0);
  assert.ok(Math.abs(passed - SHIFT.patience) < 1.5, `${passed} s`);
  assert.deepEqual(
    news(player).map(({ e, id }) => [e, id]),
    [['left', first.id]],
  );
  assert.equal(entity.duty!.n, 0);
  assert.notEqual(first.bot!.state, WAITING);
  const second = game.byId.get(entity.duty!.foe?.[0] ?? -1);
  assert.ok(second && second !== first);
});

test('a forager does not fly off in the middle of it, however late it is', () => {
  const { game, player, entity } = startShift();
  advance(game, 20, [player], () => waiting(game).length > 0);
  advance(game, 30, [player], () => entity.duty!.part === 'take' && entity.duty!.ttl! < 0.6);
  const id = entity.duty!.foe![0];
  const { body } = game.byId.get(id)!;
  Object.assign(entity.body, { y: body.y + 1.5, z: body.z, vx: 0, vy: 0, vz: 0 });
  player.input.btn = Button.use;
  advance(game, 3, [player], () => entity.duty!.n > 0);
  assert.equal(entity.duty!.n, 1);
  assert.equal(news(player).length, 0);
});

test('a full crop has to be emptied first', () => {
  const { game, player, entity } = startShift();
  entity.nectar = 0.95;
  advance(game, 12, [player], () => waiting(game).length > 0);
  advance(game, 0.5, [player]);
  assert.equal(entity.duty!.part, 'store');
  const { body } = waiting(game)[0]!;
  Object.assign(entity.body, { y: body.y + 1.5, z: body.z });
  advance(game, 0.3, [player]);
  assert.notEqual(entity.hint, Hint.unload);
  entity.nectar = 0.5;
  advance(game, 0.3, [player]);
  assert.deepEqual([entity.duty!.part, entity.hint], ['take', Hint.unload]);
});

test('two on the same shift look after different foragers, and more of them come', () => {
  const { game, both } = startPair();
  const [ada, bora] = both;
  for (const [index, { client }] of both.entries()) game.message(client, { t: 'dev', cell: RECEPTION - index * 4 });
  begin(game, ada, 'shift');
  const act = () => {
    for (const player of both) {
      care(player.entity);
      player.client.activeAt = game.time;
    }
    return undefined;
  };
  advance(game, 12, both, () => act() ?? waiting(game).length >= 2);
  advance(game, 0.3, both);
  const [one, other] = both.map(({ entity }) => entity.duty!.foe?.[0]);
  assert.ok(one !== undefined && other !== undefined && one !== other);
  const passed = advance(game, 60, both, () => {
    act();
    for (const player of both) receive(game, player);
    return ada.entity.duty!.k !== 'shift';
  });
  assert.ok(passed < 60);
  advance(game, 0.2, both);
  for (const player of both) assert.equal(player.messages('done').at(-1).k, 'shift');
  assert.ok((bora.entity.stat.unload ?? 0) + (ada.entity.stat.unload ?? 0) > SHIFT.foragers);
});

test('the foragers of somebody else are not offered, and nobody can hurt them', () => {
  const { game } = startShift();
  const stranger = new Player(game).join({ name: 'Cem' });
  game.emerge(stranger.entity);
  game.message(stranger.client, { t: 'dev', taught: 1, cell: TOP });
  advance(game, 1, [stranger]);
  game.message(stranger.client, { t: 'dev', duty: 'shift' });
  advance(game, 12, [stranger], () => waiting(game).length > 0);
  const [forager] = waiting(game);
  const { body } = forager!;
  Object.assign(stranger.entity.body, { x: body.x, y: body.y + 1.5, z: body.z });
  advance(game, 0.3, [stranger]);
  assert.notEqual(stranger.entity.hint, Hint.unload);
  game.combat.hurt(forager!, 500, null, 'frog');
  assert.ok(forager!.isOnFeet);
});

test('when the shift ends the foragers leave, and in the rain none of them comes', () => {
  const { game, player, entity } = startShift();
  advance(game, 12, [player], () => waiting(game).length > 0);
  game.message(player.client, { t: 'skip' });
  advance(game, 0.3, [player]);
  assert.equal(waiting(game).length, 0);
  assert.ok(scenesOf(game).every(({ k }) => k !== 'shift'));
  advance(game, 40, [player]);
  assert.equal(guestsOf(game).length, 0);
  assert.ok(possible(game, entity, 'shift'));
  game.sky.rain = 0.8;
  assert.ok(!possible(game, entity, 'shift'));
});
