// Hive beetle: it runs from whoever comes near, stops for breath, and is caught by one press right beside it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { combFace } from '../../server/bots/pilot.ts';
import { possible } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Act, Hint, Mode } from '../../shared/actions.ts';
import { cellSide } from '../../shared/comb.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { BEETLE } from '../../shared/scenes.ts';
import { HIVE, Surface } from '../../shared/world.ts';
import { care } from './couple.ts';
import { advance, MIDDLE_CELL, type Player, placeInAir } from './helpers.ts';
import { begin, partsOf, playUntilDone, type Solo, standOnCell, startPair, startSolo, walkTo } from './scene-play.ts';

const news = (player: Player) => player.messages('scene').map(({ e, id }): [string, number] => [e, id]);
const beetlesOf = (game: Game) => game.entities.filter(({ kind }) => kind === Kind.beetle);
const distanceBetween = (a: Entity, b: Entity) => Math.sqrt(a.distanceSquaredTo(b.body));

/** On the comb, and the beetle has come out of its crack. */
function startHunt(): Solo & { beetle: Entity } {
  const solo = startSolo();
  const { game, player } = solo;
  begin(game, player, 'beetle');
  standOnCell(game, player, MIDDLE_CELL);
  advance(game, 1, [player], () => beetlesOf(game).length > 0);
  const [beetle] = beetlesOf(game);
  assert.ok(beetle, 'no beetle');
  return { ...solo, beetle };
}

/** Puts the bee beside the beetle, at this distance along the comb. */
function standBeside({ body }: Entity, { body: { x, y, z, nx, ref } }: Entity, distance: number) {
  // rather towards the middle, so that it stays on the comb
  const side = z > HIVE.z ? -1 : 1;
  const place = { x: x + nx * 0.18, y, z: z + side * distance, nx, ny: 0, nz: 0 };
  Object.assign(body, { ...place, mode: Mode.walk, tag: Surface.comb, ref });
}

/** One short press of the use key. */
function press(game: Game, player: Player) {
  player.input.btn = Button.use;
  advance(game, 0.07, [player]);
  player.input.btn = 0;
  advance(game, 0.1, [player]);
}

/** Runs after the beetle and presses the key as soon as it is offered. */
function chase(player: Player, game: Game) {
  const { entity, input } = player;
  const [id] = entity.duty?.foe ?? [-1];
  const beetle = game.byId.get(id);
  input.btn = 0;
  if (!beetle) return;
  walkTo(player, [0, beetle.body.y, beetle.body.z], 0.5);
  input.btn = Button.sprint | (entity.hint === Hint.grab ? Button.use : 0);
}

test('a beetle comes out of a crack at the edge, on the side of the comb on which the bee is', () => {
  const { game, player, entity } = startSolo();
  begin(game, player, 'beetle');
  advance(game, 2, [player]);
  assert.equal(entity.duty!.part, 'comb');
  assert.equal(beetlesOf(game).length, 0, 'none as long as nobody is there');

  standOnCell(game, player, MIDDLE_CELL);
  advance(game, 1, [player], () => beetlesOf(game).length > 0);
  const [beetle] = beetlesOf(game);
  assert.ok(beetle);
  const distance = distanceBetween(beetle, entity);
  assert.ok(distance > 7 && distance < 20, `${distance} cm`);
  advance(game, 0.3, [player]);
  assert.equal(combFace(beetle.body), cellSide(MIDDLE_CELL));
  assert.deepEqual([entity.duty!.part, entity.duty!.foe], ['chase', [beetle.id, Kind.beetle]]);
  assert.equal(beetlesOf(game).length, 1, 'one is enough for one bee');
});

test('it runs from the bee, stays on the comb and stops for breath after a while', () => {
  const { game, player, entity, beetle } = startHunt();
  standBeside(entity, beetle, 5);
  const { hiveY } = game.world;
  let isBreathless = false;
  let farthest = 0;
  const seconds = advance(game, 8, [player], () => {
    care(entity);
    chase(player, game);
    player.input.btn = Button.sprint;
    farthest = Math.max(farthest, Math.hypot(beetle.body.vy, beetle.body.vz));
    assert.ok(Math.abs(beetle.body.z - HIVE.z) < 17 && beetle.body.y > hiveY - 5 && beetle.body.y < hiveY + 31);
    isBreathless = beetle.act === Act.shiver;
    return isBreathless;
  });
  assert.ok(isBreathless, 'it never stopped');
  assert.ok(seconds > 3, `${seconds} s`);
  assert.ok(farthest > 6 && farthest < 7, `${farthest} cm/s`);
  const { y, z } = beetle.body;
  advance(game, 1, [player], () => {
    player.input.wy = 0;
    player.input.wz = 0;
    return undefined;
  });
  assert.ok(Math.hypot(beetle.body.y - y, beetle.body.z - z) < 0.3, 'it stands still');
});

test('one press right beside it catches it, and outside it falls out of the jaws by itself', () => {
  const solo = startHunt();
  const { game, player, entity, beetle } = solo;
  const before = entity.stat.duty ?? 0;
  standBeside(entity, beetle, 1.5);
  advance(game, 0.15, [player]);
  assert.equal(entity.hint, Hint.grab);
  standBeside(entity, beetle, 1.5);
  press(game, player);
  assert.ok(beetle.gone);
  assert.equal(entity.cargo, 1);
  assert.deepEqual(news(player), [['grabbed', entity.id]]);
  advance(game, 0.3, [player]);
  assert.equal(entity.duty!.part, 'carry');
  const [x, y, z] = entity.duty!.at!;

  // in front of the hive it is still too near
  placeInAir(entity, x, y, HIVE.z + 90);
  advance(game, 0.2, [player]);
  assert.equal(entity.cargo, 1);
  assert.equal(entity.stat.duty ?? 0, before);
  placeInAir(entity, x, y, z);
  advance(game, 0.3, [player]);
  assert.equal(entity.cargo, 0);
  assert.equal(entity.stat.duty, before + 1);
  assert.deepEqual(partsOf(player, 'beetle'), ['comb', 'chase', 'carry']);
  assert.equal(beetlesOf(game).length, 0);
});

test('a press from too far away only startles it, and a key that is held all the time does nothing', () => {
  const { game, player, entity, beetle } = startHunt();
  standBeside(entity, beetle, 4);
  press(game, player);
  assert.deepEqual(news(player), [['escaped', beetle.id]]);
  assert.ok(Math.hypot(beetle.body.vy, beetle.body.vz) > 10, 'it darts away');
  assert.equal(entity.cargo, 0);

  // the key is down before the bee gets there, and this player does not let go when asked to
  player.skilled = false;
  placeInAir(entity, 0, game.world.hiveY - 20, HIVE.z);
  player.input.btn = Button.use;
  advance(game, 1, [player]);
  standBeside(entity, beetle, 1.5);
  advance(game, 0.4, [player], () => {
    standBeside(entity, beetle, 1.5);
    return undefined;
  });
  assert.ok(!beetle.gone);
  assert.equal(entity.mustRelease, true);
  player.input.btn = 0;
  advance(game, 0.1, [player]);
  standBeside(entity, beetle, 1.5);
  press(game, player);
  assert.ok(beetle.gone);
});

test('a press counts even when the next input arrives in the same tick', () => {
  const { game, player, entity, beetle } = startHunt();
  standBeside(entity, beetle, 1.5);
  // the second input of the same tick finds the key still down
  for (const btn of [Button.use, Button.use]) {
    entity.queue.push({ ...player.input, btn, seq: entity.ack + entity.queue.length + 1 });
  }
  game.step();
  assert.ok(beetle.gone, 'the press was lost');
  assert.equal(entity.cargo, 1);
});

test('a bee of average skill is done within a minute, from any place on the comb', () => {
  const times: number[] = [];
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const solo = startSolo({ seed });
    const { game, player, entity } = solo;
    begin(game, player, 'beetle');
    standOnCell(game, player, MIDDLE_CELL + (seed - 3) * 8);
    times.push(
      playUntilDone(
        solo,
        'beetle',
        () => {
          if (entity.duty?.part === 'carry') {
            const [x, y, z] = entity.duty.at!;
            placeInAir(entity, x, y, z);
          } else chase(player, game);
        },
        { seconds: 60 },
      ),
    );
  }
  assert.ok(Math.max(...times) < 45, times.map((time) => time.toFixed(1)).join(', '));
  assert.ok(Math.min(...times) > 1.5, times.map((time) => time.toFixed(1)).join(', '));
});

test('whoever loses it has to catch another one, and with the task everything goes away', () => {
  const { game, player, entity, beetle } = startHunt();
  standBeside(entity, beetle, 1.5);
  press(game, player);
  assert.equal(entity.cargo, 1);
  entity.cargo = 0;
  advance(game, 3, [player], () => beetlesOf(game).length > 0);
  const [next] = beetlesOf(game);
  assert.ok(next && next !== beetle);
  advance(game, 0.2, [player]);
  assert.equal(entity.duty!.part, 'chase');
  standBeside(entity, next, 1.5);
  press(game, player);
  assert.equal(entity.cargo, 1);
  game.message(player.client, { t: 'skip' });
  advance(game, 0.3, [player]);
  assert.notEqual(entity.duty?.k, 'beetle');
  assert.equal(entity.cargo, 0);
  assert.equal(beetlesOf(game).length, 0);
});

test('two hunters each get one of their own, and the last one waits while the other carries it out', () => {
  const { game, both } = startPair();
  const [ada, bora] = both;
  begin(game, ada, 'beetle');
  const keepActive = () => {
    for (const { entity, client } of both) {
      care(entity);
      client.activeAt = game.time;
    }
    return undefined;
  };
  standOnCell(game, ada, MIDDLE_CELL - 12);
  standOnCell(game, bora, MIDDLE_CELL + 12);
  advance(game, 4, both, keepActive);
  assert.equal(ada.entity.duty!.goal, 2);
  assert.equal(beetlesOf(game).length, 2);

  for (const player of both) {
    const [id] = player.entity.duty!.foe!;
    standBeside(player.entity, game.byId.get(id)!, 1.5);
    press(game, player);
    assert.equal(player.entity.cargo, 1);
    advance(game, 0.3, both, keepActive);
  }
  assert.deepEqual(
    both.map(({ entity }) => entity.duty!.part),
    ['carry', 'carry'],
  );
  const told = news(bora).filter(([e]) => e === 'grabbed');
  assert.deepEqual(
    told.map(([, id]) => id),
    [ada.entity.id, bora.entity.id],
  );
  const [x, y, z] = ada.entity.duty!.at!;
  placeInAir(ada.entity, x, y, z);
  advance(game, 0.3, both, keepActive);
  assert.equal(ada.entity.duty!.n, 1);
  assert.equal(ada.entity.duty!.part, 'watch');
  placeInAir(bora.entity, x + 5, y, z);
  advance(game, 0.3, both, keepActive);
  for (const { entity } of both) assert.notEqual(entity.duty?.k, 'beetle');
  for (const player of both) assert.ok(player.messages('done').some(({ k }) => k === 'beetle'));
});

test('nobody can sting it, and nothing is carried out into the rain or the frost', () => {
  const { game, player, entity, beetle } = startHunt();
  game.combat.hurt(beetle, 20, entity, 'sting');
  assert.equal(beetle.hp, 30);
  assert.ok(player.entity.duty);
  assert.equal(BEETLE.beetles, 1);
  assert.ok(possible(game, entity, 'beetle'));
  game.sky.rain = 0.8;
  assert.ok(!possible(game, entity, 'beetle'));
  game.sky.rain = 0;
  game.sky.temp = 1;
  assert.ok(!possible(game, entity, 'beetle'));
});
