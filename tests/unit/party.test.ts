// Parties: invitations, who sees whom, leaving, reconnecting, new lives, and a restart of the server.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Game } from '../../server/game.ts';
import { Kind } from '../../shared/constants.ts';
import { INVITATION_SECONDS, MateState, PARTY_SIZE } from '../../shared/party.ts';
import { advance, createGame, Player } from './helpers.ts';

const say = (game: Game, player: Player, what: string, more: object = {}) =>
  game.message(player.client, { t: 'party', do: what, ...more });
const membersOf = (player: Player): string[] => (player.lastMessage('party')?.l ?? []).map(({ name }: any) => name);
const lastNews = (player: Player) => player.lastMessage('partynews')?.k;

function createPlayers(game: Game, ...names: string[]) {
  return names.map((name) => new Player(game).join({ name }));
}
function unite(game: Game, host: Player, guest: Player) {
  advance(game, 2);
  say(game, host, 'invite', { id: guest.entity.id });
  say(game, guest, 'accept');
  advance(game, 1);
}

test('an invitation, a yes, and both see where the other one is', () => {
  const game = createGame();
  const [ada, bora, cem] = createPlayers(game, 'Ada', 'Bora', 'Cem') as [Player, Player, Player];
  say(game, ada, 'list');
  assert.deepEqual(
    ada
      .lastMessage('people')
      .l.map(({ name }: any) => name)
      .sort(),
    ['Bora', 'Cem'],
  );
  say(game, ada, 'invite', { id: bora.entity.id });
  assert.equal(bora.lastMessage('invited').by, 'Ada');
  assert.equal(lastNews(ada), 'invited');
  assert.equal(cem.lastMessage('invited'), undefined);
  say(game, bora, 'accept');
  bora.entity.hp = 40;
  advance(game, 1);
  assert.deepEqual(membersOf(ada), ['Ada', 'Bora']);
  assert.deepEqual(membersOf(bora), ['Ada', 'Bora']);
  assert.equal(membersOf(cem).length, 0);
  const [[n, x, , , hp, state]] = ada.lastMessage('mates').l;
  assert.equal(n, 2);
  assert.ok(Math.abs(x - bora.entity.body.x) < 2);
  assert.ok(Math.abs(hp - 40) < 3);
  assert.equal(state, MateState.inside);
});

test('no, silence and repeated questions', () => {
  const game = createGame();
  const [ada, bora] = createPlayers(game, 'Ada', 'Bora') as [Player, Player];
  say(game, ada, 'invite', { id: bora.entity.id });
  say(game, bora, 'decline');
  assert.equal(lastNews(ada), 'declined');
  advance(game, 40);
  say(game, ada, 'invite', { id: bora.entity.id });
  assert.equal(lastNews(ada), 'wait', 'whoever said no is left alone');
  assert.equal(bora.messages('invited').length, 1);
  say(game, bora, 'invite', { id: ada.entity.id });
  advance(game, INVITATION_SECONDS + 1);
  say(game, ada, 'accept');
  assert.equal(lastNews(ada), 'gone', 'too late');
  advance(game, 1);
  assert.equal(membersOf(ada).length, 0);
});

test('two who ask each other are together', () => {
  const game = createGame();
  const [ada, bora] = createPlayers(game, 'Ada', 'Bora') as [Player, Player];
  say(game, ada, 'invite', { id: bora.entity.id });
  say(game, bora, 'invite', { id: ada.entity.id });
  advance(game, 1);
  assert.deepEqual(membersOf(bora), ['Ada', 'Bora']);
});

test('a party has a limited size, and nobody can be in two', () => {
  const game = createGame();
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const players = createPlayers(game, ...names);
  const [host, ...guests] = players as [Player, ...Player[]];
  for (const guest of guests.slice(0, PARTY_SIZE - 1)) unite(game, host, guest);
  assert.equal(membersOf(host).length, PARTY_SIZE);
  advance(game, 2);
  say(game, host, 'invite', { id: guests.at(-1)!.entity.id });
  assert.equal(lastNews(host), 'full');
  say(game, guests.at(-1)!, 'invite', { id: guests[0]!.entity.id });
  assert.equal(lastNews(guests.at(-1)!), 'busy');
});

test('leaving, being removed by the leader, and the end of the party', () => {
  const game = createGame();
  const [ada, bora, cem] = createPlayers(game, 'Ada', 'Bora', 'Cem') as [Player, Player, Player];
  unite(game, ada, bora);
  unite(game, ada, cem);
  say(game, bora, 'remove', { n: 3 });
  advance(game, 1);
  assert.equal(membersOf(ada).length, 3, 'only the leader can do it');
  say(game, ada, 'remove', { n: 2 });
  assert.equal(lastNews(bora), 'youRemoved');
  advance(game, 1);
  assert.deepEqual([membersOf(ada), membersOf(bora)], [['Ada', 'Cem'], []]);
  say(game, ada, 'leave');
  advance(game, 1);
  assert.deepEqual([membersOf(ada), membersOf(cem)], [[], []]);
  assert.equal(lastNews(cem), 'left');
});

test('a lost connection and a new life keep the party, a long absence ends it', () => {
  const game = createGame();
  const [ada, bora] = createPlayers(game, 'Ada', 'Bora') as [Player, Player];
  unite(game, ada, bora);
  const { token } = bora;
  bora.leave();
  advance(game, 2);
  assert.equal(ada.lastMessage('party').l[1].id, 0, 'shown as absent');
  const back = new Player(game).join({ token, name: 'Bora' });
  advance(game, 1);
  assert.deepEqual(membersOf(back), ['Ada', 'Bora']);
  assert.equal(ada.lastMessage('party').l[1].id, back.entity.id);
  back.entity.cause = 'age';
  game.fall(back.entity, null);
  game.message(back.client, { t: 'reborn', trait: '', kind: Kind.bee });
  advance(game, 1);
  assert.equal(ada.lastMessage('party').l[1].id, back.entity.id);
  back.leave();
  advance(game, 310);
  assert.equal(membersOf(ada).length, 0);
});

test('hornets and bees do not get together, a change of side ends the membership', () => {
  const game = createGame();
  const players = createPlayers(game, 'Ada', 'Bora', 'C', 'D', 'E', 'F', 'G');
  const [ada, bora] = players as [Player, Player];
  const vespa = new Player(game).join({ name: 'Vespa', kind: Kind.hornet });
  say(game, ada, 'invite', { id: vespa.entity.id });
  assert.equal(lastNews(ada), 'gone');
  unite(game, ada, bora);
  const { token } = bora;
  bora.leave();
  vespa.leave();
  const changed = new Player(game).join({ token, name: 'Bora', kind: Kind.hornet });
  assert.equal(changed.entity.kind, Kind.hornet);
  advance(game, 1);
  assert.equal(membersOf(ada).length, 0);
});

test('the link of a friend leads into the party of the friend', () => {
  const game = createGame();
  const [ada] = createPlayers(game, 'Ada') as [Player];
  const bora = new Player(game).join({ name: 'Bora', with: ada.lastMessage('welcome').inv });
  advance(game, 1);
  assert.deepEqual(membersOf(bora), ['Ada', 'Bora']);
});

test('after a restart of the server the members find each other again', () => {
  const game = createGame();
  const [ada, bora] = createPlayers(game, 'Ada', 'Bora') as [Player, Player];
  unite(game, ada, bora);
  game.saveAll(true);
  const next = createGame({ store: game.store });
  const [ada2, bora2] = [ada, bora].map(({ token }, index) =>
    new Player(next).join({ token, name: index ? 'Bora' : 'Ada' }),
  ) as [Player, Player];
  advance(next, 1);
  assert.deepEqual(membersOf(ada2), ['Ada', 'Bora']);
  assert.deepEqual(membersOf(bora2), ['Ada', 'Bora']);
});

test('nonsense does nothing', () => {
  const game = createGame();
  const [ada] = createPlayers(game, 'Ada') as [Player];
  for (const more of [{}, { id: 'x' }, { id: -1 }, { id: ada.entity.id }, { id: { a: 1 } }, { n: null }])
    for (const what of ['invite', 'accept', 'decline', 'leave', 'remove', 'toString', '']) say(game, ada, what, more);
  advance(game, 1);
  assert.equal(membersOf(ada).length, 0);
});
