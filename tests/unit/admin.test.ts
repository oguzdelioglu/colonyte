// The admin page behind the server: the door, bans that last, taking players out, and what the page is told.
import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { after, mock, test } from 'node:test';
import { WebSocket } from 'ws';
import { server } from '../../scripts/stage.ts';
import { AdminAuth } from '../../server/admin/auth.ts';
import { readCommand, runCommand } from '../../server/admin/commands.ts';
import { Journal } from '../../server/admin/journal.ts';
import { describeNow } from '../../server/admin/state.ts';
import type { Game } from '../../server/game.ts';
import { Guard } from '../../server/guard.ts';
import { originOf, UNKNOWN_ORIGIN } from '../../server/origin.ts';
import { Store } from '../../server/persist.ts';
import type { AccountQuery, Ban } from '../../shared/admin.ts';
import { JOURNAL_HOURS } from '../../shared/retention.ts';
import { advance, createGame, Player } from './helpers.ts';

const PASSWORD = 'a-long-test-password';
const HOUR_MS = 3600_000;
const gameServer = await server({ ADMIN_PASSWORD: PASSWORD, TRUST_PROXY: '1' });
after(() => gameServer.close());

const ORIGIN = `http://127.0.0.1:${gameServer.port}`;
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${gameServer.api}/admin/${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { origin: ORIGIN, ...headers },
  });
const cookieOf = (response: Response) => response.headers.get('set-cookie')?.split(';')[0] ?? '';

/** Opens the live connection, or returns null when it is refused. */
const openLive = (headers: Record<string, string>) =>
  new Promise<WebSocket | null>((resolve) => {
    const socket = new WebSocket(`${gameServer.ws.replace('/ws', '/api/admin/live')}`, { headers });
    socket.once('open', () => resolve(socket));
    socket.once('error', () => resolve(null));
  });

// ---- the door ----

test('only the password opens the page, and only from the own site', async () => {
  assert.equal((await post('login', { password: 'wrong' })).status, 401);
  assert.equal((await post('login', {})).status, 401);
  assert.equal((await post('login', { password: PASSWORD }, { origin: 'https://other.example' })).status, 403);
  const response = await post('login', { password: PASSWORD }, { 'x-forwarded-proto': 'https' });
  assert.equal(response.status, 200);
  const cookie = response.headers.get('set-cookie')!;
  for (const part of ['HttpOnly', 'SameSite=Strict', 'Secure', 'Path=/api/admin'])
    assert.ok(cookie.includes(part), part);
  assert.ok(!cookie.includes(PASSWORD));
});

test('guessing the password is stopped after a few attempts from a network', async () => {
  const attempt = async () => (await post('login', { password: 'x' }, { 'x-forwarded-for': '5.5.5.5' })).status;
  const answers: number[] = [];
  for (let i = 0; i < 8; i++) answers.push(await attempt());
  assert.deepEqual(answers, [401, 401, 401, 401, 401, 401, 429, 429]);
  // the right password does not help any more either
  assert.equal((await post('login', { password: PASSWORD }, { 'x-forwarded-for': '5.5.5.5' })).status, 429);
});

test('a session lasts over a restart of the server, but not once it was ended or the password is a new one', () => {
  const store = new Store(':memory:');
  const requestWith = (cookie: string) => ({ headers: { cookie: cookie.split(';')[0] } }) as IncomingMessage;
  const auth = new AdminAuth(PASSWORD, store);
  const [kept, ended] = [requestWith(auth.open(true)), requestWith(auth.open(true))];
  auth.close(ended, true);
  const restarted = new AdminAuth(PASSWORD, store);
  assert.ok(restarted.sessionEnd(kept) > Date.now() + 29 * 86400000);
  assert.equal(restarted.sessionEnd(ended), 0);
  assert.equal(new AdminAuth('another-long-password', store).sessionEnd(kept), 0);
});

test('the live connection needs a session, a real one, from the own page', async () => {
  const cookie = cookieOf(await post('login', { password: PASSWORD }));
  assert.equal(await openLive({ origin: ORIGIN }), null);
  assert.equal(await openLive({ origin: ORIGIN, cookie: 'colonyte_admin=9999999999.aa.bb' }), null);
  assert.equal(await openLive({ origin: ORIGIN, cookie: `${cookie}x` }), null);
  assert.equal(await openLive({ origin: 'https://other.example', cookie }), null);
  assert.equal(await openLive({ cookie }), null);

  const live = await openLive({ origin: ORIGIN, cookie });
  assert.ok(live);
  const received: any[] = [];
  live.on('message', (data) => received.push(JSON.parse(String(data))));
  const visitor = new WebSocket(gameServer.ws, { headers: { 'cf-ipcountry': 'TR', 'user-agent': 'iPhone Safari' } });
  await new Promise((resolve) => visitor.once('open', resolve));
  await new Promise((resolve) => setTimeout(resolve, 300));
  const visit = received.find(({ t }) => t === 'news')?.entry;
  assert.deepEqual([visit?.what, visit?.country, visit?.device], ['visit', 'TR', 'iPhone · Safari']);
  assert.ok(received.some(({ t, people }) => t === 'state' && people.length === 1));
  visitor.terminate();
  live.terminate();

  await post('logout', {}, { cookie });
  assert.equal(await openLive({ origin: ORIGIN, cookie }), null);
});

// ---- accounts ----

const EVERYONE: AccountQuery = { q: '', status: 'all', kind: -1, country: '', source: 'any', sort: 'seen', limit: 50 };
function find(game: Game, wanted: Partial<AccountQuery>) {
  const answer = runCommand(game, { t: 'accounts', query: { ...EVERYONE, ...wanted } });
  assert.ok(answer.t === 'accounts');
  return { ...answer, names: answer.list.map(({ name }) => name).sort() };
}
function look(game: Game, key: string) {
  const answer = runCommand(game, { t: 'account', key });
  assert.ok(answer.t === 'account' && answer.detail);
  return answer.detail;
}
function playerFrom(game: Game, ip: string, country: string) {
  const player = new Player(game);
  player.client.ip = ip;
  player.client.origin = { ...UNKNOWN_ORIGIN, country, device: 'iPhone · Safari' };
  return player;
}

test('accounts can be filtered by status, kind, country and address, and every choice has its number', () => {
  const game = createGame();
  playerFrom(game, '88.1.2.3', 'TR').join({ name: 'Ada' });
  playerFrom(game, '88.1.2.4', 'DE').join({ name: 'Bea' }).leave();
  playerFrom(game, '99.1.2.4', 'DE').join({ name: 'Hugo', kind: 1 });
  assert.deepEqual(find(game, { status: 'online' }).names, ['Ada', 'Hugo']);
  assert.deepEqual(find(game, { status: 'offline' }).names, ['Bea']);
  assert.deepEqual(find(game, { kind: 1 }).names, ['Hugo']);
  assert.deepEqual(find(game, { country: 'DE', status: 'online' }).names, ['Hugo']);
  assert.deepEqual(find(game, { q: '88.1' }).names, ['Ada', 'Bea']);
  assert.deepEqual(find(game, { q: '1.2' }).names, [], 'an address is searched from its beginning');
  const { counts, kinds, countries } = find(game, { status: 'online', kind: 0 });
  assert.deepEqual(counts, { all: 2, online: 1, offline: 1, banned: 0 });
  assert.deepEqual(kinds, [1, 1]);
  assert.deepEqual(countries, ['DE', 'TR']);
  assert.equal(find(game, { limit: 1 }).list.length, 1);
});

test('details of an account: connection, visits, lives and who shares the address', () => {
  const game = createGame();
  const player = playerFrom(game, '88.1.2.3', 'TR').join({ name: 'Ada' });
  playerFrom(game, '88.1.2.3', 'TR').join({ name: 'Bea' }).leave();
  game.gain(player.entity, 'forager', 100);
  const detail = look(game, player.account);
  const { ip, country, device, online, points } = detail.account;
  assert.deepEqual([ip, country, device, online], ['88.1.2.3', 'TR', 'iPhone · Safari', true]);
  assert.ok(points > 0 && detail.place === 1, 'points of this moment, not those stored last');
  assert.ok(detail.bee && detail.bee.levels.forager > 0 && !detail.hornet);
  assert.deepEqual([detail.visitCount, detail.visits[0]?.ip], [1, '88.1.2.3']);
  assert.deepEqual(
    detail.neighbours.map(({ name }) => name),
    ['Bea'],
  );
  assert.ok(!JSON.stringify(detail).includes(player.token));
  assert.deepEqual(runCommand(game, { t: 'account', key: 'f'.repeat(64) }), {
    t: 'account',
    key: 'f'.repeat(64),
    detail: null,
  });
});

test('visits: a short pause does not count, and old ones are deleted', () => {
  const store = new Store(':memory:');
  const from = {
    ip: '88.1.2.3',
    country: 'TR',
    device: '',
    lang: 'tr',
    kind: 0,
    source: '',
    referrer: '',
    campaign: '',
    invited: false,
  };
  const start = Date.now() - 40 * 86400000;
  const first = store.visits.begin('p', from, start);
  assert.equal(store.visits.begin('p', from, start + 60_000), first);
  assert.notEqual(store.visits.begin('p', { ...from, ip: '88.1.2.4' }, start + 90_000), first);
  assert.deepEqual(store.visits.sumOf('p'), { visits: 2, seconds: 60 });
  store.visits.removeOld();
  assert.equal(store.visits.of('p', 9).length, 0);
});

test('somebody who comes back is named at the start screen already', () => {
  const game = createGame();
  const { token, account } = new Player(game).join({ name: 'Ada' });
  const visitor = new Player(game);
  const named = () => describeNow(game).people.find(({ id }) => id === visitor.client.id)!;
  assert.deepEqual([named().name, named().key], ['', '']);
  game.message(visitor.client, { t: 'peek', token });
  assert.deepEqual([named().name, named().state, named().key], ['Ada', 'menu', account]);
});

// ---- commands ----

test('commands: everything that is not complete is ignored', () => {
  const ban = { t: 'ban', id: 1, network: false, hours: 1, reason: '' };
  assert.ok(readCommand(JSON.stringify(ban)));
  const bad = [
    { ...ban, hours: -1 },
    { ...ban, hours: null },
    { ...ban, id: 'x' },
    { ...ban, reason: 5 },
    { t: 'kick' },
    { t: 'dissolve', id: '1' },
    { t: 'rename', id: 1 },
    { t: 'rename', name: 'Reed' },
    { t: 'accounts', query: { ...EVERYONE, status: 'x' } },
    { t: 'accounts', query: { ...EVERYONE, country: "'" } },
    { t: 'accounts', q: '' },
    { t: 'account', key: 'x' },
    7,
    null,
  ];
  for (const message of bad) assert.equal(readCommand(JSON.stringify(message)), null);
  assert.equal(readCommand('{'), null);
});

test('kick: the page is told, the life is saved, and it takes a minute to come back', () => {
  const game = createGame();
  const player = new Player(game).join({ name: 'Ada' });
  advance(game, 1, [player]);
  const { client, token, account } = player;
  assert.deepEqual(runCommand(game, { t: 'kick', id: client.id }), { t: 'done', what: 'kick', ok: true });
  assert.equal(client.entity, null);
  assert.equal(player.lastMessage('refused').why, 'kicked');
  player.join({ token });
  assert.equal(client.entity, null);
  assert.deepEqual(runCommand(game, { t: 'kick', id: client.id }), { t: 'done', what: 'kick', ok: false });
  assert.ok(game.store.get(account));
});

test('ban of an account: out at once, not back in, not in the ranking, until it is lifted', () => {
  const store = new Store(':memory:');
  const game = createGame({ store });
  const player = new Player(game).join({ name: 'Ada' });
  const other = new Player(game).join({ name: 'Bea' });
  game.gain(player.entity, 'forager', 100);
  game.save(player.entity);
  const { token, account } = player;
  assert.equal(store.countRanked('all', 0, 1), 1);

  runCommand(game, { t: 'ban', id: player.client.id, network: false, hours: 1, reason: 'cheating' });
  const { why, reason, s, until } = player.lastMessage('refused');
  assert.deepEqual([why, reason, s], ['excluded', 'cheating', 0]);
  assert.ok(Math.abs(until - Date.now() - 3600_000) < 5000);
  assert.ok(other.entity, 'others in the same network stay');
  assert.equal(store.countRanked('all', 0, 1), 0);

  player.join({ token });
  assert.equal(player.client.entity, null);
  // a ban also holds after a restart, and on another device
  assert.ok(createGame({ store }).moderation.banOfPlayer(account));
  player.join({ token: store.keys.redeem(store.keys.transferCode(account)) });
  assert.equal(player.client.entity, null);

  assert.equal(game.moderation.lift(game.moderation.list()[0]!.id), true);
  player.join({ token });
  assert.ok(player.client.entity);
});

test('ban of a network: everyone in it is sent away, and nobody can read the address in the database', () => {
  const game = createGame();
  const home = new Player(game);
  const neighbour = new Player(game).join();
  const stranger = new Player(game).join();
  home.client.ip = '88.1.2.3';
  neighbour.client.ip = '::ffff:88.1.2.3';
  stranger.client.ip = '88.1.2.4';
  runCommand(game, { t: 'ban', id: home.client.id, network: true, hours: 0, reason: '' });
  for (const player of [home, neighbour]) assert.equal(player.lastMessage('refused').why, 'excluded');
  assert.ok(neighbour.lastMessage('refused').s > 0);
  assert.ok(!game.clients.has(home.client) && !game.clients.has(neighbour.client));
  assert.ok(stranger.entity);
  assert.ok(!JSON.stringify(game.moderation.list()).includes('88.1'));
  assert.ok(game.moderation.banOfNetwork('88.1.2.3') && !game.moderation.banOfNetwork('88.1.2.4'));
});

test('a ban ends by itself; the longest one counts', () => {
  const store = new Store(':memory:');
  const now = Date.now();
  const entry = { player: 'p', network: '', name: '', reason: '', at: now };
  store.addBan({ ...entry, until: now - 1 });
  assert.equal(store.findBan('player', 'p'), null);
  store.addBan({ ...entry, until: now + 1000 });
  store.addBan({ ...entry, until: 0 });
  assert.equal(store.findBan('player', 'p')?.until, 0);
  store.removeOldBans(now);
  assert.equal(store.bans().length, 2);
});

test('accounts: found by a part of the name, also by odd characters, and banned while they are away', () => {
  const game = createGame();
  for (const name of ['Ada', 'Bada', '100%']) new Player(game).join({ name }).leave();
  const search = (q: string) => find(game, { q }).list;
  assert.equal(search('').length, 3);
  assert.deepEqual(
    search('ada')
      .map(({ name }) => name)
      .sort(),
    ['Ada', 'Bada'],
  );
  assert.deepEqual(
    search('%').map(({ name }) => name),
    ['100%'],
  );
  assert.equal(search("' OR 1=1 --").length, 0);
  const { key } = search('100')[0]!;
  runCommand(game, { t: 'ban', key, network: true, hours: 24, reason: '' });
  assert.equal(search('100')[0]!.banned, true);
  const [{ name, hasNetwork }] = game.moderation.list() as [Ban];
  assert.deepEqual([name, hasNetwork], ['100%', true], 'the address of the last visit is banned too');
});

test('the state shows players with their address, but never their key', () => {
  const game = createGame({ bees: 10 });
  const player = new Player(game).join({ name: 'Ada' });
  player.client.ip = '::ffff:88.77.66.55';
  const state = describeNow(game);
  const person = state.people[0]!;
  assert.deepEqual(
    [person.name, person.state, person.ip, person.key],
    ['Ada', 'playing', '88.77.66.55', player.account],
  );
  const text = JSON.stringify(state);
  assert.ok(!text.includes(player.token));
  // nine bees and the queen; the player is not among the bots
  assert.equal(state.dots.length, 10);
});

test('the journal forgets after a day, also when nobody looks at it', () => {
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 10) });
  try {
    const journal = new Journal();
    journal.add('visit', null);
    mock.timers.tick((JOURNAL_HOURS - 1) * HOUR_MS);
    journal.add('login', null);
    journal.tidy();
    assert.equal(journal.list().length, 2);
    mock.timers.tick(2 * HOUR_MS);
    journal.tidy();
    assert.deepEqual(
      journal.list().map(({ what }) => what),
      ['login'],
    );
  } finally {
    mock.timers.reset();
  }
});

test('logins are limited, and devices are named without details', () => {
  const guard = new Guard({}, () => 0);
  assert.equal(Array.from({ length: 20 }, () => guard.allowsLogin('6.6.6.6')).filter(Boolean).length, 6);
  const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 OPR/120.0';
  const { device, country } = originOf({ 'user-agent': windows, 'cf-ipcountry': 'XX' });
  assert.deepEqual([device, country], ['Windows · Opera', '']);
  assert.deepEqual(originOf({}), { ...UNKNOWN_ORIGIN, source: 'direct' });
});
