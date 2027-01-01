// The chat: who reads what, the news, what is not sent, and order: silence after reports and by the operators.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Game } from '../../server/game.ts';
import { cleanMessage, hasLink } from '../../server/words.ts';
import { type Channel, type ChatLine, MAX_CHAT_LENGTH } from '../../shared/chat.ts';
import { Kind } from '../../shared/constants.ts';
import { advance, createGame, Player } from './helpers.ts';

const say = (player: Player, text: string, ch: Channel = 'all') =>
  player.client.game.message(player.client, { t: 'chat', ch, m: text });
/** Everything the player has read since joining, without the history. */
const linesOf = (player: Player): ChatLine[] =>
  player
    .messages('chat')
    .filter(({ old }: any) => !old)
    .flatMap(({ l }: any) => l);
const textsOf = (player: Player) => linesOf(player).flatMap(({ m }) => (m === undefined ? [] : [m]));
const newsOf = (player: Player) => linesOf(player).flatMap(({ what }) => what ?? []);
const refusal = (player: Player) => player.lastMessage('chatno')?.why;
const lineSaying = (player: Player, text: string) => linesOf(player).find(({ m }) => m === text)!;
const report = (game: Game, player: Player, text: string) =>
  game.message(player.client, { t: 'report', n: lineSaying(player, text).n });

function createPlayers() {
  const game = createGame();
  const join = (name: string, kind: Kind = Kind.bee) => new Player(game).join({ name, kind }).acceptRules();
  return { game, join, ada: join('Ada'), bora: join('Bora'), vespa: join('Vespa', Kind.hornet) };
}

test('everybody reads the global channel, only the own side reads its own', () => {
  const { ada, bora, vespa } = createPlayers();
  say(ada, 'hello meadow');
  say(ada, 'bees only', 'side');
  say(vespa, 'hornets only', 'side');
  assert.deepEqual(textsOf(ada), ['hello meadow', 'bees only']);
  assert.deepEqual(textsOf(bora), ['hello meadow', 'bees only']);
  assert.deepEqual(textsOf(vespa), ['hello meadow', 'hornets only']);
  assert.ok(lineSaying(ada, 'hello meadow').me);
  assert.ok(!lineSaying(bora, 'hello meadow').me);
  assert.equal(lineSaying(bora, 'hello meadow').name, 'Ada');
  assert.ok(!JSON.stringify(bora.received).includes(ada.token), 'the secret key stays on the server');
});

test('a party talks among itself, and nobody can talk to a party of one', () => {
  const { game, join, ada, bora } = createPlayers();
  const cem = join('Cem');
  say(ada, 'anyone?', 'party');
  assert.equal(refusal(ada), 'alone');
  advance(game, 1);
  game.message(ada.client, { t: 'party', do: 'invite', id: bora.entity.id });
  game.message(bora.client, { t: 'party', do: 'accept' });
  say(ada, 'just us', 'party');
  assert.deepEqual(textsOf(bora), ['just us']);
  assert.deepEqual(textsOf(cem), []);
  // who comes later does not read it either
  assert.ok(!JSON.stringify(join('Deniz').received).includes('just us'));
});

test('a new player reads what was written before', () => {
  const { ada, join } = createPlayers();
  say(ada, 'spider at the pond');
  const cem = join('Cem');
  const history = cem.messages('chat').find(({ old }: any) => old);
  assert.ok(history.l.some(({ m }: ChatLine) => m === 'spider at the pond'));
});

test('blocked players are not heard', () => {
  const { game, ada, bora, vespa } = createPlayers();
  game.message(bora.client, { t: 'friends', do: 'block', id: ada.entity.id });
  say(ada, 'can you hear me');
  assert.deepEqual(textsOf(bora), []);
  assert.deepEqual(textsOf(vespa), ['can you hear me']);
});

test('too fast, twice the same, and links are not sent', () => {
  const { game, ada, bora } = createPlayers();
  say(ada, 'hello');
  say(ada, 'Hello');
  assert.equal(refusal(ada), 'repeat');
  say(ada, 'look at www.example.com');
  assert.equal(refusal(ada), 'link');
  for (let i = 0; i < 12; i++) say(ada, `message ${i}`);
  assert.equal(refusal(ada), 'slow');
  const count = textsOf(bora).length;
  assert.ok(count >= 3 && count < 10, `${count} messages at once`);
  advance(game, 12);
  say(ada, 'calm again');
  assert.equal(textsOf(bora).at(-1), 'calm again');
});

test('messages are cleaned word by word', () => {
  const clean = (text: string) => cleanMessage(text, MAX_CHAT_LENGTH);
  const harmless = [
    'çok nazik bir arı',
    'sık sık geliyorum, sıkıldım, sıkıştım',
    'I got it, nice pic!',
    'Amina, Scunthorpe, assassin',
    'a b c d',
    '👨‍👩‍👧 selam :)',
    'saat 12:30 da 1500 puan',
  ];
  for (const text of harmless) assert.equal(clean(text), text);
  assert.equal(clean('what the FUCK!'), 'what the *****');
  assert.ok(!clean('f u c k you').includes('f u c k'));
  assert.ok(clean('siktir git').startsWith('*'));
  assert.ok(!/\d{6}/.test(clean('call me 0532 123 45 67').replaceAll(' ', '')));
  assert.equal(clean('  a \u0000\n b  '), 'a b');
  assert.equal(clean('\u0007 '), '');
  assert.equal([...clean('é'.repeat(500))].length, MAX_CHAT_LENGTH);
  assert.ok(hasLink('HTTPS://x.y') && hasLink('colony-hack.xyz') && !hasLink('geldim.sonra gittim'));
});

test('three players who report somebody bring silence for a while', () => {
  const { game, join, ada, bora, vespa } = createPlayers();
  const cem = join('Cem');
  say(ada, 'something mean');
  report(game, bora, 'something mean');
  report(game, bora, 'something mean');
  report(game, vespa, 'something mean');
  advance(game, 3);
  say(ada, 'still here');
  assert.equal(textsOf(bora).at(-1), 'still here');
  report(game, cem, 'something mean');
  say(ada, 'and now?');
  assert.equal(refusal(ada), 'muted');
  assert.ok(ada.lastMessage('chatno').n > 0);
  assert.equal(textsOf(bora).at(-1), 'still here');
});

test('the news: who comes, colony events, and no bots', () => {
  const { game, join, ada } = createPlayers();
  assert.deepEqual(newsOf(ada).slice(0, 2), ['join', 'join']);
  join('Cem');
  const names = linesOf(ada).filter(({ what }) => what === 'join');
  assert.equal(names.at(-1)!.name, 'Cem');
  advance(game, 60);
  const bots = new Set(game.entities.filter(({ bot }) => bot).map(({ name }) => name));
  assert.ok(linesOf(ada).every(({ name }) => !name || !bots.has(name)));
});
