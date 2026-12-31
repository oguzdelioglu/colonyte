// Friends and blocked players: both lists stay in step, also when one of the two is away, and nobody notices a block.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Game } from '../../server/game.ts';
import { Kind } from '../../shared/constants.ts';
import { advance, createGame, Player } from './helpers.ts';

const say = (game: Game, player: Player, what: string, more: object = {}) =>
  game.message(player.client, { t: 'friends', do: what, ...more });
const invite = (game: Game, host: Player, guest: Player) =>
  game.message(host.client, { t: 'party', do: 'invite', id: guest.entity.id });
/** The list of a player as `name relation`. */
const listOf = (player: Player): string[] =>
  (player.lastMessage('friends')?.l ?? []).map(({ name, is }: any) => `${name} ${is}`).sort();
const entryOf = (player: Player, name: string) =>
  player.lastMessage('friends').l.find((entry: any) => entry.name === name);
const lastNews = (player: Player) => player.lastMessage('partynews')?.k;

function createPlayers(...names: string[]) {
  const game = createGame();
  return { game, players: names.map((name) => new Player(game).join({ name })) };
}
function befriend(game: Game, ada: Player, bora: Player) {
  advance(game, 1);
  say(game, ada, 'add', { id: bora.entity.id });
  say(game, bora, 'accept', { key: bora.lastMessage('friendask').key });
}

test('a question, a yes, and both have a friend', () => {
  const { game, players } = createPlayers('Ada', 'Bora');
  const [ada, bora] = players as [Player, Player];
  say(game, ada, 'add', { id: bora.entity.id });
  assert.deepEqual([listOf(ada), listOf(bora)], [['Bora asked'], ['Ada asks']]);
  assert.equal(bora.lastMessage('friendask').by, 'Ada');
  say(game, bora, 'accept', { key: bora.lastMessage('friendask').key });
  assert.deepEqual([listOf(ada), listOf(bora)], [['Bora friend'], ['Ada friend']]);
  assert.deepEqual([lastNews(ada), lastNews(bora)], ['friends', 'friends']);
  assert.equal(entryOf(ada, 'Bora').id, bora.entity.id);
  // neither the secret key nor anything made from it leaves the server
  assert.ok(!JSON.stringify(ada.received).includes(bora.token));
});

test('nobody becomes a friend without a yes', () => {
  const { game, players } = createPlayers('Ada', 'Bora');
  const [ada, bora] = players as [Player, Player];
  say(game, ada, 'add', { id: bora.entity.id });
  say(game, ada, 'accept', { key: entryOf(ada, 'Bora').key });
  assert.deepEqual(listOf(ada), ['Bora asked']);
  say(game, bora, 'remove', { key: bora.lastMessage('friendask').key });
  assert.deepEqual([listOf(ada), listOf(bora)], [[], []]);
  advance(game, 2);
  say(game, ada, 'add', { id: bora.entity.id });
  assert.equal(lastNews(ada), 'wait', 'whoever said no is not asked again at once');
  assert.equal(bora.messages('friendask').length, 1);
});

test('two who ask each other are friends, also a bee and a hornet', () => {
  const { game, players } = createPlayers('Ada');
  const [ada] = players as [Player];
  const vespa = new Player(game).join({ name: 'Vespa', kind: Kind.hornet });
  say(game, ada, 'add', { id: vespa.entity.id });
  say(game, vespa, 'add', { id: ada.entity.id });
  assert.deepEqual([listOf(ada), listOf(vespa)], [['Vespa friend'], ['Ada friend']]);
  assert.equal(entryOf(ada, 'Vespa').kind, Kind.hornet);
});

test('an answer and a farewell reach players who were away', () => {
  const { game, players } = createPlayers('Ada', 'Bora', 'Cem');
  const [ada, bora, cem] = players as [Player, Player, Player];
  say(game, ada, 'add', { id: bora.entity.id });
  const { token } = ada;
  ada.leave();
  advance(game, 1);
  say(game, bora, 'accept', { key: bora.lastMessage('friendask').key });
  assert.equal(entryOf(bora, 'Ada').id, 0, 'shown as absent');
  const back = new Player(game).join({ token, name: 'Ada' });
  assert.deepEqual(listOf(back), ['Bora friend']);
  assert.equal(lastNews(back), 'friends');
  befriend(game, back, cem);
  back.leave();
  advance(game, 1);
  say(game, cem, 'remove', { key: entryOf(cem, 'Ada').key });
  const again = new Player(game).join({ token, name: 'Ada' });
  assert.deepEqual(listOf(again), ['Bora friend']);
});

test('friends are remembered after a restart and hear of each other after a longer absence', () => {
  const { game, players } = createPlayers('Ada', 'Bora');
  const [ada, bora] = players as [Player, Player];
  befriend(game, ada, bora);
  game.saveAll(true);
  const next = createGame({ store: game.store });
  const ada2 = new Player(next).join({ token: ada.token, name: 'Ada' });
  advance(next, 130);
  const bora2 = new Player(next).join({ token: bora.token, name: 'Bora' });
  assert.deepEqual([listOf(ada2), listOf(bora2)], [['Bora friend'], ['Ada friend']]);
  assert.equal(lastNews(ada2), 'friendHere');
  const before = ada2.messages('partynews').length;
  bora2.leave();
  advance(next, 5);
  new Player(next).join({ token: bora.token, name: 'Bora' });
  assert.equal(ada2.messages('partynews').length, before, 'a lost connection is no news');
});

test('blocked players cannot invite, ask or follow a link, and are not told why', () => {
  const { game, players } = createPlayers('Ada', 'Bora');
  const [ada, bora] = players as [Player, Player];
  befriend(game, ada, bora);
  advance(game, 1);
  invite(game, ada, bora);
  assert.equal(bora.messages('invited').length, 1);
  say(game, bora, 'block', { id: ada.entity.id });
  assert.deepEqual([listOf(ada), listOf(bora)], [[], ['Ada blocked']]);
  game.message(bora.client, { t: 'party', do: 'accept' });
  assert.equal(lastNews(bora), 'gone', 'the open invitation is over');
  advance(game, 40);
  invite(game, ada, bora);
  assert.equal(lastNews(ada), 'closed');
  assert.equal(bora.messages('invited').length, 1);
  advance(game, 60);
  say(game, ada, 'add', { id: bora.entity.id });
  assert.equal(lastNews(ada), 'friendAsked');
  assert.equal(bora.messages('friendask').length, 1);
  assert.equal(entryOf(bora, 'Ada').id, 0);
  game.message(bora.client, { t: 'party', do: 'list' });
  assert.deepEqual(bora.lastMessage('people').l, []);

  const { token } = ada;
  ada.leave();
  const guest = new Player(game).join({ token, name: 'Ada', with: bora.lastMessage('welcome').inv });
  advance(game, 1);
  assert.equal(bora.messages('party').length, 0);

  say(game, bora, 'unblock', { key: entryOf(bora, 'Ada').key });
  advance(game, 40);
  invite(game, guest, bora);
  assert.equal(bora.messages('invited').length, 2);
});

test('a player decides who can send invitations: everyone, friends, nobody', () => {
  const { game, players } = createPlayers('Ada', 'Bora', 'Cem');
  const [ada, bora, cem] = players as [Player, Player, Player];
  befriend(game, ada, bora);
  say(game, bora, 'inviters', { who: 'friends' });
  assert.equal(bora.lastMessage('friends').who, 'friends');
  invite(game, cem, bora);
  assert.equal(lastNews(cem), 'closed');
  invite(game, ada, bora);
  assert.equal(bora.lastMessage('invited').by, 'Ada');
  game.message(bora.client, { t: 'party', do: 'decline' });
  say(game, bora, 'inviters', { who: 'none' });
  advance(game, 200);
  invite(game, ada, bora);
  assert.equal(lastNews(ada), 'closed');
  assert.equal(bora.messages('invited').length, 1);
});

test('nonsense does nothing', () => {
  const { game, players } = createPlayers('Ada');
  const [ada] = players as [Player];
  for (const more of [{}, { key: '' }, { key: 'x' }, { id: ada.entity.id }, { id: 60000 }, { who: 'x' }])
    for (const what of ['add', 'accept', 'remove', 'block', 'unblock', 'inviters', '']) say(game, ada, what, more);
  assert.deepEqual(listOf(ada), []);
  assert.equal(ada.lastMessage('friends').who, 'all');
});
