// Accounts: one account on several devices, codes, the cookie that remembers the keys, and who is deleted.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { playedSeconds } from '../../server/game/played-time.ts';
import { answerKeys } from '../../server/key-cookie.ts';
import { hashOf, KEYS_SCHEMA, Keys, TRANSFER_SECONDS } from '../../server/keys.ts';
import { Store } from '../../server/persist.ts';
import { currentWeek } from '../../server/ranking.ts';
import { Mode } from '../../shared/actions.ts';
import type { KeyHolder } from '../../shared/people.ts';
import { advance, createGame, Player } from './helpers.ts';

const DAY_MS = 86400000;

/** What the page of a player does with a code from another device. */
function openWithCode(player: Player, game: ReturnType<typeof createGame>, code: string): string | null {
  game.message(player.client, { t: 'recover', code });
  return player.lastMessage('recovered').token;
}

function askFor(player: Player, game: ReturnType<typeof createGame>, request: string, token = player.token) {
  advance(game, 1, [player]);
  game.message(player.client, { t: 'account', do: request, token });
  return player.lastMessage('account');
}

test('two devices, one account: the bee goes to the page that was opened last, and nothing is counted twice', () => {
  const game = createGame();
  const computer = new Player(game).join({ name: 'Wanderer' });
  game.emerge(computer.entity);
  computer.entity.age = 9;
  game.gain(computer.entity, 'forager', 100);
  const { code, s, devices } = askFor(computer, game, 'transfer');
  assert.match(code, /^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
  assert.deepEqual([s, devices], [TRANSFER_SECONDS, 1]);

  const phone = new Player(game);
  const token = openWithCode(phone, game, ` ${code.toLowerCase()} `);
  assert.ok(token && token !== computer.token);
  assert.equal(phone.lastMessage('recovered').name, 'Wanderer', 'the list of the browser can show the name at once');
  phone.join({ token, name: '' });
  assert.equal(phone.account, computer.account);
  assert.deepEqual([phone.entity.name, phone.entity.age >= 9], ['Wanderer', true]);
  assert.ok(computer.lastMessage('other'), 'the page on the computer is told');

  const back = new Player(game).join({ token: computer.token, name: '' });
  assert.equal(back.entity.name, 'Wanderer', 'the first device still opens the account');
  assert.ok(phone.lastMessage('other'));
  game.save(back.entity);
  assert.equal(game.store.countRanked('all', currentWeek(), 1), 1, 'one player in the ranking');
});

test('a code for a device works once and for ten minutes, the one to write down until there is a new one', () => {
  const store = new Store(':memory:');
  const { keys } = store;
  const { id, token } = keys.create();
  const once = keys.transferCode(id);
  const other = keys.redeem(once);
  assert.equal(keys.accountOf(other!), id);
  assert.equal(keys.redeem(once), null);
  assert.equal(keys.redeem(keys.transferCode(id), Date.now() + (TRANSFER_SECONDS + 1) * 1000), null, 'too late');

  const written = keys.backupCode(id);
  assert.match(written, /^[2-9A-Z]{5}-[2-9A-Z]{5}$/);
  keys.transferCode(id);
  assert.equal(keys.accountOf(keys.redeem(written)!), id);
  assert.equal(keys.accountOf(keys.redeem(written, Date.now() + 900 * DAY_MS)!), id, 'years later as well');
  const newer = keys.backupCode(id);
  assert.equal(keys.redeem(written), null);
  assert.equal(keys.accountOf(keys.redeem(newer)!), id);
  assert.equal(keys.countOf(id), 5);
  for (const wrong of ['', 'x', 'AAAA-AAAA', newer.slice(1), `${newer}2`]) assert.equal(keys.redeem(wrong), null);

  const stranger = keys.create();
  const known = [stranger.token, token];
  assert.equal(keys.redeem(keys.transferCode(id), Date.now(), known), token, 'a browser with a key gets no second one');
  assert.equal(keys.accountOf(keys.redeem(keys.transferCode(id), Date.now(), [stranger.token])!), id);
  assert.deepEqual([keys.countOf(id), keys.countOf(stranger.id)], [6, 1]);

  keys.dropOthers(id, token);
  assert.deepEqual([keys.countOf(id), keys.accountOf(token), keys.accountOf(other!)], [1, id, '']);
  assert.equal(keys.redeem(newer), null, 'signing out ends the codes too');
});

test('signing out the other devices leaves this one alone', () => {
  const game = createGame();
  const mine = new Player(game).join({ name: 'Ada' });
  const lost = openWithCode(new Player(game), game, askFor(mine, game, 'transfer').code)!;
  const written = askFor(mine, game, 'backup');
  assert.deepEqual([written.devices, written.backup], [2, 1]);
  assert.deepEqual(askFor(mine, game, 'signout'), { t: 'account', do: 'signout', devices: 1, backup: 0, logins: [] });
  const { received } = mine;
  game.message(mine.client, { t: 'account', do: 'transfer', token: mine.token });
  assert.equal(received.at(-1).do, 'transfer', 'the window asks for a new code at once');
  const count = received.length;
  game.message(mine.client, { t: 'account', do: 'transfer', token: mine.token });
  assert.equal(received.length, count, 'but not again and again');
  const thief = new Player(game).join({ token: lost, name: 'Thief' });
  assert.notEqual(thief.account, mine.account);
  assert.equal(mine.entity.name, 'Ada');
});

test('the start page gives codes as well, and signing out ends the game on the other device', () => {
  const game = createGame();
  const phone = new Player(game).join({ name: 'Ada' });
  const computer = new Player(game);
  const token = openWithCode(computer, game, askFor(phone, game, 'transfer').code)!;
  assert.match(askFor(computer, game, 'transfer', token).code, /^\w{4}-\w{4}$/);
  computer.received.length = 0;
  assert.equal(askFor(computer, game, 'transfer', 'x'.repeat(32)), undefined, 'a key that opens nothing');
  askFor(computer, game, 'signout', token);
  assert.ok(phone.lastMessage('other'));
  assert.equal(new Player(game).join({ token, name: '' }).entity.name, 'Ada');
});

test('a code is offered once: with the card of a life that was not short, or after an hour in the game', () => {
  const game = createGame({ bees: 0, wild: false });
  const end = (player: Player) => {
    player.entity.cause = 'age';
    game.die(player.entity, null);
    advance(game, 0.2, [player]);
    return player.lastMessage('death').offer;
  };
  const meta = (player: Player) => player.entity.owner!.profile.meta;
  const [early, late, safe, old] = ['Early', 'Late', 'Safe', 'Old'].map((name) => new Player(game).join({ name }));
  assert.equal(end(early!), undefined, 'nothing to lose yet');
  meta(late!).time = 700;
  assert.equal(end(late!), 1);
  assert.equal(meta(late!).offered, 1);
  askFor(safe!, game, 'backup');
  meta(safe!).time = 3599;
  meta(old!).time = 7199;
  advance(game, 1.1, [safe!, old!]);
  assert.equal(safe!.lastMessage('keepsafe'), undefined, 'there is a code already');
  assert.equal(old!.lastMessage('keepsafe').h, 2);
  old!.received.length = 0;
  meta(old!).time = 10799;
  advance(game, 1.1, [old!]);
  assert.equal(old!.lastMessage('keepsafe'), undefined);
});

test('the time in the game is counted, and guessed from the points where nobody has counted', () => {
  const game = createGame();
  const player = new Player(game).join({ name: 'Ada' });
  advance(game, 5, [player]);
  const { profile } = player.entity.owner!;
  assert.ok(Math.abs(playedSeconds(profile) - 5) <= 1);
  delete profile.meta.time;
  game.gain(player.entity, 'forager', 449);
  assert.equal(playedSeconds(profile), 7200);
});

test('an account keeps a limited number of keys: the one that was not used for longest goes', () => {
  const { keys } = new Store(':memory:');
  const { id, token } = keys.create();
  const start = Date.now();
  const tokens = Array.from({ length: 21 }, (_, i) => {
    if (i === 10) keys.noteUse(token, start + 1e6);
    return keys.redeem(keys.transferCode(id, start + i * 1000), start + i * 1000)!;
  });
  assert.equal(keys.countOf(id), 20);
  assert.equal(keys.accountOf(token), id, 'used in the meantime');
  assert.equal(keys.accountOf(tokens[0]!), '');
  assert.equal(keys.accountOf(tokens[20]!), id);
});

test('accounts from the time of a single key: key and code go on working', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE players(id TEXT PRIMARY KEY,code TEXT,updated INTEGER,data TEXT)');
  const insert = db.prepare('INSERT INTO players VALUES(?,?,?,?)');
  insert.run(hashOf('old-key'), hashOf('ABCDE23456'), 5, '{}');
  insert.run(hashOf('other-key'), null, 6, '{}');
  db.exec(KEYS_SCHEMA);
  for (let start = 0; start < 2; start++) {
    const keys = new Keys(db);
    assert.equal(keys.accountOf('old-key'), hashOf('old-key'));
    assert.equal(keys.countOf(hashOf('other-key')), 1);
    assert.equal(keys.accountOf(keys.redeem('ABCDE-23456')!), hashOf('old-key'));
  }
});

test('only accounts without any progress are deleted, and their keys with them', () => {
  const store = new Store(':memory:');
  const game = createGame({ store });
  const [guest, worker, veteran] = ['Guest', 'Worker', 'Veteran'].map((name) => new Player(game).join({ name }));
  game.gain(worker!.entity, 'forager', 100);
  veteran!.entity.owner!.profile.meta.lives = 57;
  for (const player of [guest!, worker!, veteran!]) player.leave();
  store.prune(-1);
  assert.deepEqual(
    [guest!, worker!, veteran!].map(({ token, account }) => [!!account, !!store.get(store.keys.accountOf(token))]),
    [
      [false, false],
      [true, true],
      [true, true],
    ],
  );
});

test('the cookie gives a browser its keys back, and forgets those that open nothing any more', async () => {
  const store = new Store(':memory:');
  const { keys } = store;
  const [ada, bora] = ['Ada', 'Bora'].map((name) => {
    const account = keys.create();
    const meta = { lives: 0, best: 0, seen: 0, inv: store.invite(), child: name === 'Bora' ? (1 as const) : undefined };
    store.put(account.id, { name, bee: null, hornet: null, meta });
    return account;
  }) as [ReturnType<Keys['create']>, ReturnType<Keys['create']>];
  const second = keys.redeem(keys.transferCode(ada.id))!;
  const server = createServer((request, response) => void answerKeys(store, request, response));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const post = async (body: unknown, cookie = '', headers: Record<string, string> = {}) => {
    const response = await fetch(`http://127.0.0.1:${port}/api/keys`, {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: { cookie, ...headers },
    });
    const set = response.headers.get('set-cookie') ?? '';
    const people: KeyHolder[] = response.ok ? (await response.json()).people : [];
    return { status: response.status, set, cookie: set.split(';')[0]!, people, keys: people.map(({ key }) => key) };
  };
  try {
    const first = await post({ keys: [ada.token] }, '', { 'x-forwarded-proto': 'https' });
    assert.deepEqual(first.keys, [ada.token]);
    for (const attribute of ['HttpOnly', 'SameSite=Strict', 'Secure', 'Path=/api/keys', 'Max-Age=34560000'])
      assert.ok(first.set.includes(attribute), attribute);
    const both = await post({ keys: [bora.token] }, `a=b; ${first.cookie}`);
    assert.deepEqual(both.keys, [bora.token, ada.token], 'another person in the same browser');
    assert.ok(!both.set.includes('Secure'), 'also without HTTPS in the local network');
    assert.deepEqual(
      (await post({}, both.cookie)).people,
      [
        { key: bora.token, name: 'Bora', child: 1 },
        { key: ada.token, name: 'Ada' },
      ],
      'an empty storage',
    );
    assert.deepEqual((await post({ gone: [bora.token] }, both.cookie)).keys, [ada.token], 'taken off the list');
    assert.deepEqual(
      (await post({ keys: [second] }, both.cookie)).keys,
      [second, bora.token],
      'one key for each account',
    );
    keys.dropOthers(ada.id, second);
    assert.deepEqual((await post({}, both.cookie)).keys, [bora.token]);
    const nothing = await post({ keys: ['x', 5, null, 'f'.repeat(40)] }, 'colonyte_keys=%%%.;');
    assert.deepEqual([nothing.keys, nothing.set.includes('Max-Age=0')], [[], true]);
    for (const wrong of ['{', '7', 'x'.repeat(2000)]) assert.equal((await post(wrong)).status, 400);
  } finally {
    server.close();
  }
});

test('the page may name an account only by its key, never by its id', () => {
  const game = createGame();
  const player = new Player(game).join({ name: 'Ada' });
  const stranger = new Player(game).join({ token: player.account, name: 'Eve' });
  assert.notEqual(stranger.account, player.account);
  assert.equal(player.entity.body.mode, Mode.cell);
  assert.ok(!JSON.stringify(player.received).includes(player.account), 'the page does not learn the id');
});
