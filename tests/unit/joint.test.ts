// Tasks for two: how the two are asked, how the first six are finished together, and what happens when one of them leaves.
// The others are in joint-work.test.ts and contests.test.ts.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Entity } from '../../server/entity.ts';
import { Act, Hint, Mode } from '../../shared/actions.ts';
import { BOND_POINTS } from '../../shared/bond.ts';
import { Cell, neighbors } from '../../shared/comb.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { CLUSTER, DECOY, FIND, HARVEST, HORNET_JOINT_TASKS, JOINT, MOUTH } from '../../shared/joint.ts';
import { RINGS, ringAt } from '../../shared/rings.ts';
import {
  answer,
  askFor,
  begin,
  care,
  caring,
  drinkFrom,
  findFlowers,
  listFor,
  MEADOW,
  partsOf,
  playSideBySide,
  playUntilDone,
  shareScreen,
  startCouple,
} from './couple.ts';
import { advance, cellInFront, faceTowards, MIDDLE_CELL, Player, placeInAir } from './helpers.ts';

/** Two cells of the comb whose bees stand face to face within reach of each other. */
const FACE_TO_FACE = [MIDDLE_CELL, MIDDLE_CELL + 3] as const;

// ---- the question ----

test('two members who play side by side are asked, and both have to agree', () => {
  const couple = startCouple();
  const { ada, bora } = couple;
  playSideBySide(couple, 50);
  assert.equal(ada.lastMessage('joint'), undefined, 'not at once');
  playSideBySide(couple, 15);
  const [first, second] = [ada.lastMessage('joint'), bora.lastMessage('joint')];
  assert.deepEqual([first.k, first.by, first.s], ['relay', 'Bora', JOINT.answer], 'the first task is the relay race');
  assert.deepEqual([second.k, second.by, second.id], ['relay', 'Ada', ada.entity.id]);
  answer(couple, ada, 'yes');
  playSideBySide(couple, 1);
  assert.equal(ada.entity.duty!.k, 'visit', 'one is not enough');
  assert.equal(bora.lastMessage('jointnews').k, 'ready');
  answer(couple, bora, 'yes');
  assert.deepEqual([ada.entity.duty!.k, bora.entity.duty!.k], ['relay', 'relay']);
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['fly', 'wait']);
});

test('whoever says no, or nothing, is left in peace for a while', () => {
  const couple = startCouple();
  const { ada, bora } = couple;
  playSideBySide(couple, 65);
  answer(couple, bora, 'no');
  playSideBySide(couple, 1);
  assert.deepEqual([ada.lastMessage('jointnews').k, ada.lastMessage('jointnews').by], ['declined', 'Bora']);
  assert.equal(ada.entity.duty!.k, 'visit');
  playSideBySide(couple, 300);
  assert.equal(ada.messages('joint').length, 1);
  playSideBySide(couple, 70);
  assert.equal(ada.messages('joint').length, 2);
  // nobody answers this time
  playSideBySide(couple, 600);
  assert.equal(ada.messages('joint').length, 2, 'the second time the pause is longer');
});

test('nobody is asked who is apart, has open lessons or is not at the keys', () => {
  const apart = startCouple();
  playSideBySide(apart, 120, { distance: 400 });
  assert.equal(apart.ada.lastMessage('joint'), undefined);

  const beginner = startCouple();
  beginner.bora.entity.owner!.profile.meta.taught = 0;
  playSideBySide(beginner, 120);
  assert.equal(beginner.ada.lastMessage('joint'), undefined);

  const absent = startCouple();
  playSideBySide(absent, 120, { active: [absent.ada] });
  assert.equal(absent.ada.lastMessage('joint'), undefined);
});

test('a player can ask as well, from anywhere, if the other one has time', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  playSideBySide(couple, 2);
  bora.entity.duty = { ...bora.entity.duty!, who: 77, ttl: 30 };
  askFor(couple, ada, bora);
  bora.entity.duty = { k: 'visit', goal: 1, n: 0, job: 'forager', step: 99, zone: 4 };
  playSideBySide(couple, 1);
  assert.equal(ada.lastMessage('jointnews').k, 'busy');
  // far apart is near enough: the way to each other belongs to the task
  playSideBySide(couple, 1, { distance: 400 });
  askFor(couple, ada, bora);
  playSideBySide(couple, 1, { distance: 400 });
  assert.equal(ada.lastMessage('jointnews').k, 'asked');
  assert.equal(ada.lastMessage('joint'), undefined, 'whoever asks does not have to answer');
  assert.equal(bora.lastMessage('joint').by, 'Ada');
  askFor(couple, ada, bora, 'mouth');
  playSideBySide(couple, 1);
  assert.equal(bora.messages('joint').length, 1, 'one question at a time');
  assert.equal(ada.lastMessage('jointnews').k, 'wait');
  answer(couple, bora, 'yes');
  assert.equal(ada.entity.duty!.k, 'relay');
  const stranger = new Player(game).join({ name: 'Cem' });
  game.message(stranger.client, { t: 'joint', do: 'ask', id: bora.entity.id });
  assert.equal(stranger.lastMessage('jointnews'), undefined, 'only within the party');
});

// ---- the list ----

test('the list names every task, and what is missing for those that have to wait', () => {
  const couple = startCouple({ wild: false });
  const { game, ada, bora } = couple;
  const missing = () => Object.fromEntries(listFor(couple, ada).l);
  const mantis = game.wild.spawn(Kind.mantis, 1, true)!;
  ada.entity.site = { x: 300, z: -500, sp: 1, q: 9 };
  assert.deepEqual(listFor(couple, ada).l, [
    ['relay', ''],
    ['mouth', ''],
    ['find', ''],
    ['carry', ''],
    ['lantern', 'light'],
    ['convoy', ''],
    ['duet', ''],
    ['decoy', ''],
    ['cluster', 'warm'],
    ['harvest', ''],
    ['ringrace', ''],
    ['pollenrace', ''],
    ['tag', ''],
  ]);
  assert.equal(listFor(couple, ada).id, bora.entity.id);
  assert.equal(listFor(couple, ada).w, undefined, 'nothing is in the way');

  const { rain, night, temp } = game.sky;
  const wait = 'rain';
  game.sky.rain = 0.9;
  const inTheRain = Object.entries(missing());
  for (const [k, reason] of inTheRain) assert.equal(reason, k === 'cluster' ? '' : wait, k);
  Object.assign(game.sky, { rain, night: 0.7 });
  assert.equal(missing().mouth, 'dark');
  assert.equal(missing().relay, '', 'a race needs no flowers, so the evening is good enough');
  assert.equal(missing().lantern, '', 'the firefly comes when it gets dark');
  game.sky.night = 0.95;
  assert.deepEqual([missing().relay, missing().convoy, missing().duet, missing().lantern], ['dark', 'dark', '', '']);
  Object.assign(game.sky, { night, temp: 9 });
  assert.deepEqual([missing().harvest, missing().convoy, missing().tag], ['cold', 'cold', '']);
  game.sky.temp = 6;
  assert.equal(missing().duet, 'cold');
  game.sky.temp = temp;
  const open = [...game.world.open];
  game.world.open.fill(false);
  assert.equal(missing().harvest, 'flowers');
  game.world.open.splice(0, open.length, ...open);
  ada.entity.site = null;
  assert.equal(missing().find, 'place', 'nobody knows flowers worth a dance');
  game.wild.remove(mantis);
  assert.equal(missing().decoy, 'animal');
});

test('the list says why nothing can begin, and whether that is because of the other one', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  const reason = () => {
    const { w, o } = listFor(couple, ada);
    return [w, o];
  };
  assert.deepEqual(reason(), [undefined, undefined]);
  const plain = { k: 'visit', goal: 1, n: 0, job: 'forager', step: 99, zone: 4 } as const;
  bora.entity.duty = { ...plain, ttl: 40 };
  assert.deepEqual(reason(), ['busy', 1], 'the other one has an urgent call');
  ada.entity.duty = { ...plain, ttl: 40 };
  assert.deepEqual(reason(), ['busy', undefined], 'the own reason comes first');
  ada.entity.duty = { ...plain };
  bora.entity.duty = { k: 'exit', goal: 1, n: 0, job: '', step: 1, left: [2, 3] };
  assert.deepEqual(reason(), ['new', 1], 'somebody who has not left the hive yet');
  bora.entity.duty = { ...plain };
  begin(couple, 'relay');
  assert.deepEqual(reason(), ['going', undefined]);
  game.joints.leave(ada.entity);

  const alone = new Player(game).join({ name: 'Cem' });
  assert.deepEqual(listFor(couple, alone), { t: 'joints', id: 0, l: [] });
});

test('at one screen a chosen task begins at once, otherwise the other one is asked for it', () => {
  const apart = startCouple();
  playSideBySide(apart, 1, { distance: 400 });
  askFor(apart, apart.ada, apart.bora, 'mouth');
  advance(apart.game, 0.2, apart.both);
  assert.equal(apart.bora.lastMessage('joint').k, 'mouth');
  assert.equal(apart.ada.entity.duty!.k, 'visit');
  // the other one chooses the same: that is a yes
  askFor(apart, apart.bora, apart.ada, 'mouth');
  assert.deepEqual([apart.ada.entity.duty!.k, apart.bora.entity.duty!.k], ['mouth', 'mouth']);

  const counter = startCouple();
  playSideBySide(counter, 1);
  askFor(counter, counter.ada, counter.bora, 'mouth');
  // somebody who would rather do something else asks back
  askFor(counter, counter.bora, counter.ada, 'harvest');
  advance(counter.game, 0.2, counter.both);
  assert.deepEqual([counter.ada.lastMessage('joint').k, counter.ada.lastMessage('joint').by], ['harvest', 'Bora']);
  answer(counter, counter.ada, 'yes');
  assert.equal(counter.bora.entity.duty!.k, 'harvest');

  const couch = startCouple();
  shareScreen(couch);
  assert.equal(listFor(couch, couch.ada).s, 1);
  askFor(couch, couch.bora, couch.ada, 'harvest');
  advance(couch.game, 0.2, couch.both);
  assert.deepEqual([couch.ada.entity.duty!.k, couch.bora.entity.duty!.k], ['harvest', 'harvest']);
  assert.equal(couch.ada.lastMessage('joint'), undefined, 'two who sit side by side ask each other');
  couch.game.joints.leave(couch.ada.entity);

  askFor(couch, couch.ada, couch.bora, 'cluster');
  advance(couch.game, 0.2, couch.both);
  assert.equal(couch.ada.lastMessage('jointnews').k, 'impossible', 'it is a warm day');
  assert.equal(couch.ada.entity.duty!.k, 'visit');
});

test('whoever leaves the choice to the game gets something else every time', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  shareScreen(couple);
  const chosen: string[] = [];
  for (let round = 0; round < 6; round++) {
    askFor(couple, ada, bora);
    chosen.push(ada.entity.duty!.k);
    game.joints.leave(ada.entity);
  }
  assert.equal(chosen[0], 'relay', 'the first one is the relay race');
  for (let index = 1; index < chosen.length; index++) assert.notEqual(chosen[index], chosen[index - 1]);
});

test('two beginners can do something together after their first flight, and the lessons go on afterwards', () => {
  const couple = startCouple();
  const { game, both, ada, bora } = couple;
  shareScreen(couple);
  for (const { entity } of both) entity.owner!.profile.meta.taught = 0;
  ada.entity.duty = { k: 'orient', goal: 4, n: 1, job: 'forager', step: 2, left: [3, 4, 5, 6, 7] };
  bora.entity.duty = { k: 'sip', goal: 2, n: 0, job: 'forager', step: 3, left: [4, 5, 6, 7] };
  assert.equal(listFor(couple, ada).w, undefined);
  askFor(couple, ada, bora, 'relay');
  assert.deepEqual([ada.entity.duty!.k, bora.entity.duty!.k], ['relay', 'relay']);
  game.joints.leave(bora.entity);
  assert.deepEqual([ada.entity.duty!.k, ada.entity.duty!.n, ada.entity.duty!.step], ['orient', 1, 2]);
  assert.deepEqual([bora.entity.duty!.k, bora.entity.duty!.step], ['sip', 3]);
});

// ---- the first six tasks ----

test('relay race: the rings are flown in turn, and the best time belongs to both', () => {
  const couple = startCouple();
  const { game, both } = couple;
  begin(couple, 'relay');
  const course = both[0].entity.duty!.course!;
  const fly = (_second: number, tick: number) => {
    // one ring in two seconds
    if (tick % 60 !== 30) return;
    const ring = Math.round(both[0].entity.duty!.n);
    const [x, y, z] = ringAt(game.world, 'race', ring, course);
    const [flier, other] = ring % 2 ? [both[1], both[0]] : both;
    // whoever is not on turn is in the ring as well, which does not help
    placeInAir(other.entity, x, y, z);
    advance(game, 0.1, both);
    assert.equal(Math.round(both[0].entity.duty!.n), ring);
    placeInAir(other.entity, x + 300, y, z);
    placeInAir(flier.entity, x, y, z);
    both.map(({ entity }) => care(entity));
  };
  playUntilDone(couple, 'relay', fly);
  const { ms, best } = both[0].lastMessage('raced');
  assert.ok(ms > 9000 && ms < 12000, `${ms}`);
  assert.equal(best, 0);
  assert.equal(game.bonds.infoOf(both[0].account, both[1].account).relay, ms);
  assert.deepEqual(partsOf(both[1], 'relay').slice(0, 3), ['wait', 'fly', 'wait']);
  assert.equal(RINGS.relay, 6);
});

test('relay race: when the time is over it begins again', () => {
  const couple = startCouple();
  const { game, both } = couple;
  begin(couple, 'relay');
  const [x, y, z] = ringAt(game.world, 'race', 0, both[0].entity.duty!.course);
  placeInAir(both[0].entity, x, y, z);
  advance(game, 0.2, both);
  assert.equal(both[1].entity.duty!.n, 1);
  assert.ok(both[1].lastMessage('duty').ttl > 40);
  advance(game, 47, both, () => void both.map(({ entity }) => care(entity)));
  assert.ok(both[1].lastMessage('late'));
  assert.equal(both[1].entity.duty!.n, 0);
  assert.equal(both[1].lastMessage('duty').ttl, undefined);
});

test('from mouth to mouth: one brings nectar, the other one stores it', () => {
  const couple = startCouple();
  const { game, both } = couple;
  const [ada, bora] = both;
  begin(couple, 'mouth');
  const flowers = findFlowers(game);
  let isOnComb = false;
  let nectarBefore = 0;
  playUntilDone(couple, 'mouth', (_second, tick) => {
    const { part } = ada.entity.duty!;
    both.map(({ entity }) => care(entity));
    if (part === 'drink') {
      drinkFrom(game, ada, flowers, tick);
      placeInAir(bora.entity, MEADOW.x, MEADOW.y, MEADOW.z);
      return;
    }
    if (!isOnComb) {
      isOnComb = true;
      nectarBefore = game.colony.nectar;
      [ada, bora].forEach(({ entity }, index) => {
        game.stand(entity, game.world.cell(FACE_TO_FACE[index]!));
      });
      const cell = cellInFront(game, bora.entity);
      for (const free of [cell, ...neighbors(cell)]) game.colony.set(free, Cell.clean, 0);
    }
    for (const player of both) {
      const { part: own } = player.entity.duty!;
      player.input.btn = own === 'give' || own === 'store' ? Button.use : 0;
      if (own === 'give') faceTowards(player.entity, bora.entity);
    }
  });
  assert.ok(game.colony.nectar > nectarBefore || game.colony.honey > 0);
  const giver = partsOf(ada, 'mouth');
  assert.deepEqual([giver[0], giver.at(-2), giver.at(-1)], ['drink', 'give', 'stay']);
  assert.deepEqual(partsOf(bora, 'mouth').slice(-2), ['take', 'store']);
  assert.ok(MOUTH.portion <= MOUTH.crop, 'the giver has enough');
});

test('from mouth to mouth: whoever waits with nectar for the other one does not empty it into a cell', () => {
  const couple = startCouple();
  const { game, both } = couple;
  const [ada, bora] = both;
  const play = (seconds: number) => advance(game, seconds, both, () => caring(couple));
  begin(couple, 'mouth');
  placeInAir(bora.entity, MEADOW.x, MEADOW.y, MEADOW.z);
  const [cell] = FACE_TO_FACE;
  game.stand(ada.entity, game.world.cell(cell));
  for (const free of [cell, ...neighbors(cell)]) game.colony.set(free, Cell.clean, 0);
  ada.entity.nectar = MOUTH.crop + 0.1;
  play(1.5);
  assert.equal(ada.entity.duty!.part, 'await');
  ada.input.btn = Button.use;
  play(2);
  assert.equal(ada.entity.nectar, MOUTH.crop + 0.1, 'the key has done nothing');
  game.stand(bora.entity, game.world.cell(FACE_TO_FACE[1]));
  ada.input.btn = 0;
  play(0.3);
  assert.deepEqual([ada.entity.duty!.part, ada.entity.hint], ['give', Hint.give]);
});

test('found by a dance: one dances, the other one watches, and both harvest there', () => {
  const couple = startCouple();
  const { game, both } = couple;
  // the second one knows the flowers, so the second one dances
  const [watcher, dancer] = both;
  const flowers = findFlowers(game);
  const place = flowers[0]!;
  dancer.entity.site = { x: place.x, z: place.z, sp: place.species, q: 9 };
  for (const { entity } of both) placeInAir(entity, MEADOW.x, MEADOW.y, MEADOW.z);
  advance(game, 0.2, both);
  begin(couple, 'find');
  const parts = () => [watcher.entity.duty!.part, dancer.entity.duty!.part];
  assert.deepEqual(parts(), ['home', 'home']);
  game.stand(dancer.entity, game.world.cell(MIDDLE_CELL));
  advance(game, 0.2, both);
  assert.deepEqual(parts(), ['home', 'await']);
  game.stand(watcher.entity, game.world.cell(MIDDLE_CELL + 4));
  advance(game, 0.2, both);
  assert.deepEqual(parts(), ['follow', 'dance']);
  const near = flowers.filter(({ x, z }) => Math.hypot(x - place.x, z - place.z) < FIND.near - 20);
  assert.ok(near.length > 8, `${near.length} flowers`);
  let drinkTicks = 0;
  playUntilDone(couple, 'find', (_second, tick) => {
    both.map(({ entity }) => care(entity));
    if (watcher.entity.duty!.n < 1) {
      dancer.input.btn = tick > 5 && tick < 9 ? Button.dance : 0;
      return;
    }
    both.forEach((player, index) => {
      drinkFrom(game, player, near.slice(index * 4, index * 4 + 4), drinkTicks);
    });
    drinkTicks++;
  });
  assert.deepEqual(partsOf(watcher, 'find').slice(0, 4), ['home', 'follow', 'seek', 'gather']);
  assert.ok(watcher.lastMessage('dance'), 'the dance has told the place');
});

test('found by a dance: only when one of the two knows flowers', () => {
  const couple = startCouple();
  const { ada, bora } = couple;
  const isMissing = () => listFor(couple, ada).l.find(([k]) => k === 'find')![1];
  assert.equal(isMissing(), 'place');
  bora.entity.site = { x: 100, z: -300, sp: 0, q: 6 };
  assert.equal(isMissing(), '');
});

test('decoy: hits count while the animal is busy with the other one', () => {
  const couple = startCouple({ wild: false });
  const { game, both } = couple;
  const [ada, bora] = both;
  const beast = game.wild.spawn(Kind.mantis, 1, true)!;
  assert.ok(beast);
  begin(couple, 'decoy');
  const { animal } = beast;
  const stand = (player: Player, dx: number) => {
    placeInAir(player.entity, animal.body.x + dx, animal.body.y + 2, animal.body.z);
    faceTowards(player.entity, animal);
    player.input.yaw = dx > 0 ? Math.PI / 2 : -Math.PI / 2;
  };
  // alone in front of it, a hit does not count
  stand(ada, 2.4);
  placeInAir(bora.entity, animal.body.x + 90, animal.body.y + 30, animal.body.z);
  game.combat.hurt(animal, 1, ada.entity, 'sting');
  advance(game, 0.1, both);
  assert.equal(ada.entity.duty!.n, 0);
  animal.hp = animal.maxHp;
  playUntilDone(
    couple,
    'decoy',
    (_second, tick) => {
      both.map(({ entity }) => care(entity));
      // the decoy stays in front of the mantis, the other one comes for the sting
      stand(bora, -6);
      const isBusyWithBora = bora.entity.duty?.part === 'lure';
      if (isBusyWithBora) stand(ada, 2.4);
      else placeInAir(ada.entity, animal.body.x + 90, animal.body.y + 30, animal.body.z);
      ada.input.btn = isBusyWithBora && tick % 6 < 3 ? Button.attack : 0;
    },
    { risk: 3 },
  );
  assert.ok(partsOf(ada, 'decoy').includes('strike'));
  assert.ok(partsOf(bora, 'decoy').includes('lure'));
  assert.equal(DECOY.hits.mantis, 4);
});

test('cluster: both have to shiver side by side', () => {
  const couple = startCouple({ season: 3.5 });
  const { game, both } = couple;
  const [ada, bora] = both;
  for (const { entity } of both) placeInAir(entity, MEADOW.x, MEADOW.y, MEADOW.z);
  advance(game, 0.1, both);
  begin(couple, 'cluster');
  assert.equal(ada.entity.duty!.part, 'home', 'outside there is nothing to warm');
  game.stand(ada.entity, game.world.cell(MIDDLE_CELL));
  game.stand(bora.entity, game.world.cell(MIDDLE_CELL + 24));
  advance(game, 2, both, () => void both.map(({ entity }) => care(entity)));
  assert.equal(ada.entity.duty!.part, 'near');
  game.stand(bora.entity, game.world.cell(MIDDLE_CELL + 4));
  ada.input.btn = Button.warm;
  advance(game, 5, both, () => void both.map(({ entity }) => care(entity)));
  assert.equal(ada.entity.act, Act.shiver);
  assert.deepEqual([ada.entity.duty!.part, ada.entity.duty!.n], ['warm', 0], 'one alone warms nothing');
  bora.input.btn = Button.warm;
  const seconds = playUntilDone(couple, 'cluster', () => void both.map(({ entity }) => care(entity)));
  assert.ok(seconds >= CLUSTER.seconds - 1 && seconds < CLUSTER.seconds + 3, `${seconds}`);
});

test('guarded harvest: nothing counts without the guard, and the guard has to drive a robber away', () => {
  const couple = startCouple();
  const { game, both } = couple;
  const [gatherer, guard] = both;
  begin(couple, 'harvest');
  const flowers = findFlowers(game);
  placeInAir(guard.entity, MEADOW.x + 600, MEADOW.y, MEADOW.z);
  advance(game, 4, both, (elapsed) => void drinkFrom(game, gatherer, flowers, Math.round(elapsed * 30)));
  assert.ok(gatherer.entity.nectar > 0);
  assert.equal(gatherer.entity.duty!.n, 0);
  assert.deepEqual([gatherer.entity.duty!.part, guard.entity.duty!.part], ['alone', 'return']);
  let robber: Entity | undefined;
  playUntilDone(couple, 'harvest', (_second, tick) => {
    drinkFrom(game, gatherer, flowers, tick);
    care(guard.entity);
    gatherer.entity.nectar = Math.min(gatherer.entity.nectar, 0.5);
    gatherer.entity.pollen = Math.min(gatherer.entity.pollen, 0.5);
    robber ??= game.robbers.alive[0];
    const { x, y, z } = gatherer.entity.body;
    if (guard.entity.duty?.part !== 'defend' || !robber || robber.gone) {
      guard.input.btn = 0;
      placeInAir(guard.entity, x + 12, y + 8, z);
      return;
    }
    assert.equal(gatherer.entity.duty!.n, HARVEST.units / 2, 'until the robber is gone nothing is gathered');
    placeInAir(guard.entity, robber.body.x + 2, robber.body.y, robber.body.z);
    faceTowards(guard.entity, robber);
    guard.input.yaw = Math.PI / 2;
    guard.input.btn = tick % 6 < 3 ? Button.attack : 0;
  });
  assert.ok(robber, 'a robber has come');
  // it has to return when the fight has led it away from the one it protects
  assert.deepEqual(partsOf(guard, 'harvest', 'return'), ['guard', 'defend', 'guard']);
  assert.ok(partsOf(gatherer, 'harvest').includes('hide'));
  advance(game, 30, both, () => void both.map(({ entity }) => care(entity)));
  assert.equal(game.robbers.alive.length, 0, 'it flies away and does not come back');
});

// ---- hornets ----

test('hornets have tasks for two of their own, and every one of them pays points', () => {
  const couple = startCouple({ hornets: false }, Kind.hornet);
  const { game, ada } = couple;
  const { l, a } = listFor(couple, ada);
  assert.deepEqual(
    l.map(([k]) => k),
    HORNET_JOINT_TASKS,
  );
  assert.equal(a, undefined, 'the adventures are stories of bees');
  for (const k of HORNET_JOINT_TASKS) {
    if (k === 'decoy') game.wild.spawn(Kind.dragonfly, 6, true);
    begin(couple, k);
    assert.equal(ada.entity.duty!.job, 'guard');
    game.joints.leave(ada.entity);
  }
});

// ---- the end before the end ----

test('whoever skips the task ends it for both, and the work from before goes on', () => {
  const couple = startCouple();
  const { game, both } = couple;
  const [ada, bora] = both;
  ada.entity.duty = { k: 'flowers', goal: 5, n: 2, job: 'forager', step: 99 };
  begin(couple, 'relay');
  // work of the interrupted task still counts
  game.count(ada.entity, 'flowers', 1);
  game.message(ada.client, { t: 'skip' });
  assert.deepEqual([ada.entity.duty!.k, ada.entity.duty!.n], ['flowers', 3]);
  assert.equal(bora.entity.duty!.k, 'visit');
  advance(game, 0.2, both);
  assert.deepEqual([bora.lastMessage('jointnews').k, bora.lastMessage('jointnews').by], ['left', 'Ada']);
  assert.equal(ada.lastMessage('jointnews'), undefined);
  assert.equal(game.bonds.infoOf(ada.account, bora.account).tasks, 0);
});

test('a short loss of the connection does not end the task, a long one does', () => {
  const couple = startCouple();
  const { game, both } = couple;
  const [ada, bora] = both;
  begin(couple, 'relay');
  const [x, y, z] = ringAt(game.world, 'race', 0, ada.entity.duty!.course);
  placeInAir(ada.entity, x, y, z);
  advance(game, 0.2, both);
  const { token } = bora;
  game.stand(bora.entity, game.world.cell(MIDDLE_CELL));
  advance(game, 0.2, both);
  bora.leave();
  advance(game, 5, [ada], () => void care(ada.entity));
  assert.equal(ada.entity.duty!.k, 'relay');
  const back = new Player(game).join({ token, name: 'Bora' });
  advance(game, 2, [ada, back], () => void [ada, back].map(({ entity }) => care(entity)));
  assert.deepEqual([back.entity.duty!.k, back.entity.duty!.n, back.entity.duty!.part], ['relay', 1, 'fly']);
  assert.equal(ada.entity.duty!.mate, back.entity.id);
  assert.equal(back.entity.duty!.back!.k, 'visit');

  back.leave();
  advance(game, 20, [ada], () => void care(ada.entity));
  assert.equal(ada.entity.duty!.k, 'visit');
  assert.equal(ada.lastMessage('jointnews').k, 'gone');
  const later = new Player(game).join({ token, name: 'Bora' });
  assert.equal(later.entity.duty!.k, 'visit', 'the stored life has no task without the other one');
});

test('a death, another party and seven minutes end the task as well', () => {
  const death = startCouple();
  begin(death, 'relay');
  death.game.die(death.bora.entity, null);
  advance(death.game, 2, death.both);
  assert.equal(death.ada.entity.duty!.k, 'visit');

  const split = startCouple();
  begin(split, 'relay');
  split.game.message(split.bora.client, { t: 'party', do: 'leave' });
  advance(split.game, 2, split.both);
  assert.deepEqual([split.ada.entity.duty!.k, split.bora.entity.duty!.k], ['visit', 'visit']);

  const late = startCouple();
  begin(late, 'harvest');
  playSideBySide(late, JOINT.limit + 3);
  assert.equal(late.ada.entity.duty!.k, 'visit');
  assert.equal(late.ada.lastMessage('jointnews').k, 'over');
});

test('a task for two strengthens the bond more than any other minute', () => {
  const couple = startCouple();
  const { game, both } = couple;
  begin(couple, 'relay');
  const before = game.bonds.infoOf(both[0].account, both[1].account).points;
  game.joints.onDeed(both[0].entity, 'none', 0);
  (game.joints as any).complete((game.joints as any).running[0]);
  assert.equal(game.bonds.infoOf(both[0].account, both[1].account).points, before + BOND_POINTS.task);
  assert.ok(both.every(({ entity }) => entity.body.mode !== Mode.dead));
});
