// Livelier tasks: when their scenes begin and end, who belongs to them, and that nothing remains of them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { workOf } from '../../server/duty/team.ts';
import { PLAIN, possible } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import { Hint } from '../../shared/actions.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { secondsOfBeat } from '../../shared/joint.ts';
import { BREEZE } from '../../shared/scenes.ts';
import { care } from './couple.ts';
import { advance, Player } from './helpers.ts';
import {
  begin,
  partsOf,
  playUntilDone,
  type Solo,
  sceneOf,
  scenesOf,
  standOnBoard,
  startPair,
  startSolo,
} from './scene-play.ts';

/** Presses the key whenever a beat is possible. */
const fan = ({ entity, input }: Player) => {
  input.btn = entity.hint === Hint.fan && !entity.mustRelease ? Button.use : 0;
};

/** A bee that has landed at the entrance with the task to fan. */
function startFanning(): Solo {
  const solo = startSolo();
  begin(solo.game, solo.player, 'breeze');
  standOnBoard(solo.game, solo.entity);
  return solo;
}

test('fresh air: a beat counts when the key is released in time, and every one is faster than the one before', () => {
  const solo = startSolo();
  const { game, player, entity } = solo;
  begin(game, player, 'breeze');
  advance(game, 1, [player]);
  const { part, at } = entity.duty!;
  assert.equal(part, 'stand');
  const [x, , z, radius] = at!;
  standOnBoard(game, entity);
  assert.ok(Math.hypot(entity.body.x - x, entity.body.z - z) < radius, 'the way leads to the landing board');

  const before = game.colony.cooling;
  const passed = playUntilDone(solo, 'breeze', () => fan(player), { seconds: 40 });
  assert.ok(passed < 20, `${passed} s`);
  assert.ok(game.colony.cooling > before);
  assert.deepEqual(partsOf(player, 'breeze'), ['stand', 'beat']);
  const beats = player.messages('scene').filter(({ e }) => e === 'beat');
  assert.deepEqual(
    beats.map(({ n }) => n),
    Array.from({ length: BREEZE.beats }, (_, index) => index + 1),
  );
  assert.ok(secondsOfBeat(BREEZE.beats - 1, BREEZE.beats) < secondsOfBeat(0, BREEZE.beats));
  advance(game, 0.2, [player]);
  assert.ok(!scenesOf(game).some(({ k }) => k === 'breeze'), 'nothing remains of it');
});

test('fresh air: a beat that is held too long does not count, and nothing else is offered in between', () => {
  const { game, player, entity } = startFanning();
  Object.assign(entity, { resin: 0.9 });
  player.skilled = false;
  player.input.btn = Button.use;
  advance(game, 12, [player], () => {
    care(entity);
    assert.ok(entity.hint === Hint.fan || entity.hint === Hint.none);
    return undefined;
  });
  assert.equal(entity.duty!.n, 0);
  assert.ok(player.messages('scene').some(({ e }) => e === 'missed'));
});

test('two who share the task are in the same scene, and there is more to do', () => {
  const { game, both } = startPair();
  const [ada, bora] = both;
  const scene = begin(game, ada, 'breeze');
  advance(game, 0.2, both);
  assert.deepEqual(scenesOf(game), [scene]);
  assert.equal(sceneOf(game, bora.entity), scene);
  assert.deepEqual(new Set(scene.workers), new Set([ada.entity, bora.entity]));
  assert.ok(bora.entity.duty!.goal > BREEZE.beats);
  // one of them is there already, the other one is still on the way
  standOnBoard(game, ada.entity);
  advance(game, 0.2, both);
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['beat', 'stand']);
  standOnBoard(game, bora.entity, -2.5);
  const passed = advance(game, 60, both, () => {
    for (const player of both) {
      care(player.entity);
      player.client.activeAt = game.time;
      fan(player);
    }
    return ada.entity.duty!.k !== 'breeze';
  });
  assert.ok(passed < 60);
  advance(game, 0.2, both);
  for (const player of both) assert.equal(player.messages('done').at(-1).k, 'breeze');
  assert.ok(!scenesOf(game).includes(scene));
});

test('whoever goes on alone has a scene of their own, and what is done stays done', () => {
  const { game, both } = startPair();
  const [ada, bora] = both;
  const scene = begin(game, ada, 'breeze');
  for (let beats = 0; beats < 5; beats++) game.count(ada.entity, 'breeze', 1);
  const { token } = bora;
  bora.leave();
  advance(game, 35, [ada], () => {
    care(ada.entity);
    return undefined;
  });
  assert.equal(ada.entity.duty!.goal, BREEZE.beats);
  assert.equal(ada.entity.duty!.n, 3);
  const own = sceneOf(game, ada.entity);
  assert.ok(own && own !== scene);
  assert.deepEqual(scenesOf(game), [own]);
  // the life that comes back was stored in the middle of a scene that is over
  const stored = JSON.parse(JSON.stringify({ ...ada.entity.save(), duty: { ...ada.entity.duty, scene: scene.id } }));
  const alone = game.spawn(Kind.bee);
  alone.load(stored);
  assert.deepEqual([alone.duty!.k, alone.duty!.n, alone.duty!.scene], ['breeze', 3, undefined]);
  const back = new Player(game).join({ token });
  advance(game, 0.2, [ada, back]);
  assert.equal(sceneOf(game, back.entity), sceneOf(game, ada.entity), 'they share their work again');
  assert.equal(scenesOf(game).length, 1);
});

test('an urgent call comes first: the scene waits, and goes on afterwards', () => {
  const { game, player, entity } = startFanning();
  const scene = sceneOf(game, entity)!;
  advance(game, 0.3, [player]);
  const back = entity.duty!;
  const wounded = game.spawnBot(Kind.bee);
  game.combat.hurt(wounded, 500, null, 'frog');
  entity.duty = { k: 'rescue', goal: 1, n: 0, job: 'nurse', step: PLAIN, who: wounded.id, ttl: 40, back };
  advance(game, 0.3, [player]);
  assert.deepEqual([scene.workers.length, scene.isWanted], [0, true]);
  game.count(entity, 'rescue', 1);
  advance(game, 0.3, [player]);
  assert.equal(workOf(entity), back);
  assert.deepEqual(scene.workers, [entity]);
});

test('a scene ends with its player, and when another task is wanted', () => {
  const { game, player, entity } = startFanning();
  game.message(player.client, { t: 'skip' });
  advance(game, 0.2, [player]);
  assert.notEqual(entity.duty!.k, 'breeze');
  assert.ok(scenesOf(game).every(({ k }) => k !== 'breeze'));
  const scene = begin(game, player, 'breeze');
  player.leave();
  advance(game, 0.2);
  assert.ok(!scenesOf(game).includes(scene));
});

test('the same task once more is a new scene', () => {
  const { game, player, entity } = startFanning();
  const first = sceneOf(game, entity);
  const second = begin(game, player, 'breeze');
  assert.notEqual(second, first);
  advance(game, 0.2, [player]);
  assert.deepEqual(scenesOf(game), [second]);
});

test('no fanning in the rain or in the cold', () => {
  const { game, entity } = startSolo();
  const canFan = (bee: Entity) => possible(game, bee, 'breeze');
  assert.ok(canFan(entity));
  game.sky.rain = 0.6;
  assert.ok(!canFan(entity));
  Object.assign(game.sky, { rain: 0, temp: 3 });
  assert.ok(!canFan(entity));
});
