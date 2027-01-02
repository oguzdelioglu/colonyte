// Work that a party shares: who shares with whom, how progress and reward are divided, how a beginner is taken along, and
// what happens when somebody leaves in the middle of it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { canBeShared, DEADLY_TASKS, goalForTeam, HORNET_TASKS, JOB_TASKS, WARMING } from '../../server/duty/catalog.ts';
import { BEE_LESSONS } from '../../server/duty/lessons.ts';
import { workOf } from '../../server/duty/team.ts';
import { type Duty, ESCORT, isShared } from '../../server/duty/types.ts';
import { PLAIN } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { BOND_POINTS } from '../../shared/bond.ts';
import { JOBS, Kind } from '../../shared/constants.ts';
import { Rng } from '../../shared/rng.ts';
import { REWARDS, TEAM } from '../../shared/rules.ts';
import { advance, createGame, type GameSetup, makeExperienced, Player, placeInAir } from './helpers.ts';

const SCREEN = 'screen-of-two';
/** An open, flat spot in the meadow. */
const MEADOW = { x: 160, y: 90, z: -330 };
const FULL = { energy: 50, hp: 90, heat: 37, wet: 0 } as const;

interface Couple {
  game: Game;
  ada: Player;
  bora: Player;
  both: [Player, Player];
}

/** A player whose page has told at which screen it is. */
function sitDown(game: Game, name: string, { screen = SCREEN, ...options }: Record<string, unknown> = {}): Player {
  const player = new Player(game);
  player.client.origin = { ...player.client.origin, screen: String(screen) };
  return player.join({ name, ...options });
}

const codeOf = (player: Player) => player.lastMessage('welcome').inv;

/** Somebody who knows the game stands in the meadow, and nothing else is going on. */
function settle({ entity }: Player, index = 0) {
  if (entity.isBee && entity.cell >= 0) entity.cell = -1;
  makeExperienced(entity);
  entity.age = 22;
  placeInAir(entity, MEADOW.x + index * 10, MEADOW.y, MEADOW.z);
  Object.assign(entity, FULL);
}

/** Two grown bees (or hornets) who know the lessons, at one screen. */
function startCouple(setup: GameSetup = {}, kind: number = Kind.bee): Couple {
  const game = createGame({ bees: 0, ...setup });
  game.events.next = 1e9;
  const ada = sitDown(game, 'Ada', { kind });
  settle(ada);
  ada.entity.duty = { k: 'nectar', goal: 24, n: 6, job: 'forager', step: PLAIN };
  // whoever has played before brings the lessons along
  const before = new Player(game).join({ name: 'Bora', kind });
  makeExperienced(before.entity);
  const { token } = before;
  before.leave();
  const bora = sitDown(game, 'Bora', { kind, token, beside: codeOf(ada) });
  settle(bora, 1);
  return { game, ada, bora, both: [ada, bora] };
}

const give = (game: Game, { entity }: Player, name: string) => game.message(entity.client!, { t: 'dev', duty: name });
const work = (game: Game, { entity }: Player, name: string, amount: number) => game.count(entity, name, amount);
const taskOf = ({ entity }: Player) => {
  const { k, n, goal } = entity.duty!;
  return [k, n, goal];
};
/** Both are at the keys and side by side. */
function keepActive({ game, both }: Couple) {
  both.forEach((player, index) => {
    player.client.activeAt = game.time;
    settle(player, index);
  });
}

process.env.DEV = '1';

// ---- who shares with whom ----

test('whoever sits down at the same screen has the same task at once', () => {
  const { game, ada, bora } = startCouple();
  assert.deepEqual(
    taskOf(ada),
    ['nectar', 10, 38],
    'what the first one was doing, for two: the bar stays where it was',
  );
  assert.deepEqual(taskOf(bora), ['nectar', 10, 38]);
  assert.notEqual(ada.entity.duty, bora.entity.duty, 'everyone has a duty of their own');
  advance(game, 0.3);
  const [first, second] = [ada.lastMessage('duty'), bora.lastMessage('duty')];
  assert.deepEqual([first.k, first.n, first.goal], ['nectar', 10, 38]);
  assert.deepEqual(first.team, [
    [1, 0],
    [2, 0],
  ]);
  assert.deepEqual(second.team, first.team);
  assert.equal(ada.lastMessage('party').share, 1);
});

test('at two screens everyone has a task of their own until somebody switches it on', () => {
  const game = createGame({ bees: 0 });
  const ada = sitDown(game, 'Ada', { screen: 'first-screen' });
  const bora = sitDown(game, 'Bora', { screen: 'second-screen' });
  for (const [index, player] of [ada, bora].entries()) settle(player, index);
  game.message(ada.client, { t: 'party', do: 'invite', id: bora.entity.id });
  game.message(bora.client, { t: 'party', do: 'accept' });
  ada.entity.duty = { k: 'pollen', goal: 14, n: 7, job: 'forager', step: PLAIN };
  bora.entity.duty = { k: 'patrol', goal: 5, n: 2, job: 'guard', step: PLAIN };
  advance(game, 2);
  assert.equal(ada.lastMessage('party').share, 0);
  assert.deepEqual(
    [taskOf(ada), taskOf(bora)],
    [
      ['pollen', 7, 14],
      ['patrol', 2, 5],
    ],
  );

  game.message(bora.client, { t: 'party', do: 'share', on: 1 });
  advance(game, 1);
  assert.deepEqual(
    [taskOf(ada), taskOf(bora)],
    [
      ['pollen', 11, 22],
      ['pollen', 11, 22],
    ],
  );
  assert.deepEqual(
    [ada.lastMessage('partynews').k, ada.lastMessage('partynews').by, ada.lastMessage('party').share],
    ['shareOn', 'Bora', 1],
  );

  work(game, bora, 'pollen', 3);
  advance(game, 2);
  game.message(ada.client, { t: 'party', do: 'share', on: 0 });
  advance(game, 1);
  assert.deepEqual(
    [taskOf(ada), taskOf(bora)],
    [
      ['pollen', 9, 14],
      ['pollen', 9, 14],
    ],
  );
  work(game, bora, 'pollen', 2);
  assert.deepEqual([taskOf(ada)[1], taskOf(bora)[1]], [9, 11], 'each for themselves again');
  assert.ok(!isShared(ada.entity.duty!) && !isShared(bora.entity.duty!));
});

test('two of a large party who sit at one screen share, the others do not', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  const cem = sitDown(game, 'Cem', { screen: 'somewhere-else' });
  settle(cem, 2);
  game.message(ada.client, { t: 'party', do: 'invite', id: cem.entity.id });
  game.message(cem.client, { t: 'party', do: 'accept' });
  cem.entity.duty = { k: 'guard', goal: 20, n: 0, job: 'guard', step: PLAIN };
  advance(game, 2);
  assert.deepEqual([taskOf(ada)[0], taskOf(bora)[0], taskOf(cem)[0]], ['nectar', 'nectar', 'guard']);
  assert.equal(cem.lastMessage('party').share, 0);
  game.message(cem.client, { t: 'party', do: 'share', on: 1 });
  advance(game, 1);
  const goal = goalForTeam('nectar', 24, 3);
  for (const player of [ada, bora, cem])
    assert.deepEqual([player.entity.duty!.k, player.entity.duty!.goal], ['nectar', goal]);

  advance(game, 2);
  game.message(cem.client, { t: 'party', do: 'share', on: 0 });
  advance(game, 2);
  assert.deepEqual(
    [ada, bora, cem].map((player) => isShared(player.entity.duty!)),
    [true, true, false],
  );
  assert.deepEqual(taskOf(ada), ['nectar', 10, 38], 'the two go on together');
  game.message(bora.client, { t: 'party', do: 'share', on: 0 });
  advance(game, 2);
  assert.deepEqual(
    [ada, bora, cem].map((player) => isShared(player.entity.duty!)),
    [false, false, false],
  );
  assert.equal(ada.lastMessage('party').share, 0);
});

// ---- progress and reward ----

test('what either of them does counts for both, and both get the whole reward', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  give(game, ada, 'flowers');
  keepActive(couple);
  const bond = () => game.bonds.infoOf(ada.account, bora.account);
  const before = bond();
  const energy = both.map(({ entity }) => entity.energy);
  assert.deepEqual(taskOf(bora), ['flowers', 0, 8], 'one of them has chosen it for both');
  for (let i = 0; i < 5; i++) work(game, ada, 'flowers', 1);
  for (let i = 0; i < 2; i++) work(game, bora, 'flowers', 1);
  assert.deepEqual([taskOf(ada)[1], taskOf(bora)[1]], [7, 7]);
  advance(game, 0.3);
  assert.deepEqual(ada.lastMessage('duty').team, [
    [1, 0.625],
    [2, 0.25],
  ]);
  work(game, bora, 'flowers', 1);
  advance(game, 0.3);
  both.forEach((player, index) => {
    const done = player.lastMessage('done');
    assert.deepEqual([done.k, done.team, done.xp], ['flowers', 1, REWARDS[1].xp]);
    assert.ok(player.entity.energy >= energy[index]! + REWARDS[1].energy - 1);
    assert.equal(player.entity.stat.duty, 1);
  });
  assert.equal(bond().tasks, before.tasks + 1);
  assert.ok(bond().points >= before.points + BOND_POINTS.shared);
  const [next, same] = [ada.entity.duty!, bora.entity.duty!];
  assert.notEqual(next.k, 'flowers', 'not the same again');
  assert.deepEqual([next.k, next.goal, next.zone], [same.k, same.goal, same.zone], 'and then the next one for both');
});

test('no reward for somebody who was neither near nor at the keys', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  const play = (onlooker: () => void) => {
    give(game, ada, 'flowers');
    keepActive(couple);
    onlooker();
    for (let i = 0; i < 8; i++) work(game, ada, 'flowers', 1);
    advance(game, 0.2);
    const hasMissedIt = bora.messages('teamnews').some(({ k }) => k === 'missed');
    return [bora.lastMessage('done')?.total ?? 0, hasMissedIt];
  };
  assert.deepEqual(
    play(() => {}),
    [1, false],
    'beside the one who works',
  );
  assert.deepEqual(
    play(() => placeInAir(bora.entity, MEADOW.x, MEADOW.y, MEADOW.z + TEAM.near + 50)),
    [1, true],
    'too far away',
  );
  bora.received = [];
  assert.deepEqual(
    play(() => {
      bora.client.activeAt = game.time - TEAM.active - 1;
    }),
    [0, true],
    'away from the keys',
  );
  assert.equal(ada.lastMessage('done').total, 3);
});

test('every kind of work can be finished by two, each of them doing a part', () => {
  const { game, ada, bora } = startCouple();
  const names = [
    ...JOBS.flatMap((job) => JOB_TASKS[job].map(([name]) => name)),
    WARMING[0],
    ...DEADLY_TASKS.map(([k]) => k),
  ];
  for (const name of names) {
    give(game, ada, name);
    if (!canBeShared(name)) {
      assert.ok(!isShared(ada.entity.duty!), name);
      ada.entity.duty = { ...bora.entity.duty! };
      continue;
    }
    const { goal, k } = ada.entity.duty!;
    assert.equal(k, name);
    assert.deepEqual(taskOf(bora), [name, 0, goal], name);
    const stages = ['arrive', 'sip', 'home'];
    const isDone = () => ada.entity.duty!.k !== name && bora.entity.duty!.k !== name;
    for (let i = 0; i < 400 && !isDone(); i++) {
      const player = i % 2 ? bora : ada;
      const { zone } = player.entity.duty!;
      if (name === 'trip') {
        const places = game.world.flowers.find((flower) => flower.zone === zone)!;
        placeInAir(player.entity, places.x, places.y + 5, places.z);
        work(game, player, stages[Math.floor(player.entity.duty!.n)]!, 1);
      } else if (['groom', 'taste', 'field', 'visit'].includes(name)) {
        // everyone, every bee and every flower counts once
        player.entity.duty!.seen = [...(player.entity.duty!.seen ?? []), i];
        work(game, player, name, 1);
      } else work(game, player, name, Math.max(0.1, goal / 9));
    }
    assert.ok(isDone(), `${name}: ${JSON.stringify(ada.entity.duty)}`);
  }
});

test('hornets share their hunt, and whoever has no prey accompanies the other one home', () => {
  const couple = startCouple({}, Kind.hornet);
  const { game, ada, bora } = couple;
  give(game, ada, 'prey');
  keepActive(couple);
  for (const [name] of HORNET_TASKS) assert.ok(canBeShared(name));
  ada.entity.prey = 1;
  work(game, ada, 'prey', 1);
  assert.equal(ada.entity.duty!.k, 'nestfood');
  const { k, with: friend, their } = bora.entity.duty!;
  assert.deepEqual([k, friend, their], [ESCORT, ada.entity.id, ['nestfood', PLAIN]]);
  keepActive(couple);
  ada.entity.prey = 0;
  work(game, ada, 'nestfood', 1);
  advance(game, 0.2);
  assert.deepEqual([bora.lastMessage('done').k, bora.lastMessage('done').by], [ESCORT, 'Ada']);
  assert.ok(isShared(ada.entity.duty!) && ada.entity.duty!.k === bora.entity.duty!.k);
});

test('a place has to be seen by both, and a ring counts for whoever comes first', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  give(game, ada, 'visit');
  const [x, y, z] = ada.entity.duty!.at ?? [0, 0, 0];
  assert.ok(x || z, 'the place is known');
  placeInAir(ada.entity, x, y, z);
  advance(game, 1, both);
  assert.deepEqual(taskOf(ada), ['visit', 1, 2]);
  assert.deepEqual(bora.entity.duty!.seen, [ada.entity.id]);
  placeInAir(bora.entity, x, y, z);
  advance(game, 0.2, both);
  assert.notEqual(ada.entity.duty!.k, 'visit');

  settle(bora);
  give(game, ada, 'visit');
  placeInAir(ada.entity, x, y, z);
  advance(game, 1, both);
  assert.deepEqual(taskOf(ada), ['visit', 1, 2]);
  const { token } = bora;
  bora.leave();
  advance(game, 32, [ada]);
  assert.equal(ada.lastMessage('done').k, 'visit');
  assert.ok(!isShared(ada.entity.duty!), 'nobody waits for somebody who is not here any more');
  const back = sitDown(game, 'Bora', { token, beside: codeOf(ada) });
  settle(back, 1);
  Object.assign(bora, { client: back.client });

  give(game, ada, 'patrol');
  assert.equal(ada.entity.duty!.goal, 5);
  const [ringX, ringY, ringZ] = bora.entity.duty!.at!;
  placeInAir(bora.entity, ringX, ringY, ringZ);
  advance(game, 0.2, both);
  assert.deepEqual([taskOf(ada)[1], taskOf(bora)[1]], [1, 1]);
  assert.deepEqual(ada.entity.duty!.at, bora.entity.duty!.at, 'both go to the next ring');
  assert.notEqual(ada.entity.duty!.at![0], ringX);
});

// ---- other work ----

test('one of them does not want the task: both get another one, and the other one hears of it', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  give(game, ada, 'honey');
  advance(game, 5);
  keepActive(couple);
  for (const player of couple.both) {
    player.entity.streak = 3;
    player.received = [];
  }
  game.message(bora.client, { t: 'skip' });
  advance(game, 0.2);
  assert.notEqual(ada.entity.duty!.k, 'honey');
  assert.equal(ada.entity.duty!.k, bora.entity.duty!.k);
  assert.deepEqual([ada.lastMessage('teamnews').k, ada.lastMessage('teamnews').by], ['skipped', 'Bora']);
  assert.equal(bora.lastMessage('teamnews'), undefined);
  assert.deepEqual([ada.entity.streak, bora.entity.streak], [3, 0], 'only the one who gave up loses the series');
});

test('both are offered the same tasks, and the first choice counts', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  give(game, ada, 'flowers');
  keepActive(couple);
  for (let i = 0; i < 8; i++) work(game, ada, 'flowers', 1);
  advance(game, 0.2);
  const [first, second] = [ada.lastMessage('offer'), bora.lastMessage('offer')];
  assert.deepEqual(first, second);
  assert.ok(first.l.length > 1);
  const index = first.l.findIndex((_: unknown, i: number) => i !== first.cur);
  const wanted = first.l[index];
  game.message(bora.client, { t: 'take', i: index });
  advance(game, 0.2);
  for (const { entity } of couple.both) assert.deepEqual([entity.duty!.k, entity.duty!.goal], [wanted.k, wanted.goal]);
  assert.deepEqual([ada.lastMessage('offer').l, ada.lastMessage('teamnews').k], [[], 'chosen']);
  game.message(ada.client, { t: 'take', i: first.cur });
  assert.equal(ada.entity.duty!.k, wanted.k, 'nothing is open any more');
});

// ---- beginners ----

const LESSONS = BEE_LESSONS.map(({ k }) => k);

test('everyone hears of their task on arrival, also after a connection that broke for a moment', () => {
  const game = createGame({ bees: 0 });
  game.events.next = 1e9;
  const ada = sitDown(game, 'Ada');
  const bora = sitDown(game, 'Bora', { beside: codeOf(ada) });
  for (const { client } of [ada, bora]) assert.ok(game.teams.has(client.entity!), 'they share');
  advance(game, 0.2);
  for (const player of [ada, bora]) assert.equal(player.lastMessage('duty')?.k, 'emerge');
  const { token } = bora;
  bora.leave();
  const back = sitDown(game, 'Bora', { token, beside: codeOf(ada) });
  advance(game, 0.2);
  assert.equal(back.lastMessage('duty')?.k, 'emerge');

  const couple = startCouple();
  const second = couple.bora.token;
  couple.bora.leave();
  const returned = sitDown(couple.game, 'Bora', { token: second, beside: codeOf(couple.ada) });
  advance(couple.game, 0.2);
  const { k, goal } = returned.lastMessage('duty');
  assert.deepEqual([k, goal], ['nectar', 38]);
});

test('whoever knows the game accompanies a beginner until the lessons are over', () => {
  const game = createGame({ bees: 0 });
  game.events.next = 1e9;
  const ada = sitDown(game, 'Ada');
  settle(ada);
  ada.entity.duty = { k: 'nectar', goal: 24, n: 6, job: 'forager', step: PLAIN };
  const bora = sitDown(game, 'Bora', { beside: codeOf(ada) });
  const couple: Couple = { game, ada, bora, both: [ada, bora] };
  const activate = () => {
    for (const player of couple.both) {
      player.client.activeAt = game.time;
      Object.assign(player.entity, FULL);
    }
    placeInAir(ada.entity, bora.entity.body.x, bora.entity.body.y, bora.entity.body.z);
  };
  assert.equal(bora.entity.duty!.k, 'emerge');
  const escorted: string[] = [];
  for (const [step, lesson] of LESSONS.entries()) {
    const duty: Duty = ada.entity.duty!;
    assert.deepEqual([duty.k, duty.their, duty.with], [ESCORT, [lesson, step], bora.entity.id]);
    assert.equal(bora.entity.duty!.k, lesson);
    escorted.push(duty.their![0]);
    activate();
    const { goal } = bora.entity.duty!;
    work(game, ada, lesson, goal);
    assert.equal(bora.entity.duty!.k, lesson, 'the beginner has to do it');
    for (let i = 0; i < goal; i++) work(game, bora, lesson, 1);
  }
  assert.deepEqual(escorted, LESSONS);
  advance(game, 0.2);
  assert.ok(ada.messages('done').length >= LESSONS.length - 1, 'every lesson is a success for both');
  assert.ok(isShared(ada.entity.duty!) && ada.entity.duty!.k === bora.entity.duty!.k, 'then both have the same work');
});

test('somebody who would rather do something else than wait for the beginner gets work of their own', () => {
  const game = createGame({ bees: 0 });
  game.events.next = 1e9;
  const ada = sitDown(game, 'Ada');
  settle(ada);
  ada.entity.duty = { k: 'nectar', goal: 24, n: 6, job: 'forager', step: PLAIN };
  const bora = sitDown(game, 'Bora', { beside: codeOf(ada) });
  advance(game, 5);
  settle(ada);
  assert.equal(ada.entity.duty!.k, ESCORT);
  game.message(ada.client, { t: 'skip' });
  assert.notEqual(ada.entity.duty!.k, ESCORT);
  assert.ok(!isShared(ada.entity.duty!));
  const own = ada.entity.duty!.k;
  work(game, bora, 'emerge', 1);
  assert.deepEqual([ada.entity.duty!.k, bora.entity.duty!.k], [own, 'exit'], 'and keeps it');
});

test('a choice from before is void for a companion, and turns into work for one when nothing is shared any more', () => {
  const game = createGame({ bees: 0 });
  game.events.next = 1e9;
  const ada = sitDown(game, 'Ada');
  settle(ada);
  ada.entity.duty = { k: 'nectar', goal: 24, n: 6, job: 'forager', step: PLAIN };
  sitDown(game, 'Bora', { beside: codeOf(ada) });
  advance(game, 1);
  settle(ada);
  const takeSharedWork = () => {
    ada.entity.offers = [{ k: 'build', goal: 3, solo: 2, n: 0, job: 'builder', step: PLAIN }];
    ada.entity.offerEndsAt = game.time + 10;
    game.message(ada.client, { t: 'take', i: 0 });
    return ada.entity.duty!;
  };
  assert.equal(takeSharedWork().k, ESCORT);
  game.message(ada.client, { t: 'skip' });
  const { k, goal, solo } = takeSharedWork();
  assert.deepEqual([k, goal, solo], ['build', 2, undefined]);
});

test('two beginners take the first steps on their own and share the lessons after that', () => {
  const game = createGame({ bees: 0 });
  game.events.next = 1e9;
  const ada = sitDown(game, 'Ada');
  const bora = sitDown(game, 'Bora', { beside: codeOf(ada) });
  const couple: Couple = { game, ada, bora, both: [ada, bora] };
  const names = () => [ada.entity.duty!.k, bora.entity.duty!.k];
  assert.deepEqual(names(), ['emerge', 'emerge']);
  work(game, ada, 'emerge', 1);
  assert.deepEqual(names(), ['exit', 'emerge'], 'nobody waits in the cell');
  work(game, ada, 'exit', 1);
  work(game, ada, 'orient', 1);
  work(game, bora, 'emerge', 1);
  work(game, bora, 'exit', 1);
  assert.deepEqual(
    [taskOf(ada), taskOf(bora)],
    [
      ['orient', 1, 4],
      ['orient', 1, 4],
    ],
  );
  for (let i = 0; i < 3; i++) work(game, i % 2 ? ada : bora, 'orient', 1);
  assert.deepEqual(
    [taskOf(ada), taskOf(bora)],
    [
      ['sip', 0, 3],
      ['sip', 0, 3],
    ],
  );
  for (const { entity } of couple.both) Object.assign(entity, { energy: 50 });
  work(game, ada, 'nectar', 1);
  assert.deepEqual(
    [taskOf(ada), taskOf(bora)],
    [
      ['nectar', 1, 10],
      ['nectar', 1, 10],
    ],
  );
  for (let i = 0; i < 9; i++) work(game, bora, 'nectar', 1);
  assert.deepEqual(names(), ['ask', 'ask'], 'everyone has to eat for themselves');
  work(game, bora, 'eat', 1);
  assert.deepEqual(names(), ['ask', 'clean']);
  work(game, ada, 'ask', 1);
  assert.deepEqual(
    [taskOf(ada), taskOf(bora)],
    [
      ['clean', 0, 3],
      ['clean', 0, 3],
    ],
  );
});

// ---- somebody is gone ----

test('the place of somebody who dies is kept for a moment, and the next life goes on with the same task', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  keepActive(couple);
  work(game, ada, 'nectar', 10);
  game.die(bora.entity, null);
  advance(game, 10);
  assert.deepEqual(taskOf(ada), ['nectar', 20, 38]);
  game.message(bora.client, { t: 'reborn', kind: 0, trait: '' });
  assert.ok(bora.entity.alive);
  assert.deepEqual(taskOf(bora), ['nectar', 20, 38]);
});

test('whoever is left alone goes on with what is left for one, and shares again when the other one is back', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  keepActive(couple);
  work(game, bora, 'nectar', 10);
  const { token } = bora;
  bora.leave();
  advance(game, 20);
  assert.deepEqual(taskOf(ada), ['nectar', 20, 38]);
  advance(game, 15);
  assert.deepEqual(taskOf(ada), ['nectar', 13, 24]);
  assert.ok(!isShared(ada.entity.duty!));
  const back = sitDown(game, 'Bora', { token, beside: codeOf(ada) });
  assert.deepEqual(
    [taskOf(ada), taskOf(back)],
    [
      ['nectar', 21, 38],
      ['nectar', 21, 38],
    ],
  );
});

test('a life that is stored in the middle of shared work goes on alone with an ordinary goal', () => {
  const { game, bora } = startCouple();
  const { entity } = bora;
  const stored = JSON.parse(JSON.stringify(entity.save()));
  const alone = game.spawn(Kind.bee);
  alone.load(stored);
  assert.deepEqual([alone.duty!.k, alone.duty!.goal, alone.duty!.n], ['nectar', 24, 6]);
  assert.equal(alone.duty!.solo, undefined);
  // a beginner who accompanied somebody has the own lessons still ahead
  alone.load({
    ...stored,
    duty: { k: ESCORT, goal: 4, n: 1, job: '', step: PLAIN, left: [4, 5], with: 7, their: 'orient' },
  });
  assert.deepEqual([alone.duty!.k, alone.duty!.left], ['nectar', [5]]);
  alone.load({
    ...stored,
    duty: { k: ESCORT, goal: 4, n: 1, job: '', step: PLAIN, left: [], with: 7, their: 'orient' },
  });
  assert.equal(alone.duty, null);
});

test('an urgent call interrupts one of them, and the shared work goes on behind it', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  keepActive(couple);
  give(game, ada, 'flowers');
  const shared = ada.entity.duty!;
  ada.entity.duty = { k: 'rescue', goal: 1, n: 0, job: 'nurse', step: PLAIN, who: 999, ttl: 40, back: shared };
  for (let i = 0; i < 5; i++) work(game, bora, 'flowers', 1);
  work(game, ada, 'flowers', 1);
  assert.deepEqual([workOf(ada.entity)!.n, taskOf(bora)[1]], [6, 6]);
  for (let i = 0; i < 2; i++) work(game, ada, 'flowers', 1);
  advance(game, 0.2);
  assert.equal(ada.entity.duty!.k, 'rescue', 'the call goes on');
  assert.equal(bora.lastMessage('done').k, 'flowers');
  assert.equal(workOf(ada.entity)!.k, bora.entity.duty!.k);
  work(game, ada, 'rescue', 1);
  assert.equal(ada.entity.duty!.k, bora.entity.duty!.k);
});

test('a task for two comes in between, and the shared work waits for both', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  keepActive(couple);
  game.joints.start({ k: 'relay' }, [ada.entity, bora.entity]);
  assert.deepEqual([ada.entity.duty!.k, workOf(ada.entity)!.k, workOf(bora.entity)!.k], ['relay', 'nectar', 'nectar']);
  work(game, ada, 'nectar', 5);
  game.joints.leave(ada.entity);
  assert.deepEqual(
    [taskOf(ada), taskOf(bora)],
    [
      ['nectar', 15, 38],
      ['nectar', 15, 38],
    ],
  );
});

// ---- anything can happen ----

/** What has to be true at every moment. `isSettled`: nobody has come or gone since the last look at the party. */
function check(players: readonly Player[], isSettled: boolean) {
  const here = players.filter(({ client }) => client.entity?.alive).map(({ entity }) => entity);
  const works = here.map((entity) => workOf(entity)!);
  for (const [index, duty] of works.entries()) {
    const entity: Entity = here[index]!;
    assert.ok(duty, `${entity.name} has something to do`);
    assert.ok(duty.goal > 0 && duty.n >= 0 && duty.n <= duty.goal, JSON.stringify(duty));
    if (isShared(duty)) {
      const others = works.filter(isShared);
      for (const other of others)
        assert.deepEqual([other.k, other.n, other.goal, other.zone], [duty.k, duty.n, duty.goal, duty.zone]);
    }
    if (duty.k !== ESCORT || !isSettled) continue;
    // whoever has nobody else to join waits for a while
    const isWaiting = !works.some((work) => isShared(work) || work.step !== PLAIN);
    assert.ok(here.some(({ id }) => id === duty.with) || isWaiting, 'beside somebody who is here');
  }
}

test('three players who come, go, die, work and change their minds never lose each other', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const rng = new Rng(seed);
    const game = createGame({ bees: 0, seed });
    game.events.next = 1e9;
    const players = ['Ada', 'Bora', 'Cem'].map((name) => sitDown(game, name));
    const tokens = players.map(({ token }) => token);
    const code = codeOf(players[0]!);
    for (const player of players.slice(1)) {
      game.message(players[0]!.client, { t: 'party', do: 'invite', id: player.entity.id });
      game.message(player.client, { t: 'party', do: 'accept' });
      advance(game, 1);
    }
    if (rng.chance(0.5)) makeExperienced(players[0]!.entity);
    for (let round = 0; round < 260; round++) {
      const index = rng.int(3);
      const player = players[index]!;
      const { entity } = player.client;
      const roll = rng.next();
      if (!entity) {
        players[index] = sitDown(game, ['Ada', 'Bora', 'Cem'][index]!, { token: tokens[index]!, with: code });
      } else if (!entity.alive) game.message(player.client, { t: 'reborn', kind: 0, trait: '' });
      else if (roll < 0.04) player.leave();
      else if (roll < 0.08) game.die(entity, null);
      else if (roll < 0.13) game.message(player.client, { t: 'skip' });
      else if (roll < 0.18) game.message(player.client, { t: 'take', i: rng.int(3) });
      else if (roll < 0.2) game.message(player.client, { t: 'party', do: 'share', on: rng.int(2) });
      else {
        const duty = workOf(entity)!;
        const names = [duty.k, ...(rng.chance(0.2) ? LESSONS : [])];
        if (duty.k === 'visit') entity.duty!.seen = [...(entity.duty!.seen ?? []), round];
        work(game, player, rng.pick(names), rng.pick([1, 2, 5, 0.3]));
      }
      check(players, false);
      const seconds = rng.pick([0.1, 0.5, 4]);
      advance(game, seconds);
      check(players, seconds > 1);
    }
  }
});
