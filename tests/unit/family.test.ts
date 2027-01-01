// Families: founding, new members, the corner on the comb, points and the goal of the week, what somebody who was away is
// told, and that a family is still there after a month.
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { nameOfTwo } from '../../client/src/ui/family/names.ts';
import { describeAccount } from '../../server/admin/accounts.ts';
import { readCommand, runCommand } from '../../server/admin/commands.ts';
import { listFamilies } from '../../server/admin/families.ts';
import { Store } from '../../server/persist.ts';
import { BOND_STEPS } from '../../shared/bond.ts';
import { cellColumn, cellRow, cellSide } from '../../shared/comb.ts';
import { Kind } from '../../shared/constants.ts';
import {
  CHRONICLE,
  CORNERS,
  cornerCell,
  FAMILY_NAME_LENGTH,
  FAMILY_OFFER,
  FAMILY_SIZE,
  familyLevel,
  pointsForFamilyLevel,
  REPORTS_TO_HIDE,
  rimFor,
} from '../../shared/family.ts';
import { FAMILY_GOAL_POINTS, FAMILY_GOALS } from '../../shared/goals.ts';
import { COMB } from '../../shared/world.ts';
import { advance, createGame, joinAsPair, makeExperienced, Player } from './helpers.ts';

/** A Wednesday. */
const START = Date.UTC(2027, 0, 6, 12);
const HOUR = 3600_000;
const DAY = 24 * HOUR;

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: START });
});

type Game = ReturnType<typeof createGame>;

const ask = (game: Game, player: Player, message: Record<string, unknown>) =>
  game.message(player.client, { t: 'family', ...message });
const news = (player: Player) => player.messages('familynews').map(({ k, by }) => [k, by]);
const lastNews = (player: Player) => news(player).at(-1)?.[0];
/** What the page knows about the family of its player. */
const familyOf = (player: Player) => player.lastMessage('family')?.now ?? null;
function viewOf(game: Game, player: Player) {
  ask(game, player, { do: 'open' });
  return player.lastMessage('family').view;
}
const join = (game: Game, name: string, options: Record<string, unknown> = {}) =>
  new Player(game).join({ name, ...options });

function invite(game: Game, host: Player, guest: Player) {
  // the pause between two invitations
  advance(game, 1);
  ask(game, host, { do: 'invite', id: guest.entity.id });
}

/** A family with these members, the first one is its head. */
function createFamily(names: string[], game = createGame(), options: Record<string, unknown> = {}) {
  const members = names.map((name) => join(game, name, options));
  const [head, ...others] = members;
  ask(game, head!, { do: 'found', name: 'Clover', emblem: 1, color: 3 });
  for (const other of others) {
    invite(game, head!, other);
    ask(game, other, { do: 'accept' });
  }
  advance(game, 1.1);
  return { game, members };
}

// ---- rules ----

test('levels and rims', () => {
  assert.deepEqual([0, 199, 200, 800, 20_000].map(familyLevel), [0, 0, 1, 2, 10]);
  assert.equal(familyLevel(pointsForFamilyLevel(17)), 17);
  assert.deepEqual([1, 5, 29, 30, 50].map(rimFor), [0, 1, 2, 3, 4]);
});

test('every corner has twelve beds on the same side of the comb, and no two share a cell', () => {
  const { game, members } = createFamily(['Ada']);
  const [ada] = members as [Player];
  const family = (game.families as any).find(ada.account).family;
  const used = new Set<number>();
  for (let corner = 0; corner < CORNERS; corner++) {
    family.corner = corner;
    const middle = cornerCell(corner);
    assert.ok(cellRow(middle) < COMB.rows && cellColumn(middle) < COMB.cols);
    for (let n = 1; n <= FAMILY_SIZE; n++) {
      family.members[0].n = n;
      const { cell } = game.families.bedOf(ada.account)!;
      assert.equal(cellSide(cell), cellSide(middle));
      assert.ok(!used.has(cell), `bed ${n} of corner ${corner} is taken`);
      used.add(cell);
    }
  }
});

// ---- founding and joining ----

test('somebody founds a family, and the one who is asked says yes', () => {
  const game = createGame();
  const [ada, bora] = [join(game, 'Ada'), join(game, 'Bora')];
  advance(game, 1.1);
  assert.equal(familyOf(ada), null);
  ask(game, ada, { do: 'found', name: '  Clover  ', emblem: 4, color: 2 });
  assert.equal(lastNews(ada), 'founded');
  assert.equal(familyOf(ada).name, 'Clover');
  assert.equal(familyOf(ada).head, 1);
  ask(game, ada, { do: 'people' });
  assert.deepEqual(
    ada.lastMessage('familypeople').l.map(({ name, how }: any) => [name, how]),
    [['Bora', 'home']],
  );
  invite(game, ada, bora);
  const { by, name, emblem, color } = bora.lastMessage('familyask');
  assert.deepEqual({ by, name, emblem, color }, { by: 'Ada', name: 'Clover', emblem: 4, color: 2 });
  ask(game, bora, { do: 'accept' });
  assert.equal(lastNews(bora), 'youJoined');
  assert.equal(lastNews(ada), 'joined');
  advance(game, 1.1);
  const members = [
    [1, 'Ada', ada.entity.id, Kind.bee, 0],
    [2, 'Bora', bora.entity.id, Kind.bee, 0],
  ];
  assert.deepEqual(familyOf(ada).members, members);
  assert.deepEqual(familyOf(bora).members, members);
  assert.equal(familyOf(bora).n, 2);
  assert.equal(familyOf(bora).head, undefined);
  // everybody sees the seal on the comb and beside the names
  const stranger = join(game, 'Cem');
  advance(game, 1.1);
  assert.deepEqual(stranger.lastMessage('families').l, [
    [familyOf(ada).corner, 4, 2, 0, [ada.entity.id, bora.entity.id]],
  ]);
});

test('a name has to be fit for everybody, and nobody has two families', () => {
  const game = createGame();
  const ada = join(game, 'Ada');
  for (const name of ['', '   ', 'the fuckers', 'www.bees.com']) {
    advance(game, 2.1);
    ask(game, ada, { do: 'found', name });
    assert.equal(lastNews(ada), 'badName', name);
  }
  advance(game, 2.1);
  ask(game, ada, { do: 'found', name: 'x'.repeat(60) });
  assert.equal(familyOf(ada).name.length, FAMILY_NAME_LENGTH);
  advance(game, 2.1);
  ask(game, ada, { do: 'found', name: 'Another' });
  assert.equal(news(ada).filter(([k]) => k === 'founded').length, 1);
});

test('whoever has a family, or wants no invitations, is not asked', () => {
  const { game, members } = createFamily(['Ada', 'Bora']);
  const [ada, bora] = members as [Player, Player];
  const [cem, dora] = [join(game, 'Cem'), join(game, 'Dora')];
  ask(game, cem, { do: 'found', name: 'Reed' });
  invite(game, ada, cem);
  assert.equal(lastNews(ada), 'busy');
  game.message(dora.client, { t: 'friends', do: 'inviters', who: 'none' });
  invite(game, bora, dora);
  assert.equal(lastNews(bora), 'closed');
  game.message(dora.client, { t: 'friends', do: 'inviters', who: 'all' });
  invite(game, bora, dora);
  ask(game, dora, { do: 'decline' });
  assert.deepEqual(news(bora).at(-1), ['declined', 'Dora']);
  advance(game, 60);
  ask(game, bora, { do: 'invite', id: dora.entity.id });
  assert.equal(lastNews(bora), 'wait', 'a no counts for a while');
});

test('a child founds nothing, and only somebody of the same home can take it along', () => {
  const game = createGame();
  const [ada, kid] = [join(game, 'Ada'), join(game, 'Kid', { child: 1 })];
  ask(game, kid, { do: 'found', name: 'Kids' });
  assert.equal(familyOf(kid), null);
  ask(game, ada, { do: 'found', name: 'Clover' });
  ada.client.ip = '8.8.8.8';
  invite(game, ada, kid);
  assert.equal(lastNews(ada), 'closed');
  ada.client.ip = kid.client.ip;
  invite(game, ada, kid);
  ask(game, kid, { do: 'accept' });
  assert.equal(lastNews(kid), 'youJoined');
  ask(game, kid, { do: 'leave' });
  assert.equal(viewOf(game, ada).list.length, 2, 'it does not leave by itself');
});

test('bees and hornets can be one family, and fights between them give no points', () => {
  const game = createGame();
  const [ada, hugo] = [join(game, 'Ada'), join(game, 'Hugo', { kind: Kind.hornet })];
  ask(game, ada, { do: 'found', name: 'Clover' });
  invite(game, ada, hugo);
  ask(game, hugo, { do: 'accept' });
  advance(game, 1.1);
  assert.deepEqual(
    familyOf(ada).members.map(([, name, , kind]: any) => [name, kind]),
    [
      ['Ada', Kind.bee],
      ['Hugo', Kind.hornet],
    ],
  );
  assert.ok(game.families.areRelatives(ada.entity, hugo.entity));
  for (const { entity } of [ada, hugo]) {
    makeExperienced(entity);
    Object.assign(entity, { age: 20, energy: 100, heat: 37 });
  }
  game.combat.hurt(hugo.entity, 5, ada.entity, 'sting');
  const { weekPoints } = (game.families as any).find(ada.account).family;
  advance(game, 0.2);
  assert.equal(weekPoints, 0);
});

// ---- the corner ----

test('whoever was away wakes up in the corner of the family, next to the others', () => {
  const { game, members } = createFamily(['Ada', 'Bora']);
  const tokens = members.map(({ token }) => token);
  const { corner } = familyOf(members[0]!);
  for (const { entity } of members) {
    makeExperienced(entity);
    Object.assign(entity, { age: 20, energy: 90 });
    game.stand(entity, game.world.cell(4800 * 2 + 40 * 60 + 30));
  }
  for (const player of members) player.leave();
  mock.timers.tick(HOUR);
  const [ada, bora] = tokens.map((token) => join(game, 'x', { token })) as [Player, Player];
  const [, y, z] = game.world.cell(cornerCell(corner)) as [number, number, number];
  for (const { entity } of [ada, bora]) {
    const distance = Math.hypot(entity.body.y - y, entity.body.z - z);
    assert.ok(distance > 2.4 && distance < 3.6, `${distance} cm from the seal`);
  }
  assert.ok(Math.sqrt(ada.entity.distanceSquaredTo(bora.entity.body)) < 2.5);
});

test('every family gets a corner of its own as long as there are some', () => {
  const game = createGame();
  const corners = Array.from({ length: 5 }, (_, index) => {
    const player = join(game, `P${index}`);
    ask(game, player, { do: 'found', name: `Family ${index}` });
    return familyOf(player).corner;
  });
  assert.deepEqual(corners, [0, 1, 2, 3, 4]);
});

// ---- points and goals ----

test('what the members earn raises the level of the family', () => {
  const { game, members } = createFamily(['Ada', 'Bora']);
  const [ada, bora] = members as [Player, Player];
  game.gain(ada.entity, 'builder', 15);
  assert.equal(ada.lastMessage('familylevel'), undefined);
  game.gain(bora.entity, 'nurse', 8);
  advance(game, 1.1);
  const { lv, from } = ada.lastMessage('familylevel');
  assert.deepEqual([lv, from], [1, 0]);
  const { points, week, list, place, chronicle } = viewOf(game, ada);
  assert.deepEqual([points, week, place], [230, 230, 1]);
  assert.deepEqual(
    list.map(({ name, points: own, week: lately }: any) => [name, own, lately]),
    [
      ['Ada', 150, 150],
      ['Bora', 80, 80],
    ],
  );
  assert.equal(chronicle[0].k, 'level');
});

/** Gives the family this goal. */
function setGoal(game: Game, player: Player, k: string, n: number) {
  (game.families as any).find(player.account).family.goal = { k, n, c: 0 };
}

test('the goal of the week fits to those who were there lately', () => {
  const game = createGame();
  const { members } = createFamily(['Ada', 'Bora', 'Cem'], game);
  const { goal } = familyOf(members[0]!);
  assert.equal(goal.n, FAMILY_GOALS[goal.k as 'duty'] * 3);
  const { members: withHornet } = createFamily(['Dora'], game);
  const hugo = join(game, 'Hugo', { kind: Kind.hornet });
  invite(game, withHornet[0]!, hugo);
  ask(game, hugo, { do: 'accept' });
  advance(game, 1.1);
  assert.ok(['duty', 'joint', 'hunt'].includes(familyOf(hugo).goal.k), 'something that a hornet can do as well');
});

test('a reached goal brings something to everybody who has helped, also to somebody who is away', () => {
  const { game, members } = createFamily(['Ada', 'Bora', 'Cem']);
  const [ada, bora, cem] = members as [Player, Player, Player];
  for (const { entity } of members) {
    makeExperienced(entity);
    // a finished task would bring points as well
    entity.duty = null;
  }
  setGoal(game, ada, 'feed', 5);
  game.count(bora.entity, 'feed', 2);
  const { account, token } = bora;
  bora.leave();
  const pointsBefore = (game.families as any).find(ada.account).family.points;
  game.count(ada.entity, 'flowers', 9);
  game.count(ada.entity, 'feed', 2);
  assert.equal(ada.messages('goal').length, 0);
  game.count(ada.entity, 'feed', 2);
  advance(game, 0.2);
  const goal = ada.messages('goal').find(({ family }) => family);
  assert.deepEqual([goal.k, goal.n, goal.pts, goal.family], ['feed', 5, FAMILY_GOAL_POINTS.lineage, 'Clover']);
  assert.equal(cem.lastMessage('goal').pts, 0, 'whoever has done nothing for it only hears of it');
  const wonBy = (id: string) => game.profileOf(id)!.meta.lineage?.won ?? 0;
  assert.ok(wonBy(ada.account) >= FAMILY_GOAL_POINTS.lineage);
  assert.equal(wonBy(account), FAMILY_GOAL_POINTS.lineage);
  assert.equal(wonBy(cem.account), 0);
  const { points } = (game.families as any).find(ada.account).family;
  assert.equal(points, pointsBefore + FAMILY_GOAL_POINTS.family);
  // a reached goal is not reached a second time
  game.count(ada.entity, 'feed', 5);
  assert.equal(wonBy(account), FAMILY_GOAL_POINTS.lineage);
  assert.equal(game.store.keys.accountOf(token), account);
});

test('a new week begins without points, and with another goal', () => {
  const { game, members } = createFamily(['Ada', 'Bora']);
  const [ada] = members as [Player, Player];
  game.gain(ada.entity, 'builder', 30);
  advance(game, 1.1);
  const before = familyOf(ada);
  mock.timers.tick(7 * DAY);
  advance(game, 1.1);
  const { week, points, place, goal, list } = viewOf(game, ada);
  assert.deepEqual([week, points, place], [0, 300, 0]);
  assert.notEqual(goal.k, before.goal.k);
  assert.equal(list[0].week, 0);
});

// ---- for a long time ----

test('a family is still there after thirty days, and tells what has happened meanwhile', () => {
  const store = new Store(':memory:');
  const first = createFamily(['Ada', 'Bora'], createGame({ store }));
  const [ada, bora] = first.members as [Player, Player];
  const tokens = [ada.token, bora.token];
  for (const { entity } of first.members) {
    makeExperienced(entity);
    Object.assign(entity, { age: 20, energy: 90 });
  }
  first.game.gain(ada.entity, 'builder', 100);
  advance(first.game, 1.1);
  const before = familyOf(ada);
  bora.leave();
  mock.timers.tick(HOUR);
  ada.leave();
  first.game.saveAll();
  // somebody else comes back sooner
  mock.timers.tick(10 * DAY);
  const second = createGame({ store });
  const bora2 = join(second, 'Bora', { token: tokens[1] });
  assert.deepEqual(bora2.lastMessage('familyaway').played, [{ by: 'Ada', n: 1000 }]);
  second.gain(bora2.entity, 'builder', 60);
  bora2.leave();
  second.saveAll();
  // and the other one only after a month
  mock.timers.tick(20 * DAY);
  store.prune();
  const third = createGame({ store });
  const ada3 = join(third, 'Ada', { token: tokens[0] });
  advance(third, 1.1);
  const now = familyOf(ada3);
  assert.equal(now.name, before.name);
  assert.equal(now.corner, before.corner);
  assert.equal(now.n, 1);
  assert.deepEqual(
    now.members.map(([n, name]: any) => [n, name]),
    [
      [1, 'Ada'],
      [2, 'Bora'],
    ],
  );
  const away = ada3.lastMessage('familyaway');
  assert.deepEqual(away.played, [{ by: 'Bora', n: 600 }]);
  assert.equal(away.level, familyLevel(1600));
  assert.equal(away.up, 0);
  assert.ok(away.away >= 30 * 24 * 3600 - 5);
  assert.equal(viewOf(third, ada3).points, 1600);
});

test('a short break is no news', () => {
  const { game, members } = createFamily(['Ada', 'Bora']);
  const [ada, bora] = members as [Player, Player];
  const { token } = bora;
  bora.leave();
  game.gain(ada.entity, 'builder', 40);
  mock.timers.tick(HOUR / 2);
  assert.equal(join(game, 'Bora', { token }).lastMessage('familyaway'), undefined);
});

test('the chronicle adds short visits together, and forgets the oldest lines', () => {
  const { game, members } = createFamily(['Ada', 'Bora']);
  let [ada] = members as [Player, Player];
  const { token } = ada;
  for (let visit = 0; visit < 3; visit++) {
    game.gain(ada.entity, 'builder', 10);
    ada.leave();
    mock.timers.tick(HOUR);
    ada = join(game, 'Ada', { token });
  }
  const played = viewOf(game, ada).chronicle.filter(({ k }: any) => k === 'played');
  assert.deepEqual(
    played.map(({ by, n }: any) => [by, n]),
    [['Ada', 300]],
  );
  const { id } = (game.families as any).find(ada.account).family;
  for (let n = 0; n < CHRONICLE.kept + 20; n++)
    game.store.families.tell(id, ada.account, { at: START / 1000 + n, k: 'kin', by: 'Ada', n, what: '' });
  assert.equal(game.store.families.chronicle(id, 0, 999).length, CHRONICLE.kept);
});

// ---- leaving ----

test('the one who has been in it for the longest time follows the head, and the last one closes the door', () => {
  const { game, members } = createFamily(['Ada', 'Bora', 'Cem']);
  const [ada, bora, cem] = members as [Player, Player, Player];
  ask(game, bora, { do: 'remove', n: 3 });
  assert.equal(viewOf(game, bora).list.length, 3, 'only the head can do that');
  ask(game, ada, { do: 'leave' });
  assert.equal(lastNews(ada), 'youLeft');
  assert.deepEqual(news(bora).at(-1), ['left', 'Ada']);
  advance(game, 1.1);
  assert.equal(familyOf(ada), null);
  assert.equal(familyOf(bora).head, 1);
  ask(game, bora, { do: 'remove', n: 3 });
  assert.equal(lastNews(cem), 'youRemoved');
  // the free number goes to the next one
  const dora = join(game, 'Dora');
  invite(game, bora, dora);
  ask(game, dora, { do: 'accept' });
  advance(game, 1.1);
  assert.equal(familyOf(dora).n, 1);
  ask(game, dora, { do: 'leave' });
  ask(game, bora, { do: 'leave' });
  assert.equal(game.store.families.count(), 0);
  assert.equal(game.store.families.idOf(bora.account), 0);
});

test('only the head changes name and seal', () => {
  const { game, members } = createFamily(['Ada', 'Bora']);
  const [ada, bora] = members as [Player, Player];
  ask(game, bora, { do: 'change', name: 'Bora first' });
  advance(game, 2.1);
  assert.equal(familyOf(bora).name, 'Clover');
  ask(game, ada, { do: 'change', name: 'Red clover', color: 5 });
  advance(game, 1.1);
  const { name, emblem, color } = familyOf(bora);
  assert.deepEqual([name, emblem, color], ['Red clover', 1, 5]);
  assert.equal(viewOf(game, bora).chronicle[0].what, 'Red clover');
});

// ---- the question to two who are together again and again ----

/** Two who have been side by side for so long, and still are. */
function createCompanions(seconds: number, guestOptions: Record<string, unknown> = {}) {
  const game = createGame();
  game.events.next = 1e9;
  const ada = join(game, 'Ada');
  const bora = join(game, 'Bora', guestOptions);
  // also with a child: both are at one screen
  (game.parties as any).bringTogether(ada.entity, bora.entity);
  for (const { entity } of [ada, bora]) {
    makeExperienced(entity);
    Object.assign(entity, { age: 20, energy: 100, heat: 37 });
  }
  game.bonds.strengthen(ada.entity, bora.entity, 1, { seconds });
  (game.joints as any).suggest = () => {};
  /** Keeps both together and at work. */
  const wait = (time: number) => {
    for (let i = 0; i < time; i++) {
      for (const player of [ada, bora]) {
        player.client.activeAt = game.time;
        player.entity.offers = [];
      }
      const cells = [2410, 2414].map((cell) => game.world.cell(4800 * 2 + cell));
      game.stand(ada.entity, cells[0]!);
      game.stand(bora.entity, cells[1]!);
      advance(game, 1);
    }
  };
  return { game, ada, bora, wait };
}

test('two at one screen are asked after a quarter of an hour, and one key of each makes them a family', () => {
  const { game, ada, bora, wait } = createCompanions(FAMILY_OFFER.home - 5);
  wait(3);
  assert.equal(ada.lastMessage('familyask'), undefined);
  wait(5);
  const question = ada.lastMessage('familyask');
  assert.deepEqual([question.by, question.offer, question.head, question.name], ['Bora', 1, 1, undefined]);
  assert.equal(bora.lastMessage('familyask').head, undefined);
  ask(game, bora, { do: 'accept' });
  assert.deepEqual(news(ada).at(-1), ['agreed', 'Bora']);
  ask(game, ada, { do: 'accept', name: 'Ada & Bora' });
  wait(2);
  assert.equal(familyOf(ada).name, 'Ada & Bora');
  assert.equal(familyOf(ada).head, 1);
  assert.equal(familyOf(bora).members.length, 2);
  wait(5);
  assert.equal(ada.messages('familyask').length, 1);
});

test('the name of a family of two has both names, but not that of a child and none that is cut off', () => {
  assert.equal(nameOfTwo('Ada', 'Bora', false), 'Ada & Bora');
  for (const [mate, isWithChild] of [
    ['Bora', true],
    ['Bartholomew', false],
  ] as const) {
    const name = nameOfTwo('Wilhelmina Bee', mate, isWithChild);
    assert.ok(name.includes('Wilhelmina Bee') && !name.includes(mate.slice(0, 3)), name);
    assert.ok([...name].length <= FAMILY_NAME_LENGTH, name);
  }
});

test('a no is a no, and without an answer the question comes once more', () => {
  const refused = createCompanions(FAMILY_OFFER.home);
  refused.wait(2);
  ask(refused.game, refused.bora, { do: 'decline' });
  assert.deepEqual(news(refused.ada).at(-1), ['declined', 'Bora']);
  refused.game.bonds.strengthen(refused.ada.entity, refused.bora.entity, 0, { seconds: 99_999 });
  refused.wait(3);
  assert.equal(refused.ada.messages('familyask').length, 1);

  const silent = createCompanions(FAMILY_OFFER.home);
  silent.wait(50);
  assert.equal(silent.ada.messages('familyask').length, 1);
  silent.game.bonds.strengthen(silent.ada.entity, silent.bora.entity, 0, { seconds: FAMILY_OFFER.home * 3 });
  silent.wait(50);
  silent.game.bonds.strengthen(silent.ada.entity, silent.bora.entity, 0, { seconds: 99_999 });
  silent.wait(3);
  assert.equal(silent.ada.messages('familyask').length, 2);
});

test('strangers are asked much later, guests never, and beside a child the grown-up is the head', () => {
  const strangers = createCompanions(FAMILY_OFFER.home);
  strangers.bora.client.ip = '8.8.8.8';
  strangers.wait(3);
  assert.equal(strangers.ada.lastMessage('familyask'), undefined);
  strangers.game.bonds.strengthen(strangers.ada.entity, strangers.bora.entity, 0, { seconds: FAMILY_OFFER.apart });
  strangers.wait(3);
  assert.ok(strangers.ada.lastMessage('familyask'));

  const guest = createCompanions(99_999, { guest: 1 });
  guest.wait(3);
  assert.equal(guest.ada.lastMessage('familyask'), undefined);

  const child = createCompanions(99_999, { child: 1 });
  (child.game.parties as any).partyOf.get(child.ada.account).members.reverse();
  child.wait(3);
  assert.equal(child.ada.lastMessage('familyask').head, 1);
  assert.equal(child.ada.lastMessage('familyask').child, 1, 'the page keeps the name of the child out of it');
  assert.equal(child.bora.lastMessage('familyask').child, undefined);
  ask(child.game, child.bora, { do: 'accept' });
  ask(child.game, child.ada, { do: 'accept', name: 'Ada family' });
  child.wait(2);
  assert.equal(familyOf(child.ada).head, 1);
  assert.equal(familyOf(child.bora).name, 'Ada family');
});

test('when one of the two has a family already, the other one is asked to join it', () => {
  const { game, ada, bora, wait } = createCompanions(99_999);
  ask(game, bora, { do: 'found', name: 'Reed' });
  wait(2);
  assert.equal(ada.lastMessage('familyask').name, 'Reed');
  assert.equal(bora.lastMessage('familyask').name, 'Reed');
  ask(game, ada, { do: 'accept' });
  ask(game, bora, { do: 'accept' });
  wait(2);
  assert.equal(familyOf(ada).name, 'Reed');
  assert.equal(familyOf(bora).head, 1);
});

// ---- chat and board ----

test('the chat of the family is for its members only, also for somebody who comes later', () => {
  const { game, members } = createFamily(['Ada', 'Bora']);
  const [ada, bora] = members as [Player, Player];
  const cem = join(game, 'Cem').acceptRules();
  const { token } = bora;
  bora.leave();
  ada.acceptRules();
  game.message(ada.client, { t: 'chat', ch: 'family', m: 'See you at eight' });
  const readBy = (player: Player) =>
    player.messages('chat').flatMap(({ l }) => l.filter(({ ch }: any) => ch === 'family').map(({ m }: any) => m));
  assert.deepEqual(readBy(ada), ['See you at eight']);
  assert.deepEqual(readBy(cem), []);
  assert.deepEqual(readBy(join(game, 'Bora', { token })), ['See you at eight']);
  game.message(cem.client, { t: 'chat', ch: 'family', m: 'Hello' });
  assert.equal(cem.lastMessage('chatno').why, 'single');
});

test('the board of the week: families with two members and some points, and no name that was reported', () => {
  const game = createGame();
  const { members: clover } = createFamily(['Ada', 'Bora'], game);
  const { members: reed } = createFamily(['Cem', 'Dora'], game);
  const { members: alone } = createFamily(['Ece'], game);
  game.gain(clover[0]!.entity, 'builder', 20);
  game.gain(reed[1]!.entity, 'builder', 30);
  game.gain(alone[0]!.entity, 'builder', 90);
  const boardFor = (player: Player) => {
    (game.families as any).board = null;
    game.message(player.client, { t: 'ranking', long: 1 });
    return player.lastMessage('ranking').families;
  };
  const board = boardFor(clover[0]!);
  assert.equal(board.families, 2);
  assert.deepEqual(
    board.top.map(({ points, members, here, me }: any) => [points, members, here, me]),
    [
      [300, 2, 2, undefined],
      [200, 2, 2, 1],
    ],
  );
  assert.deepEqual(board.me, { place: 2, points: 200 });
  assert.deepEqual(boardFor(alone[0]!).me, { place: 0, points: 900 });
  const { id } = board.top[0];
  const reporters = [...clover, alone[0]!];
  for (const [index, player] of reporters.entries()) {
    assert.equal(boardFor(player).top[0].name, 'Clover', `${index} reports are not enough`);
    ask(game, player, { do: 'report', id });
    ask(game, player, { do: 'report', id });
    assert.equal(lastNews(player), 'reported');
  }
  assert.equal(reporters.length, REPORTS_TO_HIDE);
  assert.equal(boardFor(clover[0]!).top[0].name, '');
  assert.equal(boardFor(reed[0]!).top[0].name, 'Clover', 'the family itself still sees it');
  assert.ok(game.families.rename(id, 'Reed'));
  assert.equal(boardFor(clover[0]!).top[0].name, 'Reed');
});

test('a name can be reported from the start page too, by everybody who has an account', () => {
  const { game, members } = createFamily(['Ada', 'Bora']);
  const [ada] = members as [Player];
  const cem = join(game, 'Cem');
  const { token } = cem;
  cem.leave();
  const id = game.store.families.idOf(ada.account);
  const visitor = new Player(game);
  const reports = () => game.families.get(id)!.reporters.length;
  ask(game, visitor, { do: 'report', id });
  ask(game, visitor, { do: 'report', id, token: 'nobody-has-this-token' });
  assert.equal(reports(), 0);
  ask(game, visitor, { do: 'report', id, token });
  ask(game, visitor, { do: 'report', id, token });
  assert.equal(reports(), 1);
  assert.equal(lastNews(visitor), 'reported');
  ask(game, visitor, { do: 'report', id, token: ada.token });
  assert.equal(reports(), 1, 'members do not report themselves');
});

// ---- order in the database ----

test('accounts that are deleted leave their family, and a family without members is deleted', () => {
  const { game, members } = createFamily(['Ada', 'Bora']);
  const [ada, bora] = members as [Player, Player];
  game.saveAll();
  const { store } = game;
  (store as any).db.prepare('DELETE FROM players WHERE id=?').run(bora.account);
  store.families.removeOrphans();
  const id = store.families.idOf(ada.account);
  assert.equal(store.families.get(id)!.members.length, 1);
  (store as any).db.prepare('DELETE FROM players').run();
  store.families.removeOrphans();
  assert.equal(store.families.count(), 0);
  assert.deepEqual(store.families.chronicle(id), []);
});

test('the admin can rename and dissolve a family', () => {
  const { game, members } = createFamily(['Ada', 'Bora']);
  const [ada, bora] = members as [Player, Player];
  const id = game.store.families.idOf(ada.account);
  assert.equal(game.families.rename(id, ''), false);
  assert.ok(game.families.dissolve(id));
  advance(game, 1.1);
  assert.equal(familyOf(ada), null);
  assert.equal(lastNews(bora), 'youRemoved');
  assert.equal(game.store.families.count(), 0);
});

test('the admin page: families with reports first, with their members, and what happens to them', () => {
  const { game, members } = createFamily(['Ada', 'Bora']);
  const [ada, bora] = members as [Player, Player];
  const [cem] = createFamily(['Cem'], game).members as [Player];
  game.gain(ada.entity, 'builder', 20);
  game.bonds.strengthen(ada.entity, bora.entity, BOND_STEPS[1]);
  game.bonds.save();
  bora.leave();
  const list = () => listFamilies(game).list;
  assert.deepEqual(
    list().map(({ name, weekPoints, reports }) => [name, weekPoints, reports]),
    [
      ['Clover', 200, 0],
      ['Clover', 0, 0],
    ],
  );
  assert.deepEqual(
    list()[0]!.members.map(({ name, here }) => [name, here]),
    [
      ['Ada', true],
      ['Bora', false],
    ],
  );
  const id = game.store.families.idOf(cem.account);
  ask(game, ada, { do: 'report', id });
  assert.deepEqual([list()[0]!.id, list()[0]!.reports, list()[0]!.isHidden], [id, 1, false]);

  const run = (message: unknown) => runCommand(game, readCommand(JSON.stringify(message))!);
  assert.deepEqual(run({ t: 'rename', id, name: 'https://somewhere.example' }), {
    t: 'done',
    what: 'rename',
    ok: false,
  });
  assert.deepEqual(run({ t: 'rename', id, name: 'Reed' }), { t: 'done', what: 'rename', ok: true });
  assert.equal(list().find((family) => family.id === id)!.reports, 0);
  advance(game, 1.1);
  assert.equal(familyOf(cem).name, 'Reed', 'the members hear of it');
  assert.equal(viewOf(game, cem).chronicle[0].k, 'renamed');
  assert.deepEqual(run({ t: 'dissolve', id }), { t: 'done', what: 'dissolve', ok: true });
  assert.deepEqual(run({ t: 'dissolve', id }), { t: 'done', what: 'dissolve', ok: false });
  assert.equal(listFamilies(game).count, 1);
  assert.deepEqual(
    game.journal
      .list()
      .filter(({ what }) => what.startsWith('family'))
      .map(({ what, name, note }) => [what, name, note]),
    [
      ['familyFounded', 'Ada', 'Clover'],
      ['familyFounded', 'Cem', 'Clover'],
      ['familyReported', 'Ada', 'Clover'],
      ['familyRenamed', '', 'Reed'],
      ['familyDissolved', '', 'Reed'],
    ],
  );
  const detail = describeAccount(game, ada.account)!;
  assert.deepEqual(detail.family, { name: 'Clover', level: 1 });
  assert.deepEqual(detail.bonds, [{ key: bora.account, name: 'Bora', step: 2 }]);
  assert.equal(describeAccount(game, cem.account)!.family, null);
});

test('a pair of hornets has no corner, and nothing goes wrong', () => {
  const game = createGame();
  const [hugo, hana] = joinAsPair(game, Kind.hornet);
  ask(game, hugo, { do: 'found', name: 'Nest' });
  invite(game, hugo, hana);
  ask(game, hana, { do: 'accept' });
  const { token } = hana;
  Object.assign(hana.entity, { age: 5 });
  hana.leave();
  const back = join(game, 'Hana', { token, kind: Kind.hornet });
  assert.ok(back.entity.isHornet);
  advance(game, 1.1);
  assert.equal(familyOf(back).members.length, 2);
});
