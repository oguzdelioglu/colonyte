// Friends of a party warm each other: who is too cold to fly is offered to the friend beside, both shiver, and both keep
// the warmth for a while.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Entity } from '../../server/entity.ts';
import { Act, Hint, Mode } from '../../shared/actions.ts';
import { BOND_POINTS } from '../../shared/bond.ts';
import { Button, HEAT, Kind } from '../../shared/constants.ts';
import { WARMTH } from '../../shared/rules.ts';
import { advance, createGame, joinAsPair, makeExperienced, placeInAir, standOnFlower } from './helpers.ts';

const FIT = { age: 22, hp: 100, energy: 90, heat: 36, wet: 0, duty: null };
/** So cold that it cannot take off. */
const COLD = 18;
const AUTUMN_NIGHT = { season: 2.6, day: 0.02, bees: 1, hornets: false };

/** Two friends side by side on the meadow in a cold night. */
function meet({ kind = Kind.bee as number, distance = 2.5 } = {}) {
  const game = createGame(AUTUMN_NIGHT);
  const [ada, bora] = joinAsPair(game, kind);
  for (const { entity } of [ada, bora]) {
    if (kind === Kind.bee) game.emerge(entity);
    makeExperienced(entity);
    Object.assign(entity, FIT);
  }
  placeInAir(ada.entity, 300, game.world.height(300, 900) + 3, 900);
  ada.input.wy = -1;
  advance(game, 10, [ada], () => ada.entity.body.mode === Mode.walk);
  ada.input.wy = 0;
  Object.assign(bora.entity.body, ada.entity.body, { x: ada.entity.body.x + distance });
  // both are known to be in one party
  advance(game, 1.1, [ada, bora]);
  return { game, ada, bora, both: [ada, bora] };
}

const chill = (entity: Entity, heat = COLD) => Object.assign(entity, { heat, cosyUntil: -1 });

/** Ada holds the use key until the friend is warm. Returns the seconds that it took. */
function warmUp({ game, ada, bora, both }: ReturnType<typeof meet>): number {
  ada.input.btn = Button.use;
  const seconds = advance(game, 15, both, () => bora.entity.heat >= WARMTH.until);
  advance(game, 0.2, both);
  ada.input.btn = 0;
  return seconds;
}

test('a cold friend is offered first, and both shiver until the friend can fly', () => {
  const scene = meet();
  const { game, ada, bora, both } = scene;
  assert.notEqual(ada.entity.hint, Hint.warm, 'nobody is cold yet');
  chill(bora.entity);
  advance(game, 0.2, both);
  assert.equal(ada.entity.hint, Hint.warm);
  assert.equal(ada.entity.hintTarget, bora.entity.id & 65535);

  ada.input.btn = Button.use;
  const ring: number[] = [];
  const acts = new Set<string>();
  const seconds = advance(game, 15, both, () => {
    if (bora.entity.heat >= WARMTH.until) return true;
    ring.push(ada.entity.workProgress);
    if (ring.length > 5) acts.add(`${ada.entity.act} ${bora.entity.act}`);
    return false;
  });
  assert.ok(seconds > 1 && seconds < 5, `${seconds.toFixed(1)} s`);
  assert.deepEqual([...acts], [`${Act.shiver} ${Act.shiver}`], 'both shiver all the time');
  assert.ok(ring.every((value, index) => !index || value >= ring[index - 1]!));
  assert.ok(ring.at(-1)! > 0.95, `${ring.at(-1)}`);

  advance(game, 0.2, both);
  assert.deepEqual(
    [bora, ada].map((player) => player.messages('warmed').map(({ by, gave }) => [by, !!gave])),
    [[['Ada', false]], [['Bora', true]]],
  );
  assert.equal(bora.messages('warms').length, 1, 'the friend hears who it is');
  assert.ok(bora.entity.canFly);
  ada.input.btn = 0;
  advance(game, 0.3, both);
  assert.notEqual(ada.entity.hint, Hint.warm, 'once is enough');
  assert.equal(bora.entity.act, Act.none);
});

test('who is not offered: strangers, warm friends, friends in the air or too far away', () => {
  const offers = (scene: ReturnType<typeof meet>) => {
    advance(scene.game, 0.2, scene.both);
    return scene.ada.entity.hint === Hint.warm;
  };
  const near = meet();
  chill(near.bora.entity, HEAT.takeoff + 1);
  assert.ok(!offers(near), 'warm enough for a take-off');
  chill(near.bora.entity);
  assert.ok(offers(near));
  near.ada.entity.energy = 5;
  assert.ok(!offers(near), 'whoever is exhausted has to eat first');

  const far = meet({ distance: 12 });
  chill(far.bora.entity);
  assert.ok(!offers(far));

  const flying = meet();
  placeInAir(flying.bora.entity, flying.ada.entity.body.x + 2, flying.ada.entity.body.y + 2, 900);
  chill(flying.bora.entity, HEAT.takeoff - 1);
  assert.ok(!offers(flying));

  const strangers = meet();
  strangers.game.message(strangers.bora.client, { t: 'party', do: 'leave' });
  chill(strangers.bora.entity);
  assert.ok(!offers(strangers));
});

test('work that has begun is not interrupted, and the next press warms the friend', () => {
  const { game, ada, bora, both } = meet();
  const flower = game.world.flowers.find(({ species }) => game.flora.bloom[species]! > 0.5)!;
  Object.assign(ada.entity, { nectar: 0, pollen: 0 });
  const refill = () => {
    game.flora.nectar[flower.id] = 1;
    game.flora.pollen[flower.id] = 1;
  };
  refill();
  standOnFlower(ada.entity, flower);
  const sitBeside = () => Object.assign(bora.entity.body, ada.entity.body, { x: ada.entity.body.x + 1 });
  sitBeside();
  ada.input.btn = Button.use;
  advance(game, 0.3, both);
  const { hint } = ada.entity;
  assert.ok(hint === Hint.nectar || hint === Hint.pollen);
  chill(bora.entity);
  refill();
  sitBeside();
  advance(game, 0.5, both);
  assert.equal(ada.entity.hint, hint);
  assert.ok(!ada.entity.mustRelease);
  ada.input.btn = 0;
  sitBeside();
  advance(game, 0.2, both);
  assert.equal(ada.entity.hint, Hint.warm);
});

test('two are faster than one, and a winter coat warms twice as fast', () => {
  const alone = meet();
  chill(alone.bora.entity);
  alone.bora.input.btn = Button.warm;
  const byItself = advance(alone.game, 15, alone.both, () => alone.bora.entity.heat >= WARMTH.until);

  const helped = meet();
  chill(helped.bora.entity);
  const byFriend = warmUp(helped);

  const together = meet();
  chill(together.bora.entity);
  together.bora.input.btn = Button.warm;
  const byBoth = warmUp(together);

  const coat = meet();
  chill(coat.bora.entity);
  coat.ada.entity.perks = ['warm'];
  const byCoat = warmUp(coat);

  const times = [byItself, byFriend, byBoth, byCoat].map((seconds) => seconds.toFixed(1)).join(', ');
  assert.ok(byFriend < byItself, times);
  assert.ok(byBoth < byFriend * 0.6, times);
  assert.ok(byCoat < byFriend * 0.6, times);
});

test('warmth lasts longer after that, and side by side', () => {
  /** How much colder Bora gets in half a minute. */
  const cooling = (prepare: (scene: ReturnType<typeof meet>) => void, distance: number) => {
    const scene = meet({ distance });
    prepare(scene);
    scene.bora.entity.heat = 34;
    advance(scene.game, 30, scene.both);
    return 34 - scene.bora.entity.heat;
  };
  const alone = cooling(() => {}, 30);
  const beside = cooling(() => {}, 3);
  const warmed = cooling(({ game, bora }) => {
    bora.entity.cosyUntil = game.time + WARMTH.cosy;
  }, 30);
  assert.ok(alone > 3, `${alone}`);
  assert.ok(beside < alone / 1.8, `${beside} of ${alone}`);
  assert.ok(warmed < alone / 1.8, `${warmed} of ${alone}`);

  const scene = meet();
  chill(scene.bora.entity);
  warmUp(scene);
  for (const { entity } of scene.both) assert.ok(entity.cosyUntil > scene.game.time + WARMTH.cosy - 2);
});

test('wet wings dry as well', () => {
  const scene = meet();
  chill(scene.bora.entity);
  scene.bora.entity.wet = 0.4;
  warmUp(scene);
  assert.ok(scene.bora.entity.wet < 0.25, `${scene.bora.entity.wet}`);
});

test('it ties a bond, but not again and again', () => {
  const scene = meet();
  const { game, ada, bora } = scene;
  const points = () => {
    game.bonds.save();
    return game.store.bonds.get([ada.account, bora.account].sort() as [string, string])?.points ?? 0;
  };
  const before = points();
  for (let round = 0; round < 3; round++) {
    chill(bora.entity);
    warmUp(scene);
  }
  const gained = points() - before;
  assert.ok(gained >= BOND_POINTS.warmth && gained < BOND_POINTS.warmth * 2, `${gained}`);
});

test('the list of the party shows who is cold', () => {
  const { game, ada, bora, both } = meet({ distance: 30 });
  const coldOf = () => ada.lastMessage('mates').l.find(([n]: number[]) => n === 2)[6];
  assert.equal(coldOf(), undefined);
  chill(bora.entity);
  advance(game, 1.1, both);
  assert.equal(coldOf(), 1);
});

test('hornets warm each other too', () => {
  const scene = meet({ kind: Kind.hornet });
  chill(scene.bora.entity);
  advance(scene.game, 0.2, scene.both);
  assert.equal(scene.ada.entity.hint, Hint.warm);
  assert.ok(warmUp(scene) < 6);
});

test('the friend who warms gets warm as well, and pays for it', () => {
  const scene = meet();
  const { ada, bora } = scene;
  for (const { entity } of [ada, bora]) chill(entity);
  const { energy } = ada.entity;
  const seconds = warmUp(scene);
  assert.ok(ada.entity.heat > HEAT.takeoff, `${ada.entity.heat}`);
  const paid = energy - ada.entity.energy;
  assert.ok(paid > 0.4 * seconds && paid < 1.2 * seconds + 0.5, `${paid} in ${seconds} s`);
});
