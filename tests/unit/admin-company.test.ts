// Who plays with whom on the admin page. The server tells it: two at one screen, the parties with their leaders, and what
// somebody does together with others. The page puts it into groups, and finds room for the names on the map.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPANIES, Company } from '../../client/src/admin/company.ts';
import { NAME_HEIGHT, placeNames } from '../../client/src/admin/map-names.ts';
import { Keeper } from '../../client/src/admin/rows.ts';
import { describeAccount } from '../../server/admin/accounts.ts';
import { describeNow } from '../../server/admin/state.ts';
import { ESCORT } from '../../server/duty/types.ts';
import { PLAIN } from '../../server/duty.ts';
import type { Game } from '../../server/game.ts';
import type { AdminParty, AdminPerson } from '../../shared/admin.ts';
import { BOND_STEPS } from '../../shared/bond.ts';
import { begin, beginChapter, startCouple } from './couple.ts';
import { advance, createGame, joinAsPair, makeExperienced, Player } from './helpers.ts';

const SCREEN = 'the-code-of-a-screen';

/** A page that has told at which screen it is. */
function openPage(game: Game, screen = ''): Player {
  const player = new Player(game);
  player.client.origin = { ...player.client.origin, screen };
  return player;
}
const codeOf = (player: Player): string => player.lastMessage('welcome').inv;
const rowOf = (game: Game, { account }: Player) => describeNow(game).people.find(({ key }) => key === account)!;
const taskOf = (game: Game, player: Player) => rowOf(game, player).task!;

// ---- what the server tells ----

test('two at one screen have the same mark, from the start screen on and after a lost connection', () => {
  const game = createGame({ bees: 0 });
  const marks = () => describeNow(game).people.map(({ screenKey }) => screenKey);
  const [maya, elif] = [openPage(game, SCREEN), openPage(game, SCREEN)];
  openPage(game, 'another-screen');
  openPage(game);
  const [mark] = marks();
  assert.match(mark!, /^[0-9a-f]{12}$/);
  assert.deepEqual(marks(), [mark, mark, '', ''], 'whoever sits there alone has no mark');

  maya.join({ name: 'Maya' });
  elif.join({ name: 'Elif', beside: codeOf(maya) });
  assert.deepEqual(marks(), [mark, mark, '', '']);
  const { token } = elif;
  elif.leave();
  assert.deepEqual(marks(), ['', '', '']);
  openPage(game, SCREEN).join({ name: 'Elif', token });
  assert.deepEqual(marks(), [mark, '', '', mark]);
});

test('the code of a screen stays on the server', () => {
  const game = createGame({ bees: 0 });
  const [maya, elif] = [openPage(game, SCREEN), openPage(game, SCREEN)];
  openPage(game, 'another-screen');
  maya.join({ name: 'Maya' });
  elif.join({ name: 'Elif', beside: codeOf(maya) });
  for (const told of [describeNow(game), describeAccount(game, maya.account)]) {
    const text = JSON.stringify(told);
    for (const secret of [SCREEN, 'another-screen', maya.token, elif.token]) assert.ok(!text.includes(secret), secret);
  }
  assert.ok(!('protocol' in describeNow(game).people[0]!) && !('screen' in describeNow(game).people[0]!));
});

test('a party: the leader first, since when, whether the tasks are shared, and who is away for how long', () => {
  const game = createGame({ bees: 0 });
  const [ada, bora] = joinAsPair(game);
  const party = () => describeNow(game).parties[0]!;
  advance(game, 1, [ada, bora]);
  const both = [ada, bora].map(({ account, entity }) => ({ key: account, name: entity.name, away: 0 }));
  assert.deepEqual([party().members, party().shares], [both, false]);
  assert.ok(Math.abs(Date.now() - party().since) < 5000);

  game.message(bora.client, { t: 'party', do: 'share', on: 1 });
  assert.equal(party().shares, true);
  const { id, since } = party();

  ada.leave();
  assert.equal(party().members[0]!.away, 1, 'away from the first moment on');
  advance(game, 10, [bora]);
  assert.deepEqual(party().members, [{ ...both[0]!, away: 10 }, both[1]], 'the leader keeps the place');
  assert.deepEqual([party().id, party().since], [id, since]);

  bora.leave();
  assert.deepEqual(describeNow(game).parties, [], 'nobody is here');
});

test('when the leader leaves the party the next one leads', () => {
  const game = createGame({ bees: 0 });
  const [ada, bora] = joinAsPair(game);
  const cem = new Player(game).join({ name: 'Cem' });
  game.message(bora.client, { t: 'party', do: 'invite', id: cem.entity.id });
  game.message(cem.client, { t: 'party', do: 'accept' });
  const names = () => describeNow(game).parties.map(({ members }) => members.map(({ name }) => name));
  assert.deepEqual(names(), [['Ada', 'Bora', 'Cem']]);
  game.message(ada.client, { t: 'party', do: 'leave' });
  assert.deepEqual(names(), [['Bora', 'Cem']]);
  game.message(cem.client, { t: 'party', do: 'leave' });
  assert.deepEqual(names(), [], 'one is no party');
});

test('a task names those who do it together: tasks for two, chapters and shared work', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  const withWhom = () => [ada, bora].map((player) => taskOf(game, player).with);
  assert.deepEqual(withWhom(), [[], []], 'everyone does something else');
  const mates = [[bora.account], [ada.account]];
  begin(couple, 'carry');
  assert.deepEqual(withWhom(), mates);

  const friends = startCouple();
  beginChapter(friends, ['sister', 0]);
  const { k, tale, with: friend } = taskOf(friends.game, friends.ada);
  assert.deepEqual([k, tale, friend], ['trail', ['sister', 0], [friends.bora.account]]);

  const sharing = startCouple();
  sharing.game.message(sharing.ada.client, { t: 'party', do: 'share', on: 1 });
  advance(sharing.game, 1, sharing.both);
  assert.deepEqual(
    sharing.both.map((player) => taskOf(sharing.game, player).with),
    [[sharing.bora.account], [sharing.ada.account]],
  );
});

test('whoever accompanies a beginner is with the beginner, and the task tells in which lesson', () => {
  const game = createGame({ bees: 0 });
  game.events.next = 1e9;
  const ada = openPage(game, SCREEN).join({ name: 'Ada' });
  game.emerge(ada.entity);
  makeExperienced(ada.entity);
  Object.assign(ada.entity, { age: 22 });
  ada.entity.duty = { k: 'nectar', goal: 24, n: 6, job: 'forager', step: PLAIN };
  const bora = openPage(game, SCREEN).join({ name: 'Bora', beside: codeOf(ada) });
  const { k, their, with: beginner } = taskOf(game, ada);
  assert.deepEqual([k, their, beginner], [ESCORT, ['emerge', 0], [bora.account]]);
  const lesson = taskOf(game, bora);
  assert.deepEqual([lesson.k, lesson.with, lesson.their], ['emerge', [], undefined]);
  const company = new Company(describeNow(game));
  assert.equal(company.hostOf([rowOf(game, ada), rowOf(game, bora)])?.key, bora.account, 'the card shows the lesson');
});

test('the window of a player tells how strong the bond with everyone in the party is, also while nobody is here', () => {
  const game = createGame({ bees: 0 });
  const [ada, bora] = joinAsPair(game);
  game.bonds.strengthen(ada.entity, bora.entity, BOND_STEPS[1]!);
  const mates = () => describeAccount(game, ada.account)!.party;
  assert.deepEqual(mates(), [{ key: bora.account, name: 'Bora', step: 2 }]);
  for (const player of [ada, bora]) player.leave();
  assert.deepEqual(mates(), [{ key: bora.account, name: 'Bora', step: 2 }]);
});

// ---- groups ----

const SOMEBODY: Omit<AdminPerson, 'id'> = {
  key: '',
  name: '',
  kind: 0,
  state: 'playing',
  age: 1,
  hp: 100,
  energy: 90,
  heat: 36,
  x: 0,
  z: 0,
  inside: false,
  mode: 0,
  task: null,
  lives: 0,
  points: 0,
  idle: 0,
  ping: 20,
  since: 0,
  lang: 'en',
  device: '',
  country: '',
  ip: '10.0.0.1',
  networkKey: 'home',
  screenKey: '',
  source: '',
  referrer: '',
  campaign: '',
  invited: false,
};
/** Everyone has come one second after the one before. */
const connect = (...people: Partial<AdminPerson>[]): AdminPerson[] =>
  people.map((changes, index) => ({
    ...SOMEBODY,
    id: index + 1,
    name: changes.key ?? '',
    state: changes.key ? 'playing' : 'menu',
    since: index * 1000,
    ...changes,
  }));
const agree = (id: string, ...keys: string[]): AdminParty => ({
  id,
  since: 0,
  shares: false,
  members: keys.map((key) => ({ key, name: key, away: 0 })),
});
const doing = (k: string, ...others: string[]): AdminPerson['task'] => ({
  k,
  step: PLAIN,
  n: 0,
  goal: 1,
  with: others,
});
/** The groups as text: 'party: name+name name, missing'. */
const groupsOf = ({ groups }: Company) =>
  groups.map(({ party, screens, missing }) => {
    const cards = screens.map((card) => card.map(({ name, id }) => name || `visitor ${id}`).join('+')).join(' ');
    return [party ? `${party.id}: ${cards}` : cards, ...missing.map(({ name }) => `${name} is away`)].join(', ');
  });

test('those who belong together come first, the newest before the others, and whoever waits at the start comes last', () => {
  const people = connect(
    { key: 'ada' },
    { key: 'bora' },
    { screenKey: 'sofa' },
    { screenKey: 'sofa' },
    {},
    { key: 'cem' },
    { key: 'deniz', screenKey: 'desk' },
    { key: 'elif', screenKey: 'desk' },
  );
  const company = new Company({ people, parties: [agree('first', 'bora', 'ada')] });
  assert.deepEqual(groupsOf(company), ['deniz+elif', 'first: bora ada', 'cem', 'visitor 3+visitor 4', 'visitor 5']);
  assert.equal(company.couples, 2);
});

test('a party: the leader first, also when the other half of the screen has come before, and those who are away', () => {
  const people = connect({ key: 'elif', screenKey: 'sofa' }, { key: 'cem' }, { key: 'maya', screenKey: 'sofa' });
  const company = new Company({ people, parties: [agree('friends', 'maya', 'cem', 'deniz', 'elif')] });
  assert.deepEqual(groupsOf(company), ['friends: maya+elif cem, deniz is away']);
  const leaders = people.filter((person) => company.isLeader(person)).map(({ key }) => key);
  assert.deepEqual(leaders, ['maya']);
  assert.deepEqual(
    company.besideOf(people[0]!).map(({ key }) => key),
    ['maya'],
  );
});

test('two at one screen in two parties stand in their own ones, and know of each other', () => {
  const people = connect(
    { key: 'ada' },
    { key: 'maya', screenKey: 'sofa' },
    { key: 'elif', screenKey: 'sofa' },
    { key: 'bora' },
  );
  const company = new Company({ people, parties: [agree('bees', 'ada', 'maya'), agree('hornets', 'elif', 'bora')] });
  assert.deepEqual(groupsOf(company).sort(), ['bees: ada maya', 'hornets: elif bora']);
  assert.deepEqual(company.besideOf(people[1]!), [people[2]]);
  assert.equal(company.couples, 1);
});

test('a second page of the same player at the start screen takes no place in the party', () => {
  const people = connect({ key: 'ada' }, { key: 'bora' }, { key: 'ada', state: 'menu' });
  const company = new Company({ people, parties: [agree('friends', 'ada', 'bora')] });
  assert.deepEqual(groupsOf(company), ['friends: ada bora', 'ada']);
  assert.equal(company.connectionOf('ada'), people[0]);
  assert.deepEqual([company.fits(people[0]!, 'party'), company.fits(people[2]!, 'alone')], [true, true]);
});

test('the filter: couples, members of a party, and whoever plays alone', () => {
  const people = connect(
    { key: 'ada' },
    { key: 'bora' },
    { key: 'maya', screenKey: 'sofa' },
    { key: 'elif', screenKey: 'sofa' },
    { screenKey: 'desk' },
    { screenKey: 'desk' },
    { key: 'cem' },
    {},
  );
  const company = new Company({ people, parties: [agree('one', 'ada', 'bora'), agree('two', 'maya', 'elif')] });
  const numbers = COMPANIES.map((name) => people.filter((person) => company.fits(person, name)).length);
  assert.deepEqual(numbers, [8, 4, 4, 2]);
});

test('the task of a card is told once if all of them do it, and not if one of them does something else', () => {
  const [maya, elif] = connect(
    { key: 'maya', task: doing('carry', 'elif') },
    { key: 'elif', task: doing('carry', 'maya') },
  );
  const host = (...people: AdminPerson[]) => new Company({ people, parties: [] }).hostOf(people)?.key;
  assert.equal(host(maya!, elif!), 'maya');
  assert.equal(host(maya!, { ...elif!, task: null }), 'maya', 'one of them names the other');
  assert.equal(host({ ...maya!, task: doing('nectar') }, { ...elif!, task: doing('pollen') }), undefined);
  assert.equal(host({ ...maya!, task: null }, { ...elif!, task: null }), undefined);
});

// ---- small helpers of the page ----

test('the names on the map never lie on each other, and none leaves the map', () => {
  const side = 300;
  const crowd = Array.from({ length: 12 }, (_, index) => ({ x: 150, y: 150, width: 30 + index * 4 }));
  const corners = [
    { x: 0, y: 0, width: 60 },
    { x: side, y: 2, width: 90 },
    { x: 1, y: side, width: 50 },
    { x: side - 1, y: side, width: 70 },
  ];
  const names = [...crowd, ...corners];
  const places = placeNames(names, side);
  places.forEach(({ x, y }, index) => {
    const { width } = names[index]!;
    assert.ok(x - width / 2 >= 0 && x + width / 2 <= side, `name ${index} leaves the map at the side`);
    assert.ok(y - NAME_HEIGHT / 2 >= 0 && y + NAME_HEIGHT / 2 <= side, `name ${index} leaves the map above or below`);
    for (const [other, place] of places.slice(0, index).entries()) {
      const isBeside = Math.abs(place.x - x) >= (width + names[other]!.width) / 2;
      assert.ok(isBeside || Math.abs(place.y - y) >= NAME_HEIGHT - 1, `names ${other} and ${index}`);
    }
  });
});

test('the parts of a list stay the same as long as somebody asks for them', () => {
  const keeper = new Keeper<string, object>();
  const [ada, bora] = ['ada', 'bora'].map((key) => keeper.get(key, () => ({ key })));
  keeper.tidy();
  assert.equal(
    keeper.get('ada', () => ({})),
    ada,
  );
  keeper.tidy();
  assert.deepEqual([...keeper.values()], [ada]);
  assert.notEqual(
    keeper.get('bora', () => ({})),
    bora,
  );
});
