// The guard: limits for one address, bans, and the shape of the messages that the server reads.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { WebSocket } from 'ws';
import { server } from '../../scripts/stage.ts';
import { Guard, networkOf } from '../../server/guard.ts';
import { readMessage } from '../../server/message-shapes.ts';
import { PROTOCOL } from '../../shared/protocol.ts';

const HOME = '5.5.5.5';
const OTHER = '6.6.6.6';

function createGuard(limits = {}) {
  const clock = { now: 1000 };
  return { clock, guard: new Guard(limits, () => clock.now) };
}

test('one home counts as one network: short and long IPv6, IPv4 inside IPv6', () => {
  assert.equal(networkOf('2001:db8:1:2::7'), networkOf('2001:0db8:0001:0002:ffff:1:2:3'));
  assert.notEqual(networkOf('2001:db8:1:2::7'), networkOf('2001:db8:1:3::7'));
  assert.equal(networkOf('::ffff:5.5.5.5'), HOME);
  assert.equal(networkOf('fe80::1%en0'), networkOf('fe80::2'));
  for (const odd of ['', '?', 'x'.repeat(300), '1.2.3.4.5']) assert.equal(networkOf(odd), odd);
});

test('connections: a limit for each address, which are free again after closing', () => {
  const { guard } = createGuard({ connections: 3 });
  for (let i = 0; i < 3; i++) assert.equal(guard.admit(HOME), null);
  assert.equal(guard.admit(HOME), 'crowded');
  assert.equal(guard.admit(OTHER), null);
  guard.release(HOME);
  assert.equal(guard.admit(HOME), null);
});

test('many attempts in a short time get no answer; after a while the address can connect again', () => {
  const { guard, clock } = createGuard();
  const answers = Array.from({ length: 60 }, () => {
    const answer = guard.admit(HOME);
    if (!answer) guard.release(HOME);
    return answer;
  });
  assert.equal(answers.filter((answer) => !answer).length, 40);
  assert.equal(answers.at(-1), 'hasty');
  clock.now += 30;
  assert.equal(guard.admit(HOME), null);
});

test('players and new lives of one address are limited, the server itself is not', () => {
  const { guard, clock } = createGuard({ players: 2 });
  assert.equal(guard.hasRoomFor(HOME, [HOME, OTHER]), true);
  assert.equal(guard.hasRoomFor(HOME, [HOME, OTHER, HOME]), false);
  assert.equal(guard.hasRoomFor('127.0.0.1', ['127.0.0.1', '127.0.0.1', '127.0.0.1']), true);
  const born = () => Array.from({ length: 30 }, () => guard.allowsNewLife(HOME)).filter(Boolean).length;
  assert.equal(born(), 10);
  assert.equal(guard.allowsNewLife(OTHER), true);
  clock.now += 200;
  assert.equal(born(), 2);
});

test('bans: only after enough points, every next one is longer, and everything is forgotten in the end', () => {
  const { guard, clock } = createGuard();
  assert.equal(guard.offend(HOME, 1), false);
  assert.equal(guard.offend(HOME, 1), false);
  clock.now += 900;
  assert.equal(guard.offend(HOME, 1), false);
  assert.equal(guard.admit(HOME), null);
  guard.release(HOME);
  assert.equal(guard.offend(HOME, 3), true);
  assert.equal(guard.admit(HOME), 'banned');
  assert.equal(guard.admit(OTHER), null);
  const first = guard.banLeft(HOME);
  clock.now += first + 1;
  assert.equal(guard.admit(HOME), null);
  guard.release(HOME);
  guard.release(OTHER);
  guard.offend(HOME, 3);
  assert.equal(guard.banLeft(HOME), 2 * first);
  assert.equal(guard.offend('127.0.0.1', 100), false);
  clock.now += 3 * 24 * 3600;
  guard.tidy();
  assert.equal(guard.size, 0);
});

test('messages: everything our page sends is read, everything else is refused', () => {
  const read = (message: unknown, isDev = false) => readMessage(JSON.stringify(message), isDev);
  const token = 'k'.repeat(43);
  const good = [
    { t: 'ping', c: 12.5, rtt: 40 },
    { t: 'peek', token: '' },
    { t: 'ranking', token },
    { t: 'join', name: 'Ada', kind: 0, token, lang: 'tr', away: 0, with: 'ABCDEF' },
    { t: 'join', name: 'Ada', kind: 0, token: '', lang: 'en', away: 0, beside: 'ABCDEF', child: 1 },
    { t: 'reborn', trait: '', name: 'Ada', kind: 1, token: '', lang: 'en', away: 3 },
    { t: 'here' },
    { t: 'giveup' },
    { t: 'skip' },
    { t: 'help' },
    { t: 'account', do: 'transfer', token: 'k'.repeat(32) },
    { t: 'account', do: 'child', token: 'k'.repeat(32), on: 0 },
    { t: 'account', do: 'delete', token: 'k'.repeat(32) },
    { t: 'rules', age: 16 },
    { t: 'report', n: 12 },
    { t: 'badname', key: 'abc123' },
    { t: 'badname', board: 'week', name: 'Ada', token: 'k'.repeat(32) },
    { t: 'sig', k: 5 },
    { t: 'take', i: 2 },
    { t: 'pick', k: 'swift' },
    { t: 'recover', code: 'ABCDE-12345' },
    { t: 'party', do: 'list' },
    { t: 'party', do: 'invite', id: 77 },
    { t: 'party', do: 'remove', n: 2 },
  ];
  for (const message of good) assert.deepEqual(read(message), message);
  const bad = [
    null,
    7,
    'join',
    [],
    [{ t: 'join' }],
    {},
    { t: 7 },
    { t: 'constructor' },
    { t: '__proto__' },
    { t: 'admin' },
    { t: 'dev', kill: 1 },
    { t: 'ping' },
    { t: 'ping', c: 'x'.repeat(900) },
    { t: 'join', name: { toString: 1 } },
    { t: 'join', name: 'x'.repeat(201) },
    { t: 'join', kind: 2 },
    { t: 'join', child: true },
    { t: 'join', token: [] },
    { t: 'rules' },
    { t: 'rules', age: 1990 },
    { t: 'report' },
    { t: 'badname', key: 'k'.repeat(21) },
    { t: 'badname', board: 'families', name: 'Ada' },
    { t: 'sig', k: -1 },
    { t: 'sig', k: 1.5 },
    { t: 'take', i: '1' },
    { t: 'pick' },
    { t: 'party', do: 'kick' },
    { t: 'account', do: 'erase', token: '' },
    { t: 'account', do: 'transfer' },
    { t: 'code' },
    { t: 'party', do: 'invite', id: 1e9 },
  ];
  for (const message of bad) assert.throws(() => read(message), JSON.stringify(message));
  assert.throws(() => readMessage('{"t":"join"', false));
  assert.deepEqual(read({ t: 'dev', kill: 1 }, true), { t: 'dev', kill: 1 });
});

// ---- the real server ----

const gameServer = await server({ TRUST_PROXY: '1', MAX_PER_IP: '6', MAX_PLAYERS_PER_IP: '2', DEV: '0' });
after(() => gameServer.close());

interface Message {
  t: string;
  why?: string;
  s?: number;
  protocol?: number;
}
/** A connection from an address, with everything it hears. */
async function connect(address: string) {
  const socket = new WebSocket(gameServer.ws, { headers: { 'x-forwarded-for': address } });
  const heard: Message[] = [];
  let code = 0;
  socket.on('error', () => {});
  socket.on('close', (closedWith) => {
    code = closedWith;
  });
  socket.on('message', (data, isBinary) => {
    if (!isBinary) heard.push(JSON.parse(String(data)));
  });
  await new Promise((resolve) => {
    socket.once('open', resolve);
    socket.once('close', resolve);
  });
  const until = async (isDone: () => boolean) => {
    for (let i = 0; i < 150 && !isDone(); i++) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.ok(isDone(), `heard ${heard.map(({ t }) => t).join()}, closed with ${code}`);
  };
  return {
    socket,
    heard,
    until,
    join: (name: string) => socket.send(JSON.stringify({ t: 'join', name, kind: 0, lang: 'en' })),
    hears: (type: string) => until(() => heard.some(({ t }) => t === type)),
    closes: (expected: number) => until(() => code === expected),
  };
}

test('the third player of an address hears why there is no place; another address can play', async () => {
  const players = await Promise.all([connect('7.0.0.1'), connect('7.0.0.1'), connect('7.0.0.1'), connect('7.0.0.2')]);
  for (const [index, player] of players.entries()) {
    player.join(`Player ${index}`);
    await player.hears(index === 2 ? 'refused' : 'welcome');
  }
  assert.equal(players[2]!.heard.find(({ t }) => t === 'refused')!.why, 'crowded');
  assert.equal(players[0]!.heard.find(({ t }) => t === 'welcome')!.protocol, PROTOCOL);
  for (const { socket } of players) socket.terminate();
});

test('nonsense ends the connection and keeps the address out; the server goes on for everyone else', async () => {
  const neighbour = await connect('8.0.0.2');
  neighbour.join('Neighbour');
  await neighbour.hears('welcome');
  const nonsense = [
    '{',
    'null',
    '[]',
    '{"t":"dev","kill":1}',
    '{"t":"party","do":{}}',
    Buffer.from([1, 2, 3]),
    Buffer.alloc(400, 255),
    Buffer.alloc(0),
    'x'.repeat(1500),
  ];
  const attacker = await connect('8.0.0.1');
  for (const packet of nonsense) attacker.socket.send(packet);
  await attacker.closes(1007);
  const again = await connect('8.0.0.1');
  await again.closes(4001);
  assert.equal(again.heard[0]!.why, 'banned');
  assert.ok(again.heard[0]!.s! > 200);
  neighbour.socket.send('{"t":"ping","c":1}');
  await neighbour.hears('pong');
  neighbour.socket.terminate();
});

test('a flood is cut off, a message that is too large as well', async () => {
  const [flood, giant] = await Promise.all([connect('9.0.0.1'), connect('9.0.0.2')]);
  for (let i = 0; i < 700; i++) flood.socket.send('{"t":"here"}');
  await flood.closes(1008);
  giant.socket.send('x'.repeat(5000));
  await giant.closes(1009);
});
