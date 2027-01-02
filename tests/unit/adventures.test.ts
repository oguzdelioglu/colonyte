// The adventures: every chapter from start to finish, how the story goes on, and what both keep from it.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Entity } from '../../server/entity.ts';
import { eraseAccount } from '../../server/game/erase.ts';
import { findLostBee } from '../../server/game/lost-bee.ts';
import { ROOM } from '../../server/game/open-air.ts';
import { layTrail } from '../../server/joint/trail.ts';
import { lineageOf } from '../../server/lineage.ts';
import { Act, Hint, Mode } from '../../shared/actions.ts';
import {
  ADVENTURE_NAMES,
  ADVENTURE_POINTS,
  ADVENTURES,
  type Adventure,
  adventureOf,
  CHAPTERS,
  chapterOf,
  flowerOf,
  type Tale,
} from '../../shared/adventures.ts';
import { BOND_POINTS } from '../../shared/bond.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { hollowsOf } from '../../shared/hollows.ts';
import { CARE, CONVOY, FIND, STORY_TASKS, TRAIL, WAKE } from '../../shared/joint.ts';
import { LOOKS, styleOf } from '../../shared/lineage.ts';
import { loadHandle, RINGS, ringAt, STORY_COURSES } from '../../shared/rings.ts';
import { Hit, Surface } from '../../shared/world.ts';
import {
  answer,
  askFor,
  askForTale,
  beginChapter,
  type Couple,
  caring,
  drinkFrom,
  findFlowers,
  flyTo,
  listFor,
  MEADOW,
  type Place,
  partsOf,
  playUntilDone,
  shareScreen,
  standOn,
  startCouple,
  stop,
} from './couple.ts';
import { advance, createGame, MIDDLE_CELL, type Player, placeInAir } from './helpers.ts';
import {
  carryTogether,
  flyInTurn,
  gatherByLight,
  harvestUnderGuard,
  leadTheYoung,
  meetForConvoy,
  playBeats,
  standInEntrance,
  stingFromBehind,
} from './joint-players.ts';

const SISTER = { trail: ['sister', 0], decoy: ['sister', 1], care: ['sister', 2], convoy: ['sister', 3] } as const;
const WINTER = { harvest: ['winter', 0], carry: ['winter', 1], wake: ['winter', 2], lantern: ['winter', 3] } as const;
const HOME = { relay: ['home', 0], carry: ['home', 1], duet: ['home', 2], convoy: ['home', 3] } as const;

const lostBeesOf = ({ game }: Couple) => game.entities.filter(({ bot }) => bot?.role === 'lost');
const followersOf = ({ game }: Couple) => game.entities.filter(({ isGuest }) => isGuest);
const eventsOf = (player: Player) => player.messages('jointevent').map(({ e }) => e);

/** Both hover in the open, ready for anything. */
function inTheOpen(couple: Couple) {
  couple.both.forEach(({ entity }, index) => {
    placeInAir(entity, MEADOW.x + index * 20, MEADOW.y, MEADOW.z);
  });
  advance(couple.game, 0.2, couple.both, () => caring(couple));
}

/** Both stand on the comb, near each other. */
function standOnComb(couple: Couple) {
  const { game, both } = couple;
  both.forEach(({ entity }, index) => {
    game.stand(entity, game.world.cell(MIDDLE_CELL + index * 4));
  });
  advance(game, 0.3, both, () => caring(couple));
}

// ---- the lost sister ----

test('the lost sister 1: one dances the place, and both follow traces of her scent', () => {
  const couple = startCouple();
  const { ada, bora, both } = couple;
  assert.ok(both.every(({ entity }) => !entity.site));
  beginChapter(couple, SISTER.trail);
  assert.ok(ada.entity.site, 'nobody has to know a place before');
  standOnComb(couple);
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['dance', 'follow']);
  playUntilDone(couple, 'trail', (_second, tick) => {
    caring(couple);
    for (const player of both) {
      const { part, at } = player.entity.duty!;
      stop(player);
      if (part === 'dance' && tick > 5 && tick < 9) player.input.btn = Button.dance;
      if (part === 'seek') placeInAir(player.entity, at![0], at![1] + 10, at![2]);
      if (part === 'sniff') flyTo(player, [at![0], at![1], at![2]]);
    }
  });
  assert.deepEqual(partsOf(bora, 'trail').slice(0, 3), ['follow', 'seek', 'sniff']);
  const found = ada.messages('jointevent').filter(({ e }) => e === 'found');
  assert.equal(found.length, 2 * TRAIL.traces);
  for (const { entity } of both) {
    const own = found.filter(({ id }) => id === entity.id);
    assert.deepEqual(
      own.map(({ n }) => n),
      [1, 2, 3],
    );
  }
});

test('the lost sister 1: every trace floats in a free place above the ground and the water', () => {
  const { world } = createGame();
  const around = new Hit();
  const sites = world.flowers.filter(({ id }) => id % 7 === 0);
  for (const { id, x, z } of sites) {
    for (const [traceX, traceY, traceZ] of layTrail(world, { x, z }, id)) {
      const place = `${id}: ${[traceX, traceY, traceZ].map(Math.round)}`;
      assert.ok(world.nearest(traceX, traceY, traceZ, around).d >= ROOM, `no room at ${place}`);
      assert.ok(traceY > world.water(traceX, traceZ) + 10, `in the water at ${place}`);
      assert.ok(Math.hypot(traceX - x, traceZ - z) < FIND.near, `too far from the flowers at ${place}`);
    }
  }
});

test('the lost sister 1: a trace has to be smelled for a moment', () => {
  const couple = startCouple();
  const { game, ada, both } = couple;
  beginChapter(couple, SISTER.trail);
  const { joint } = (game.joints as any).running[0];
  joint.n = 1;
  joint.place = { x: MEADOW.x, z: MEADOW.z };
  for (const { entity } of both) placeInAir(entity, MEADOW.x, MEADOW.y, MEADOW.z);
  advance(game, 1.2, both, () => caring(couple));
  assert.equal(ada.entity.duty!.part, 'sniff');
  const [x, y, z] = ada.entity.duty!.at!;
  const hover = (seconds: number) =>
    advance(game, seconds, both, () => {
      caring(couple);
      placeInAir(ada.entity, x, y, z);
    });
  hover(TRAIL.sniff - 0.3);
  assert.equal(eventsOf(ada).length, 0);
  placeInAir(ada.entity, x, y + 60, z);
  advance(game, 0.2, both);
  hover(TRAIL.sniff - 0.3);
  assert.equal(eventsOf(ada).length, 0, 'whoever leaves begins again');
  hover(0.6);
  assert.deepEqual(eventsOf(ada), ['found']);
});

test('the lost sister 2: when there is no animal, a mantis comes to one of the fields', () => {
  const couple = startCouple({ wild: false });
  inTheOpen(couple);
  const { game, ada, bora } = couple;
  assert.ok(listFor(couple, ada).l.some(([k, missing]) => k === 'decoy' && missing === 'animal'));
  beginChapter(couple, SISTER.decoy);
  const animal = game.byId.get(ada.entity.duty!.foe![0])!;
  assert.equal(animal.kind, Kind.mantis);
  playUntilDone(couple, 'decoy', stingFromBehind(couple), { risk: 3 });
  assert.ok(partsOf(ada, 'decoy').includes('strike'));
  assert.ok(partsOf(bora, 'decoy').includes('lure'));
});

test('the lost sister 3: one feeds her, the other one warms her, and she is well again', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  inTheOpen(couple);
  beginChapter(couple, SISTER.care);
  const [lost] = lostBeesOf(couple);
  assert.ok(lost);
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['drink', 'drink']);
  const flowers = findFlowers(game);
  const places = () =>
    both.forEach((player, index) => {
      const { x, y, z } = lost.body;
      standOn(game, player, [x + (index ? 0.6 : -0.6), y + 0.4, z + (index ? 1.6 : -1.6)]);
    });
  let hasCome = false;
  playUntilDone(couple, 'care', (_second, tick) => {
    caring(couple);
    if (ada.entity.duty!.part === 'drink') {
      drinkFrom(game, ada, flowers, tick);
      return;
    }
    assert.equal(lost.act === Act.sleep || lost.act === Act.feed, true, `${lost.act}`);
    if (!hasCome) places();
    hasCome = true;
    ada.input.btn = ada.entity.duty!.part === 'feed' ? Button.use : 0;
    bora.input.btn = bora.entity.duty!.part === 'warm' ? Button.warm : 0;
    if (ada.entity.duty!.part === 'warm') ada.input.btn = Button.warm;
  });
  assert.deepEqual(partsOf(ada, 'care').slice(0, 2), ['drink', 'feed']);
  assert.equal(partsOf(bora, 'care')[1], 'warm');
  assert.ok(CARE.portion < CARE.crop, 'the giver has enough');
  for (const player of both) stop(player);
  advance(game, 0.5, both);
  assert.equal(lost.bot!.state, 'well');
  assert.notEqual(lost.act, Act.sleep);
  assert.ok(Number.isFinite(lost.bot!.timer), 'she does not wait for ever');
});

test('the lost sister 3: she sits on the log, every couple has its own, and one that nobody looks after is gone', () => {
  const couple = startCouple();
  const { game, both } = couple;
  beginChapter(couple, SISTER.care);
  const [lost] = lostBeesOf(couple);
  const ground = game.world.nearest(lost!.body.x, lost!.body.y, lost!.body.z, new Hit());
  assert.equal(ground.tag, Surface.wood);
  assert.ok(ground.d < 1 && ground.ny > 0.7, `on top of it: ${ground.d} ${ground.ny}`);
  assert.ok(lost!.body.y > game.world.height(lost!.body.x, lost!.body.z) + 8, 'above the grass');
  // nobody can hurt her, and the colony does not count her
  const hornet = game.spawnBot(Kind.hornet);
  const { hp } = lost!;
  game.combat.hurt(lost!, 50, hornet, 'bite');
  assert.equal(lost!.hp, hp);
  // another pair that looks for her at the same time
  const other = findLostBee(game);
  assert.notEqual(other, lost);
  assert.ok(Math.sqrt(other.distanceSquaredTo(lost!.body)) > 7, 'beside her, not in her');
  game.remove(other);
  game.joints.leave(both[0].entity);
  // the next ones who look for her find the same one
  beginChapter(couple, SISTER.care);
  assert.deepEqual(
    lostBeesOf(couple).map(({ id }) => id),
    [lost!.id],
  );
  game.joints.leave(both[0].entity);
  advance(game, 65, both, () => caring(couple));
  assert.equal(lostBeesOf(couple).length, 0);
});

test('the lost sister 4: she follows home, and rests now and then on the way', () => {
  const couple = startCouple();
  const { game, ada, both } = couple;
  inTheOpen(couple);
  beginChapter(couple, SISTER.convoy);
  const [lost] = lostBeesOf(couple);
  assert.ok(lost, 'she is there, also when the chapter before was days ago');
  advance(game, 0.3, both, () => caring(couple));
  assert.notEqual(lost.act, Act.sleep, 'and she is awake');
  meetForConvoy(couple);
  const [x, , z] = ada.entity.duty!.at!;
  assert.ok(Math.hypot(x - lost.body.x, z - lost.body.z) < 5, 'the two meet where she is');
  playUntilDone(couple, 'convoy', leadTheYoung(couple), { seconds: 150 });
  assert.deepEqual(
    eventsOf(ada),
    CONVOY.straysAfter.flatMap(() => ['strayed', 'fetched']),
  );
  assert.deepEqual(followersOf(couple), [lost]);
  advance(game, 40, both, () => caring(couple));
  assert.equal(followersOf(couple).length, 0, 'she is at home');
});

// ---- the long winter ----

test('the long winter 1: two robbers come, one after the other', () => {
  const couple = startCouple();
  const { both } = couple;
  inTheOpen(couple);
  beginChapter(couple, WINTER.harvest);
  const robbers = new Set<number>();
  const act = harvestUnderGuard(couple);
  playUntilDone(couple, 'harvest', (second, tick) => {
    act(second, tick);
    const { part, foe } = both[1].entity.duty!;
    if (part === 'defend') robbers.add(foe![0]);
  });
  assert.equal(robbers.size, 2);
  assert.deepEqual(partsOf(both[1], 'harvest', 'return'), ['guard', 'defend', 'guard', 'defend', 'guard']);
});

test('the long winter 2: the twig of the storm is carried away from the landing board', () => {
  const couple = startCouple();
  inTheOpen(couple);
  beginChapter(couple, WINTER.carry);
  playUntilDone(couple, 'carry', carryTogether(couple));
  assert.equal(partsOf(couple.ada, 'carry').at(-1), 'drop');
});

/** One player stands beside a bee on the comb, on one of its sides. */
function standBeside({ entity }: Player, { body }: Entity, side: 1 | -1) {
  const { x, y, z, nx, ny, nz, tag, ref } = body;
  Object.assign(entity.body, { mode: Mode.walk, x, y, z: z + 1.4 * side, nx, ny, nz, tag, ref });
  Object.assign(entity.body, { vx: 0, vy: 0, vz: 0, hx: 0, hy: 0, hz: -side });
}

/** Both stand beside the bee of their task. */
function standBesideNumb({ game, ada, bora }: Couple): Entity | undefined {
  const numb = game.byId.get(ada.entity.duty?.foe?.[0] ?? 0);
  if (!numb) return undefined;
  standBeside(ada, numb, -1);
  standBeside(bora, numb, 1);
  return numb;
}

test('the long winter 3: three numb bees, and each of them comes round when both have warmed it', () => {
  const couple = startCouple({ bees: 6 });
  const { ada, bora, both } = couple;
  beginChapter(couple, WINTER.wake);
  assert.equal(couple.game.winter.numb().length, WAKE.bees, 'all of them have strayed when the two come');
  standOnComb(couple);
  const seen = new Set<Entity>();
  playUntilDone(couple, 'wake', () => {
    caring(couple);
    const numb = standBesideNumb(couple);
    if (numb) seen.add(numb);
    for (const { entity, input } of both) {
      const isDue = entity.duty?.part === 'warm' && entity.hint === Hint.thaw && !entity.mustRelease;
      input.btn = isDue ? Button.use : 0;
    }
  });
  assert.equal(seen.size, WAKE.bees);
  assert.equal(eventsOf(ada).filter((e) => e === 'woken').length, WAKE.bees);
  assert.ok(partsOf(ada, 'wake').includes('watch') || partsOf(bora, 'wake').includes('watch'));
  assert.ok(
    [...seen].every(({ bot }) => !bot!.isNumb),
    'all of them are awake',
  );
});

test('the long winter 3: the warmth of one alone is not enough, and there is always a bee to be found', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  assert.equal(game.entities.filter(({ bot, isBee }) => bot && isBee).length, 0);
  beginChapter(couple, WINTER.wake);
  standOnComb(couple);
  advance(game, 1, both, () => caring(couple));
  let numb = standBesideNumb(couple);
  assert.ok(numb?.bot?.isNumb, 'the colony has one more');
  advance(game, 4, both, () => {
    caring(couple);
    numb = standBesideNumb(couple);
    const { entity, input } = ada;
    input.btn = entity.hint === Hint.thaw && !entity.mustRelease ? Button.use : 0;
  });
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['watch', 'warm']);
  assert.ok(numb!.bot!.isNumb);
  assert.equal(ada.entity.duty!.n, 0);
  ada.input.btn = 0;
  advance(game, WAKE.together, both, () => {
    caring(couple);
    standBesideNumb(couple);
  });
  assert.equal(ada.entity.duty!.part, 'warm', 'the warmth has gone again');
});

test('the long winter 3: the two may begin with any of them, and the other one is led there', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  beginChapter(couple, WINTER.wake);
  standOnComb(couple);
  const marked = () => ada.entity.duty!.foe![0];
  const first = marked();
  const chosen = game.winter.numb().find(({ id }) => id !== first)!;
  const warm = (player: Player, side: 1 | -1) => {
    standBeside(player, chosen, side);
    const { entity, input } = player;
    input.btn = entity.hint === Hint.thaw && !entity.mustRelease ? Button.use : 0;
  };
  advance(game, 4, both, () => {
    caring(couple);
    warm(bora, 1);
    return marked() === chosen.id;
  });
  assert.equal(marked(), chosen.id);
  assert.ok(chosen.bot!.isNumb, 'one alone is not enough here either');
  advance(game, 4, both, () => {
    caring(couple);
    warm(ada, -1);
    stop(bora);
  });
  assert.equal(chosen.bot!.isNumb, false);
  assert.equal(ada.entity.duty!.n, 1);
  assert.notEqual(marked(), chosen.id);
});

test('the long winter 4: the first flowers of the year, in the light of a firefly', () => {
  const couple = startCouple({ day: 0.9 });
  couple.game.sky.night = 1;
  beginChapter(couple, WINTER.lantern);
  playUntilDone(couple, 'lantern', gatherByLight(couple));
  assert.ok(eventsOf(couple.ada).includes('changed'));
});

// ---- a new home ----

test('a new home 1: the flight to the hollow tree has no clock and no record', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  inTheOpen(couple);
  beginChapter(couple, HOME.relay);
  playUntilDone(couple, 'relay', flyInTurn(couple));
  assert.equal(ada.messages('raced').length, 0);
  assert.ok(ada.messages('duty').every((duty) => duty.k !== 'relay' || duty.ttl === undefined));
  assert.equal(game.bonds.infoOf(ada.account, bora.account).relay, 0);
});

test('a new home 2: a twig lies across the hole of the tree', () => {
  const couple = startCouple();
  const { game } = couple;
  inTheOpen(couple);
  beginChapter(couple, HOME.carry);
  const [x, y, z] = couple.ada.entity.duty!.at!;
  const hole = hollowsOf(game.world)[1]!;
  assert.ok(Math.hypot(x - hole.x, y - hole.y, z - hole.z) < 9, 'its end is beside the hole');
  playUntilDone(couple, 'carry', carryTogether(couple));
});

test('a new home 3: the two call the others with their wings', () => {
  const couple = startCouple();
  beginChapter(couple, HOME.duet);
  standInEntrance(couple);
  playUntilDone(couple, 'duet', playBeats(couple));
});

test('a new home 4: six young bees move into the hollow tree', () => {
  const couple = startCouple();
  const { game, ada, both } = couple;
  inTheOpen(couple);
  const { followers } = chapterOf(HOME.convoy);
  beginChapter(couple, HOME.convoy);
  advance(game, 0.2, both, () => caring(couple));
  meetForConvoy(couple);
  playUntilDone(couple, 'convoy', leadTheYoung(couple), { seconds: 200 });
  const young = followersOf(couple);
  assert.equal(young.length, followers);
  assert.equal(eventsOf(ada).filter((e) => e === 'fetched').length, CONVOY.straysAfter.length);
  const hole = hollowsOf(game.world)[1]!;
  let nearest = Number.POSITIVE_INFINITY;
  advance(game, 30, both, () => {
    caring(couple);
    for (const { body } of young)
      nearest = Math.min(nearest, Math.hypot(body.x - hole.x, body.y - hole.y, body.z - hole.z));
    return followersOf(couple).length === 0;
  });
  assert.equal(followersOf(couple).length, 0);
  assert.ok(nearest < 6, `they have gone into the hole: ${nearest}`);
});

// ---- places ----

test('the last ring of the way to the hollow tree is in front of its hole, and the load lies across it', () => {
  const { game } = startCouple();
  const { world } = game;
  const hole = hollowsOf(world)[1]!;
  for (const [flight, course] of [
    ['relay', STORY_COURSES.relayToHollow],
    ['convoy', STORY_COURSES.convoyToHollow],
  ] as const) {
    const [x, y, z] = ringAt(world, flight, RINGS[flight]! - 1, course);
    const ahead = (x - hole.x) * hole.nx + (y - hole.y) * hole.ny + (z - hole.z) * hole.nz;
    const distance = Math.hypot(x - hole.x, y - hole.y, z - hole.z);
    assert.ok(ahead > 0.8 * distance && distance < 60, `${flight}: ${ahead} of ${distance}`);
  }
  const [left, right] = [
    loadHandle(world, 0, STORY_COURSES.loadAtHollow),
    loadHandle(world, 1, STORY_COURSES.loadAtHollow),
  ];
  const middle = left.map((value, axis) => (value + right[axis]!) / 2) as unknown as Place;
  assert.ok(Math.hypot(middle[0] - hole.x, middle[1] - hole.y, middle[2] - hole.z) < 6);
});

// ---- how a story goes on ----

/** The task of the two is done at once. */
function finishNow({ game, both }: Couple) {
  const joints = game.joints as any;
  joints.complete(joints.running[0]);
  advance(game, 0.2, both);
}

/** Plays the chapters of an adventure from where the two are to its end, without the work in them. */
function finishAdventure(couple: Couple, adventure: Adventure) {
  const { game, ada, bora } = couple;
  const next = game.bonds.talesOf(ada.entity, bora.entity)[adventure]?.[0] ?? 0;
  for (let chapter = next; chapter < CHAPTERS; chapter++) {
    inTheOpen(couple);
    beginChapter(couple, [adventure, chapter]);
    finishNow(couple);
  }
}

const taleRow = (couple: Couple, adventure: Adventure) =>
  listFor(couple, couple.ada).a!.find(([name]) => name === adventure)!;

test('an adventure is asked for by its name, and goes on with the next chapter after a moment', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  inTheOpen(couple);
  askForTale(couple, ada, bora, 'home');
  advance(game, 0.2, both);
  const question = bora.lastMessage('joint');
  assert.deepEqual([question.k, question.tale, question.by], ['relay', ['home', 0], 'Ada']);
  answer(couple, bora, 'yes');
  assert.deepEqual(ada.entity.duty!.tale, ['home', 0]);
  advance(game, 0.2, both);
  assert.deepEqual(ada.lastMessage('duty').tale, ['home', 0]);
  finishNow(couple);
  for (const player of both) assert.deepEqual(player.lastMessage('done').tale, ['home', 0]);
  assert.deepEqual(taleRow(couple, 'home').slice(1, 2), [1]);
  // both are asked whether they want to go on
  inTheOpen(couple);
  const questions = () => ada.messages('joint').length;
  const before = questions();
  advance(game, 4, both, () => caring(couple));
  assert.equal(questions(), before, 'not before they have seen what they have done');
  advance(game, 4, both, () => caring(couple));
  assert.deepEqual(ada.lastMessage('joint').tale, ['home', 1]);
  assert.deepEqual(bora.lastMessage('joint').tale, ['home', 1]);
  answer(couple, ada, 'yes');
  assert.equal(ada.entity.duty!.tale, undefined, 'the other one has to agree');
  answer(couple, bora, 'yes');
  assert.deepEqual(ada.entity.duty!.tale, ['home', 1]);
});

test('at one screen the yes of one is enough', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  shareScreen(couple);
  inTheOpen(couple);
  askForTale(couple, ada, bora, 'sister');
  assert.deepEqual(bora.entity.duty!.tale, ['sister', 0], 'it begins at once');
  finishNow(couple);
  inTheOpen(couple);
  advance(game, 8, both, () => caring(couple));
  assert.deepEqual(ada.lastMessage('joint').tale, ['sister', 1]);
  answer(couple, ada, 'yes');
  assert.deepEqual(bora.entity.duty!.tale, ['sister', 1]);
});

test('whoever does not want to go on is not asked about adventures again, and the two can go on whenever they like', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  inTheOpen(couple);
  beginChapter(couple, ['home', 0]);
  finishNow(couple);
  inTheOpen(couple);
  advance(game, 8, both, () => caring(couple));
  answer(couple, bora, 'no');
  const choose = () => (game.joints as any).choose([ada.entity, bora.entity]);
  for (let i = 0; i < 20; i++) assert.equal(choose().tale, undefined);
  assert.equal(taleRow(couple, 'home')[1], 1, 'nothing is lost');
  askForTale(couple, ada, bora, 'home');
  answer(couple, bora, 'yes');
  assert.deepEqual(ada.entity.duty!.tale, ['home', 1]);
});

test('when the game chooses, an adventure that has been begun comes first', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  inTheOpen(couple);
  const choose = () => (game.joints as any).choose([ada.entity, bora.entity]);
  assert.deepEqual(choose(), { k: 'relay' }, 'the first time it is the relay race');
  beginChapter(couple, ['home', 0]);
  finishNow(couple);
  inTheOpen(couple);
  assert.deepEqual(choose().tale, ['home', 1]);
  finishAdventure(couple, 'home');
  inTheOpen(couple);
  const names = new Set(Array.from({ length: 20 }, () => choose().tale?.[0]));
  assert.ok(!names.has('home'), 'an adventure that is over is not proposed again');
  assert.ok(names.has('sister') || names.has('winter'));
});

test('where the two are in a story is kept, also over a break', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  inTheOpen(couple);
  beginChapter(couple, ['winter', 0]);
  finishNow(couple);
  game.bonds.save();
  (game.bonds as any).known.clear();
  assert.deepEqual(game.bonds.talesOf(ada.entity, bora.entity), { winter: [1, 0] });
  assert.equal(taleRow(couple, 'winter')[1], 1);
  // giving a chapter up changes nothing
  inTheOpen(couple);
  beginChapter(couple, ['winter', 1]);
  game.joints.leave(ada.entity);
  assert.equal(taleRow(couple, 'winter')[1], 1);
});

test('at the end both get the same flower, points for their bond and a page in their albums', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  const points = () => game.bonds.infoOf(ada.account, bora.account).points;
  // one of them wears a flower already
  Object.assign(lineageOf(bora.entity.owner!.profile), { look: { flower: 2 } });
  const before = points();
  const dress = (player: Player, choice: number) => {
    game.message(player.client, { t: 'lineage', do: 'look', place: 'flower', choice });
    return lineageOf(player.entity.owner!.profile).look?.flower;
  };
  const flower = flowerOf('sister');
  assert.notEqual(dress(ada, flower), flower, 'it has to be earned');
  finishAdventure(couple, 'sister');
  assert.ok(points() >= before + CHAPTERS * BOND_POINTS.task + ADVENTURE_POINTS);
  assert.equal(styleOf(ada.entity.style, 'flower'), flower, 'everybody sees it at once');
  assert.equal(lineageOf(bora.entity.owner!.profile).look!.flower, 2, "the flower of one's own choice stays");
  assert.equal(dress(bora, flower), flower, 'and can be changed for the new one');
  assert.notEqual(dress(bora, flowerOf('winter')), flowerOf('winter'));
  const pages = (player: Player) => {
    game.message(player.client, { t: 'album' });
    return player.lastMessage('album').pages;
  };
  const [page] = pages(ada);
  assert.deepEqual([page.adventure, page.by, pages(ada).length], ['sister', 'Bora', 1]);
  assert.ok(page.day > 20000);
  assert.equal(styleOf(page.looks[0], 'flower'), flower);
  assert.equal(pages(bora)[0].by, 'Ada');
  // it can be played again, and the day of the first time stays
  assert.deepEqual(taleRow(couple, 'sister').slice(1), [0, '', page.day]);
  inTheOpen(couple);
  askForTale(couple, ada, bora, 'sister');
  answer(couple, bora, 'yes');
  assert.deepEqual(
    both.map(({ entity }) => entity.duty!.tale),
    [
      ['sister', 0],
      ['sister', 0],
    ],
  );
  // without the other account there is no page any more
  game.joints.leave(ada.entity);
  eraseAccount(game, bora.account);
  assert.deepEqual(pages(ada), []);
});

test('adventures are for bees, and their own tasks are not for sale', () => {
  const bees = startCouple();
  inTheOpen(bees);
  for (const k of STORY_TASKS) {
    askFor(bees, bees.ada, bees.bora, k);
    assert.equal(bees.ada.lastMessage('joint'), undefined);
    assert.equal(bees.ada.entity.duty!.k, 'visit', `${k} only as a chapter`);
  }
  const hornets = startCouple({ hornets: false }, Kind.hornet);
  askForTale(hornets, hornets.ada, hornets.bora, 'sister');
  answer(hornets, hornets.bora, 'yes');
  assert.equal(hornets.ada.entity.duty!.tale, undefined);
});

test('every adventure has four chapters, and a flower of its own that nobody can choose otherwise', () => {
  const flowers = ADVENTURE_NAMES.map(flowerOf);
  assert.equal(new Set(flowers).size, ADVENTURE_NAMES.length);
  for (const [index, adventure] of ADVENTURE_NAMES.entries()) {
    assert.equal(ADVENTURES[adventure].length, CHAPTERS);
    assert.equal(adventureOf(flowers[index]!), adventure);
    assert.ok(flowers[index]! > LOOKS.flower.length);
    assert.ok(flowers[index]! < 16, 'four bits are sent for it');
  }
  assert.equal(adventureOf(1), undefined);
  const tales = ADVENTURE_NAMES.flatMap((name) => ADVENTURES[name].map((_, chapter): Tale => [name, chapter]));
  for (const tale of tales) {
    const { k, course } = chapterOf(tale);
    if (course !== undefined && RINGS[k]) assert.ok(ringAt(startCouple().game.world, k, 0, course));
  }
});
