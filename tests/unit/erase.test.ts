// Deleting an account: afterwards neither the database nor the memory of the server knows anything of the player, and the
// others keep what is theirs.
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, mock, test } from 'node:test';
import { readCommand, runCommand } from '../../server/admin/commands.ts';
import { answerErase } from '../../server/erase-request.ts';
import { ErasedAccounts } from '../../server/erased.ts';
import { eraseAccount } from '../../server/game/erase.ts';
import type { Game } from '../../server/game.ts';
import { Guard } from '../../server/guard.ts';
import { Store } from '../../server/persist.ts';
import { styleOf } from '../../shared/lineage.ts';
import { CROWN_LOOK } from '../../shared/results.ts';
import { advance, createGame, makeExperienced, Player } from './helpers.ts';

const SECOND = 1000;
/** The last seconds of a week in the league. */
const SUNDAY_NIGHT = Date.UTC(2027, 0, 10, 23, 59, 50);
/** A name and an address that appear nowhere else. */
const NAME = 'Zerrin Kuytu';
const ADDRESS = '203.0.113.77';
/** What the database knows of somebody who signs in. */
const DIGEST = 'digest-of-a-number-at-steam';

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: SUNDAY_NIGHT });
});

/** Everything that is written in the tables, by table. */
function readTables(store: Store): [table: string, content: string][] {
  const { db } = store as any;
  const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all();
  return tables.map(({ name }: any) => [name, JSON.stringify(db.prepare(`SELECT * FROM "${name}"`).all())]);
}
const tablesWith = (store: Store, words: string[]) =>
  readTables(store)
    .filter(([, content]) => words.some((word) => content.includes(word)))
    .map(([table]) => table)
    .sort();

/** Where in the memory of the game one of the words stands, without the database and the page of the player. */
function placesWith(game: Game, words: string[], own: Player): string[] {
  const seen = new Set<unknown>([game.store, own, own.client]);
  const places: string[] = [];
  const visit = (value: unknown, path: string) => {
    if (typeof value === 'string' && words.some((word) => value.includes(word))) places.push(path);
    if (typeof value !== 'object' || value === null || ArrayBuffer.isView(value) || seen.has(value)) return;
    seen.add(value);
    if (value instanceof Map)
      for (const [key, entry] of value) {
        visit(key, `${path}.key`);
        visit(entry, `${path}.${typeof key === 'object' ? 'entry' : String(key).slice(0, 12)}`);
      }
    else if (value instanceof Set) for (const entry of value) visit(entry, `${path}.entry`);
    else for (const [key, entry] of Object.entries(value)) visit(entry, `${path}.${key}`);
  };
  visit(game, 'game');
  return places;
}

function createPlayers(store = new Store(':memory:')) {
  const game = createGame({ store });
  const join = (name: string, ip = '') => {
    const player = new Player(game);
    if (ip) player.client.ip = ip;
    player.join({ name }).acceptRules();
    makeExperienced(player.entity);
    return player;
  };
  const [zerrin, bora, cem] = [join(NAME, ADDRESS), join('Bora'), join('Cem')];
  for (const player of [zerrin, bora, cem]) {
    game.emerge(player.entity);
    player.entity.duty = null;
  }
  return { game, store, join, zerrin, bora, cem };
}

/** A player who has left a trace everywhere: with friends, in a family, in the chat, in the ranking, on a card. */
function createTraces() {
  const players = createPlayers();
  const { game, zerrin, bora, cem } = players;
  const tell = (player: Player, message: Record<string, unknown>) => game.message(player.client, message);
  const say = (player: Player, text: string, ch = 'all') => tell(player, { t: 'chat', ch, m: text });

  tell(zerrin, { t: 'friends', do: 'add', id: bora.entity.id });
  tell(bora, { t: 'friends', do: 'accept', key: bora.lastMessage('friendask').key });
  tell(cem, { t: 'friends', do: 'block', id: zerrin.entity.id });
  tell(zerrin, { t: 'family', do: 'found', name: 'Clover', emblem: 1, color: 3 });
  advance(game, 1.1);
  tell(zerrin, { t: 'family', do: 'invite', id: bora.entity.id });
  tell(bora, { t: 'family', do: 'accept' });
  tell(zerrin, { t: 'party', do: 'invite', id: bora.entity.id });
  tell(bora, { t: 'party', do: 'accept' });
  tell(cem, { t: 'family', do: 'found', name: 'Thistle', emblem: 2, color: 4 });
  tell(zerrin, { t: 'family', do: 'report', id: game.store.families.idOf(cem.account), token: zerrin.token });
  advance(game, 1.1, [zerrin, bora, cem]);

  say(zerrin, 'see you at the pond');
  say(zerrin, 'only for us', 'family');
  say(bora, 'on my way');
  tell(zerrin, { t: 'report', n: bora.messages('chat').at(-1).l.at(-1).n });
  tell(zerrin, { t: 'account', do: 'backup', token: zerrin.token });
  game.store.logins.link({ way: 'steam', digest: DIGEST, token: '' }, [zerrin.account]);

  // one life ends by itself, and one life of somebody else by this player
  game.gain(zerrin.entity, 'forager', 900);
  game.gain(bora.entity, 'forager', 300);
  cem.entity.cause = 'fight';
  game.die(cem.entity, zerrin.entity);
  zerrin.entity.cause = 'age';
  game.die(zerrin.entity, null);
  advance(game, 0.2);
  tell(zerrin, { t: 'reborn', name: NAME, kind: 0, trait: '', token: zerrin.token });
  advance(game, 0.2);

  // the week ends, and this player wears the crown of the next one
  mock.timers.tick(11 * SECOND);
  advance(game, 1.2, [zerrin, bora]);
  game.saveAll();
  const { account, token, client } = zerrin;
  const { key } = zerrin.entity.owner!.profile.meta;
  assert.ok(key && account);
  return { ...players, tell, account, token, client, key, words: [account, key, token, NAME, ADDRESS, DIGEST] };
}

test('the player has left a trace everywhere, and after the deletion there is none', () => {
  const { game, store, zerrin, bora, cem, tell, account, token, words } = createTraces();
  const before = tablesWith(store, words);
  for (const table of ['players', 'keys', 'codes', 'visits', 'lives', 'bonds', 'families', 'family_members'])
    assert.ok(before.includes(table), `${table} knows the player`);
  for (const table of ['family_log', 'results', 'logins', 'login_accounts'])
    assert.ok(before.includes(table), `${table} knows the player`);
  zerrin.entity.refresh();
  assert.equal(styleOf(zerrin.entity.net.style, 'flower'), CROWN_LOOK);

  tell(zerrin, { t: 'account', do: 'delete', token });
  assert.ok(zerrin.lastMessage('erased'), 'the page of the player is told');
  assert.equal(zerrin.client.entity, null);
  assert.deepEqual(tablesWith(store, words), []);

  // what is saved later does not bring anything back, and a restart finds nothing either
  advance(game, 2, [bora, cem]);
  assert.deepEqual(placesWith(game, words, zerrin), []);
  game.saveAll(true);
  assert.deepEqual(tablesWith(store, words), []);
  const next = createGame({ store });
  advance(next, 1);
  next.saveAll();
  assert.deepEqual(tablesWith(store, words), []);
  assert.deepEqual(placesWith(next, words, zerrin), []);
  assert.equal(store.keys.accountOf(token), '');
  assert.equal(store.get(account), null);
});

test('the others keep what is theirs', () => {
  const { game, store, zerrin, bora, cem, tell, account, token } = createTraces();
  const reported = game.store.families.idOf(cem.account);
  const ownLine = bora.messages('chat').flatMap(({ l }) => l);
  const numberOf = (text: string) => ownLine.find(({ m }) => m === text).n;
  advance(game, 1);
  tell(zerrin, { t: 'account', do: 'delete', token });
  advance(game, 1.2, [bora, cem]);

  const gone = bora.messages('chatgone').flatMap(({ l }) => l);
  assert.ok(gone.includes(numberOf('see you at the pond')));
  assert.ok(gone.includes(numberOf('only for us')));
  assert.ok(!gone.includes(numberOf('on my way')));
  const lines = game.chat.list();
  assert.deepEqual(
    lines.map(({ text, reports }) => [text, reports]),
    [['on my way', 1]],
    'a report still counts',
  );

  assert.deepEqual(bora.lastMessage('friends').l, []);
  assert.deepEqual(cem.lastMessage('friends').l, []);
  assert.equal(bora.lastMessage('familynews').k, 'left');
  const family = bora.lastMessage('family').now;
  assert.deepEqual([family.name, family.head, family.members.length], ['Clover', 1, 1]);
  assert.deepEqual(game.parties.matesHere(bora.entity), []);
  assert.equal(store.bonds.of(bora.account).length, 0);
  assert.equal(store.families.get(reported)!.reporters.length, 1, 'and so does one about a name');
  const [life] = store.album.of(cem.account);
  const card = store.album.card(cem.account, life!.id) as { cause: string; by: string };
  assert.deepEqual([card.cause, card.by], ['fight', '']);

  // nobody takes the place of the best one
  const week = store.hall.best('week', game.weeks.closed, game.weeks.closed);
  assert.deepEqual(
    week.map(({ place, name }) => [place, name]),
    [[2, 'Bora']],
  );
  assert.equal(game.weeks.winner(), null);
  assert.ok(!game.weeks.isChampion(account) && !game.weeks.isChampion(''));
});

test('a player who is away is deleted as well, and every other page with the account hears of it', () => {
  const { game, store, join, zerrin, bora } = createPlayers();
  const { account, token } = zerrin;
  const { key } = zerrin.entity.owner!.profile.meta;
  game.message(zerrin.client, { t: 'friends', do: 'add', id: bora.entity.id });
  game.message(bora.client, { t: 'friends', do: 'accept', key: bora.lastMessage('friendask').key });
  for (const player of [zerrin, bora]) player.leave();
  advance(game, 90);

  const menu = new Player(game);
  game.message(menu.client, { t: 'peek', token });
  const other = join('Deniz');
  assert.equal(eraseAccount(game, account), true);
  assert.ok(menu.lastMessage('erased'));
  assert.equal(other.lastMessage('erased'), undefined);
  assert.deepEqual(tablesWith(store, [account, key!, NAME, ADDRESS]), []);
  assert.equal(eraseAccount(game, account), false, 'there is nothing left to delete');

  // the page begins anew
  const again = new Player(game).join({ name: 'Somebody', token });
  assert.notEqual(again.token, token);
  assert.notEqual(again.account, account);
});

test('a bee that flies home by itself does not come back into the database', () => {
  const { game, store, zerrin } = createPlayers();
  const { account } = zerrin;
  zerrin.leave();
  advance(game, 0.2);
  assert.equal(eraseAccount(game, account), true);
  assert.ok(!game.entities.some(({ owner }) => owner?.id === account));
  advance(game, 90);
  game.saveAll();
  assert.equal(store.get(account), null);
});

test('a backup that is brought back does not bring the account back', () => {
  const directory = mkdtempSync(join(tmpdir(), 'colonyte-'));
  try {
    const file = join(directory, 'game.db');
    const store = new Store(file);
    const { game, zerrin, bora } = createPlayers(store);
    const [account, other] = [zerrin.account, bora.account];
    game.saveAll();
    const backup = store.backup(join(directory, 'backup'));
    eraseAccount(game, account);
    store.close();
    for (const end of ['-wal', '-shm']) rmSync(file + end, { force: true });
    copyFileSync(backup, file);

    const restored = new Store(file);
    assert.equal(restored.get(account)?.name, NAME, 'the backup is older than the deletion');
    restored.prune();
    assert.deepEqual(tablesWith(restored, [account, NAME, ADDRESS]), []);
    assert.equal(restored.get(other)?.name, 'Bora');
    restored.close();
    mock.timers.tick(31 * 86400 * SECOND);
    assert.deepEqual(new ErasedAccounts(`${file}.erased`).ids(), [], 'the id is forgotten after a month');
  } finally {
    rmSync(directory, { recursive: true });
  }
});

test('a banned network stays banned, without the name', () => {
  const { game, store, zerrin } = createPlayers();
  const { account } = zerrin;
  store.addBan({ player: account, network: 'abc', name: NAME, reason: 'noise', at: 1, until: 0 });
  store.addBan({ player: account, network: '', name: NAME, reason: 'noise', at: 2, until: 0 });
  eraseAccount(game, account);
  const bans = store.bans();
  assert.deepEqual(
    bans.map(({ name, hasPlayer, hasNetwork }) => [name, hasPlayer, hasNetwork]),
    [['', false, true]],
  );
});

test('the operator can do it for somebody who cannot, and the journal does not say who it was', () => {
  const { game, zerrin } = createPlayers();
  const { account } = zerrin;
  assert.equal(readCommand(JSON.stringify({ t: 'erase', key: 'x' })), null);
  const command = readCommand(JSON.stringify({ t: 'erase', key: account }))!;
  assert.deepEqual(runCommand(game, command), { t: 'done', what: 'erase', ok: true });
  assert.deepEqual(runCommand(game, command), { t: 'done', what: 'erase', ok: false });
  const entries = game.journal.list();
  assert.equal(entries.at(-1)!.what, 'erased');
  assert.ok(!JSON.stringify(entries).includes(NAME));
});

test('the page asks first whose account it is: with its own key, or with a code from another device', async () => {
  mock.timers.reset();
  const store = new Store(':memory:');
  // the address of the test is that of the computer itself, which has no limits otherwise
  const guard = new Guard({}, undefined, () => false);
  const game = createGame({ store, guard });
  const [ada, bora] = ['Ada', 'Bora'].map((name) => new Player(game).join({ name })) as [Player, Player];
  const code = store.keys.backupCode(bora.account);
  const server = createServer((request, response) => void answerErase(game, request, response, ADDRESS));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const post = async (body: unknown) => {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    const response = await fetch(`http://127.0.0.1:${port}/api/erase`, { method: 'POST', body: text });
    return response.ok ? response.json() : response.status;
  };
  try {
    assert.deepEqual(await post({ token: ada.token }), { name: 'Ada', lives: 1, level: 0 });
    assert.ok(store.get(ada.account) && !ada.lastMessage('erased'), 'nothing has happened yet');
    const { account } = ada;
    assert.deepEqual(await post({ token: ada.token, sure: 1 }), { done: 1 });
    assert.equal(store.get(account), null);
    assert.ok(ada.lastMessage('erased'));
    assert.equal(await post({ token: ada.token }), 404);

    assert.deepEqual(await post({ code: code.toLowerCase() }), { name: 'Bora', lives: 1, level: 0 });
    assert.deepEqual(await post({ code, sure: 1 }), { done: 1 }, 'looking does not use the code up');
    assert.equal(await post({ code }), 404);
    for (const wrong of ['{', '7', {}, { token: 'short' }, { code: 5 }, 'x'.repeat(600)])
      assert.equal(await post(wrong), 400);
    const answers = await Promise.all(Array.from({ length: 8 }, () => post({ code: 'AAAA-AAAA' })));
    assert.ok(answers.includes(429), 'nobody guesses codes');
  } finally {
    server.close();
  }
});
