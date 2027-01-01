// Who may use the chat: the age groups, the countries where it opens later, the rules before the first message, and what
// the server keeps about somebody who is too young.
import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { describeNow } from '../../server/admin/state.ts';
import {
  AGE_GROUPS,
  type AgeGroup,
  chatAge,
  chatGate,
  groupOf,
  groupOfBirth,
  isTooYoung,
} from '../../shared/chat-rules.ts';
import { createGame, Player } from './helpers.ts';

const DAY_MS = 86_400_000;
const ADDRESS = '203.0.113.5';

test('an age belongs to the last group that begins before it', () => {
  const expected: [number, AgeGroup][] = [
    [0, 0],
    [12, 0],
    [13, 13],
    [14, 14],
    [15, 15],
    [16, 16],
    [17, 16],
    [18, 18],
    [93, 18],
    [-4, 0],
  ];
  for (const [age, group] of expected) assert.equal(groupOf(age), group, `${age} years`);
  for (const group of AGE_GROUPS) assert.equal(groupOf(group), group);
});

test('the year is enough when both possible ages belong to the same group, otherwise the month decides', () => {
  const june = new Date(2027, 5, 15);
  assert.equal(groupOfBirth(june, 1980), 18);
  assert.equal(groupOfBirth(june, 2010), 16, '16 or 17');
  assert.equal(groupOfBirth(june, 2018), 0);
  for (const year of [2009, 2011, 2012, 2013, 2014]) assert.equal(groupOfBirth(june, year), null, `${year}`);
  assert.equal(groupOfBirth(june, 2014, 5), 13, 'the birthday was in May');
  assert.equal(groupOfBirth(june, 2014, 6), 0, 'the birthday may be still to come this month');
  assert.equal(groupOfBirth(june, 2014, 7), 0);
  // at the beginning of a year hardly anybody has had a birthday
  const january = new Date(2027, 0, 1);
  assert.equal(groupOfBirth(january, 2014, 12), 0);
  assert.equal(groupOfBirth(january, 2013, 12), 13);
});

test('the chat opens with 13, in some countries later', () => {
  for (const country of ['', 'TR', 'US', 'GB', 'T1']) assert.equal(chatAge(country), 13, country);
  assert.deepEqual(['KR', 'FR', 'DE', 'BR'].map(chatAge), [14, 15, 16, 18]);
  const answer = { age: 15 as const, at: 0 };
  assert.deepEqual(
    ['TR', 'FR', 'DE', 'BR'].map((country) => chatGate(answer, country, 1)),
    ['open', 'open', 'closed', 'closed'],
  );
  assert.equal(chatGate(undefined, 'TR', 1), 'ask');
  assert.equal(isTooYoung(undefined, 'BR'), false, 'nobody has said anything');
});

const say = (player: Player, text: string) =>
  player.client.game.message(player.client, { t: 'chat', ch: 'all', m: text });
const textsOf = (player: Player): string[] =>
  player.messages('chat').flatMap(({ l }) => l.flatMap(({ m }: { m?: string }) => m ?? []));

function join(name: string, country = 'TR', options: Record<string, unknown> = {}) {
  const player = new Player(createGame());
  return enter(player, name, country, options);
}
function enter(player: Player, name: string, country: string, options: Record<string, unknown> = {}) {
  player.client.ip = ADDRESS;
  player.client.origin = { ...player.client.origin, country };
  return player.join({ name, ...options });
}
const addressesOf = (player: Player) => player.client.game.store.visits.of(player.account, 9).map(({ ip }) => ip);
/** The addresses that the admin sees with a player who is connected: among those who are online, and in the journal. */
const addressesShownFor = (player: Player) => {
  const { game } = player.client;
  const shown = [...describeNow(game).people, ...game.journal.list()].filter(({ key }) => key === player.account);
  return [...new Set(shown.map(({ ip }) => ip))];
};

test('nothing is sent before the rules are accepted, and only the age group is stored', () => {
  const ada = join('Ada');
  assert.deepEqual(ada.lastMessage('chatgate'), { t: 'chatgate', is: 'ask', from: 13 });
  say(ada, 'hello');
  assert.equal(ada.lastMessage('chatno').why, 'rules');
  assert.deepEqual(textsOf(ada), []);
  ada.acceptRules(17);
  assert.equal(ada.lastMessage('chatgate').is, 'open');
  say(ada, 'hello again');
  assert.deepEqual(textsOf(ada), ['hello again']);
  const { chat } = ada.client.game.profileOf(ada.account)!.meta;
  assert.deepEqual(Object.keys(chat!).sort(), ['age', 'at']);
  assert.equal(chat!.age, 16);
  // the answer belongs to the account, not to the page
  const again = enter(new Player(ada.client.game), 'Ada', 'TR', { token: ada.token });
  assert.equal(again.lastMessage('chatgate').is, 'open');
});

test('for somebody who is too young the chat is closed, and the address of the visit is forgotten', () => {
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 10) });
  try {
    const mina = join('Mina');
    const { game } = mina.client;
    const ada = enter(new Player(game), 'Ada', 'TR').acceptRules();
    assert.deepEqual(addressesOf(mina), [ADDRESS]);
    mina.acceptRules(12);
    assert.deepEqual(addressesShownFor(mina), ['']);
    assert.deepEqual(addressesShownFor(ada), [ADDRESS]);
    assert.deepEqual(mina.lastMessage('chatgate'), { t: 'chatgate', is: 'closed', from: 13, young: 1 });
    assert.deepEqual(addressesOf(mina), ['']);
    say(ada, 'can you read this?');
    say(mina, 'let me in');
    assert.deepEqual(textsOf(mina), []);
    assert.deepEqual(textsOf(ada), ['can you read this?']);
    // another year does not open it
    mina.acceptRules(30);
    assert.equal(mina.lastMessage('chatgate').is, 'closed');
    // nor does another visit
    const { token } = mina;
    mina.leave();
    mock.timers.tick(2 * DAY_MS);
    const again = enter(new Player(game), 'Mina', 'TR', { token });
    assert.equal(again.lastMessage('chatgate').is, 'closed');
    assert.deepEqual(addressesOf(again), ['', '']);
    // a month later the question comes again
    mock.timers.tick(30 * DAY_MS);
    again.acceptRules(13);
    assert.deepEqual(again.lastMessage('chatgate'), { t: 'chatgate', is: 'open', from: 13 });
  } finally {
    mock.timers.reset();
  }
});

test('the country of the connection decides, not the one of the first visit', () => {
  const lena = join('Lena', 'DE').acceptRules(14);
  assert.deepEqual(lena.lastMessage('chatgate'), { t: 'chatgate', is: 'closed', from: 16, young: 1 });
  const { game } = lena.client;
  const { token } = lena;
  lena.leave();
  const abroad = enter(new Player(game), 'Lena', 'TR', { token });
  assert.deepEqual(abroad.lastMessage('chatgate'), { t: 'chatgate', is: 'open', from: 13 });
});

test('the profile of a child cannot accept anything, and turning a profile into one forgets the addresses', () => {
  const child = join('Mina', 'TR', { child: 1 }).acceptRules();
  assert.equal(child.client.game.profileOf(child.account)!.meta.chat, undefined);
  assert.deepEqual(addressesShownFor(child), ['']);
  const ada = join('Ada').acceptRules();
  assert.deepEqual(addressesOf(ada), [ADDRESS]);
  assert.deepEqual(addressesShownFor(ada), [ADDRESS]);
  ada.client.game.message(ada.client, { t: 'account', do: 'child', token: ada.token, on: 1 });
  assert.deepEqual(addressesOf(ada), ['']);
  assert.deepEqual(addressesShownFor(ada), ['']);
});
