// Bee in a web: four threads have to be cut, one press each, before the spider is there.
import assert from 'node:assert/strict';
import test from 'node:test';
import { possible } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { COBWEB } from '../../shared/scenes.ts';
import { Hit, placeOnThread } from '../../shared/world.ts';
import { care, flyTo, stop } from './couple.ts';
import { advance, type Player, placeInAir } from './helpers.ts';
import { begin, playUntilDone, type Solo, startPair, startSolo } from './scene-play.ts';

const news = (player: Player) => player.messages('scene').map(({ e }) => e);
const captiveOf = (game: Game, { duty }: Entity) => game.byId.get(duty!.guests![0]!)!;
const webOf = ({ world }: Game, { body: { x, y, z } }: Entity) =>
  world.webs.findIndex((web) => Math.hypot(web.x - x, web.y - y, web.z - z) < web.r);

interface Rescue extends Solo {
  captive: Entity;
  /** the number of the web */
  index: number;
}

/** The bee hovers in front of the web. */
function startRescue(setup = {}): Rescue {
  const solo = startSolo({ wild: false, ...setup });
  const { game, player, entity } = solo;
  advance(game, 0.1, [player]);
  begin(game, player, 'cobweb');
  const captive = captiveOf(game, entity);
  const index = webOf(game, captive);
  const { x, y, z, nx, nz } = game.world.webs[index]!;
  placeInAir(entity, x + nx * 30, y, z + nz * 30);
  advance(game, 0.2, [player]);
  return { ...solo, captive, index };
}

/** Hovers beside the thread of the task and presses the key once it is offered. */
function cutThreads(player: Player) {
  const { entity, input } = player;
  return (_second: number, tick: number) => {
    care(entity);
    const { part, at } = entity.duty!;
    if (part !== 'cut' || !at) return;
    flyTo(player, [at[0], at[1], at[2]]);
    input.btn = entity.hint === Hint.cut && tick % 6 === 0 ? Button.use : 0;
  };
}

test('a bee hangs in the nearest whole web with room around its threads, and the spider is on the other side', () => {
  const surface = new Hit();
  for (let seed = 1; seed <= 4; seed++) {
    const { game, captive, index } = startRescue({ seed });
    const web = game.world.webs[index]!;
    assert.equal(captive.body.mode, Mode.held);
    assert.ok(captive.isUntouchable && captive.web === -1);
    const spider = game.hazards.spiders[index]!.animal;
    assert.ok(Math.sqrt(spider.distanceSquaredTo(captive.body)) > web.r);
    for (let thread = 0; thread < COBWEB.threads; thread++) {
      const place = placeOnThread(web, thread);
      assert.ok(game.world.nearest(...place, surface).d > 4.5, `web ${index}, thread ${thread}: ${surface.d} cm`);
      assert.ok(Math.hypot(place[0] - web.x, place[1] - web.y, place[2] - web.z) > web.r * 1.2, 'outside of the web');
    }
  }
});

test('one press beside each thread frees her, the web falls, and she flies home', () => {
  const rescue = startRescue();
  const { game, player, entity, captive, index } = rescue;
  assert.deepEqual([entity.duty!.part, entity.duty!.cut], ['cut', []]);
  const seconds = playUntilDone(rescue, 'cobweb', cutThreads(player), { seconds: 40, risk: 2 });
  assert.ok(seconds < 16, `${seconds} s`);
  assert.deepEqual(news(player), ['cut', 'cut', 'cut', 'freed', 'cut'].sort(byTime(news(player))));
  assert.ok(game.hazards.broken[index]! > 0, 'the web has fallen');
  assert.notEqual(captive.body.mode, Mode.held);
  assert.equal(game.hazards.spiders[index]!.quarry, null);
  stop(player);
  advance(game, 60, [player], () => {
    care(entity);
    return captive.gone;
  });
  assert.ok(captive.gone, 'she is at home');
});

/** The order in which two messages of the same tick arrive does not matter. */
const byTime = (order: string[]) => (a: string, b: string) => order.indexOf(a) - order.indexOf(b);

test('each thread needs a press of its own, right beside it', () => {
  const { game, player, entity } = startRescue();
  // somebody who does not let go of the key
  player.skilled = false;
  const [x, y, z] = entity.duty!.at!;
  const hold = (btn: number, seconds: number, offset = 0) => {
    advance(game, seconds, [player], () => {
      care(entity);
      placeInAir(entity, x, y + offset, z);
      player.input.btn = btn;
    });
  };
  hold(0, 0.2, 9);
  assert.equal(entity.hint, Hint.none, 'too far away');
  hold(Button.use, 0.3, 9);
  assert.equal(entity.duty!.n, 0);
  // a key that has been held all the time cuts nothing
  hold(Button.use, 0.4);
  assert.equal(entity.duty!.n, 0);
  hold(0, 0.2);
  assert.equal(entity.hint, Hint.cut);
  hold(Button.use, 1);
  assert.equal(entity.duty!.n, 1);
  assert.equal(entity.duty!.cut!.length, 1);
  const [nextX, nextY, nextZ] = entity.duty!.at!;
  assert.ok(Math.hypot(nextX - x, nextY - y, nextZ - z) > 8, 'another thread is next');
});

test('the spider waits until somebody comes, and then she creeps to the captive', () => {
  const { game, player, entity } = startSolo({ wild: false });
  advance(game, 0.1, [player]);
  begin(game, player, 'cobweb');
  const captive = captiveOf(game, entity);
  const index = webOf(game, captive);
  const { animal } = game.hazards.spiders[index]!;
  const distance = () => Math.sqrt(animal.distanceSquaredTo(captive.body));
  const before = distance();
  advance(game, 12, [player], () => void care(entity));
  assert.ok(Math.abs(distance() - before) < before * 0.1 || distance() > 8, `${before} ${distance()}`);
  assert.equal(entity.duty!.ttl, undefined);

  const { x, y, z, nx, nz } = game.world.webs[index]!;
  const watch = () => {
    care(entity);
    placeInAir(entity, x + nx * 40, y, z + nz * 40);
  };
  advance(game, 2, [player], () => void watch());
  const start = distance();
  const { ttl } = entity.duty!;
  assert.ok(ttl! > COBWEB.seconds - 4 && ttl! <= COBWEB.seconds, `${ttl} s`);
  advance(game, 14, [player], () => void watch());
  assert.ok(distance() < start * 0.7 && distance() > start * 0.25, `${start} ${distance()}`);
});

test('when the spider is faster, another bee hangs in another web, and the threads stay cut', () => {
  const { game, player, entity, captive, index } = startRescue();
  const cut = cutThreads(player);
  advance(game, 20, [player], (second) => {
    cut(second, Math.round(second * 30));
    return entity.duty!.n >= 1;
  });
  assert.equal(entity.duty!.n, 1);
  const { x, y, z, nx, nz } = game.world.webs[index]!;
  const seconds = advance(game, 40, [player], () => {
    care(entity);
    player.input.btn = 0;
    placeInAir(entity, x + nx * 30, y, z + nz * 30);
    return captive.body.mode === Mode.dead;
  });
  assert.ok(seconds > 15 && seconds < COBWEB.seconds + 1, `${seconds} s`);
  advance(game, 0.3, [player]);
  assert.equal(news(player).at(-1), 'taken');
  const next = captiveOf(game, entity);
  assert.notEqual(next, captive);
  assert.notEqual(webOf(game, next), index);
  assert.deepEqual([entity.duty!.n, entity.duty!.part], [1, 'find']);
  advance(game, 10, [player], () => void care(entity));
  assert.ok(captive.gone);
});

test('without a spider there is no hurry, and the next one goes on', () => {
  const { game, player, entity, index } = startRescue();
  const spiderOf = () => game.hazards.spiders[index]!;
  game.combat.hurt(spiderOf().animal, 1000, entity, 'sting');
  advance(game, 2, [player], () => void care(entity));
  assert.equal(entity.duty!.ttl, undefined);
  spiderOf().deadSeconds = 119;
  advance(game, 3, [player], () => void care(entity));
  assert.ok(spiderOf().animal.alive);
  assert.ok(entity.duty!.ttl! > 10);
  playUntilDone({ game, player, entity }, 'cobweb', cutThreads(player), { seconds: 40, risk: 2 });
});

test('two cut different threads, and there are not more of them', () => {
  const { game, both } = startPair({ wild: false });
  const [ada, bora] = both;
  begin(game, ada, 'cobweb');
  const index = webOf(game, captiveOf(game, ada.entity));
  const { x, y, z, nx, nz } = game.world.webs[index]!;
  both.forEach(({ entity }, seat) => {
    placeInAir(entity, x + nx * 30, y + seat * 4, z + nz * 30);
  });
  advance(game, 0.3, both);
  assert.equal(ada.entity.duty!.goal, COBWEB.threads);
  assert.notDeepEqual(ada.entity.duty!.at, bora.entity.duty!.at);
  const acts = both.map(cutThreads);
  advance(game, 30, both, (second) => {
    for (const act of acts) act(second, Math.round(second * 30));
    return ada.entity.duty?.k !== 'cobweb';
  });
  advance(game, 0.3, both);
  for (const player of both) assert.ok(player.messages('done').some(({ k }) => k === 'cobweb'));
  const cutters = ada.messages('scene').filter(({ e }) => e === 'cut');
  assert.equal(new Set(cutters.map(({ id }) => id)).size, 2);
});

test('whoever gives up leaves her free as well, and the web is whole for the next one', () => {
  const { game, player, captive, index } = startRescue();
  game.message(player.client, { t: 'skip' });
  advance(game, 0.3, [player]);
  assert.notEqual(captive.body.mode, Mode.held);
  assert.equal(game.hazards.spiders[index]!.quarry, null);
  assert.ok(game.hazards.broken[index]! <= 0);
});

test('it is work for grown bees, from spring to autumn', () => {
  const at = (season: number) => {
    const { game, player, entity } = startSolo({ season });
    advance(game, 1, [player]);
    return possible(game, entity, 'cobweb');
  };
  assert.deepEqual([0.8, 1.5, 2.4, 3.4].map(at), [true, true, true, false]);
});

test('the web catches whoever flies into it meanwhile, as always', () => {
  const { game, player, entity, index } = startRescue();
  const { x, y, z } = game.world.webs[index]!;
  placeInAir(entity, x, y - 4, z);
  advance(game, 0.2, [player]);
  assert.deepEqual([entity.body.mode, entity.web, entity.kind], [Mode.held, index, Kind.bee]);
});
