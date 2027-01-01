// Apps of the stores carry the files of the game with them, so a server always meets pages that are older than itself. It
// has to understand what they send, and to send what they need: see "Older versions" in CONTRIBUTING.md.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { WebSocket } from 'ws';
import { server } from '../../scripts/stage.ts';
import { readMessage } from '../../server/message-shapes.ts';
import { DT } from '../../shared/constants.ts';
import { newBody, stepMove } from '../../shared/move.ts';
import { describeVersion, readVersion } from '../../shared/page-version.ts';
import {
  encodeRuns,
  MIN_PROTOCOL,
  PROTOCOL,
  Writer,
  writeEntity,
  writeInput,
  writeSelf,
} from '../../shared/protocol.ts';
import { Rng } from '../../shared/rng.ts';
import { World } from '../../shared/world.ts';
import { createGame, Player } from './helpers.ts';
import { BYTES, MEADOW, readLikePage14, SENT, WAYS } from './page-14.ts';

const OLDEST = 14;

test('there is a record of the oldest version that may connect', () => {
  assert.equal(MIN_PROTOCOL, OLDEST, 'page-14.ts has to give way to a record of the new oldest version');
  assert.ok(PROTOCOL >= MIN_PROTOCOL);
});

// ---- messages ----

test('the server understands everything that an older page sends', () => {
  const game = createGame();
  for (const message of SENT) {
    const player = new Player(game);
    // what belongs to the start page comes before the birth, everything else after it
    if (!['join', 'reborn', 'peek', 'recover'].includes(String(message.t))) player.join();
    const text = JSON.stringify(message);
    assert.doesNotThrow(() => game.message(player.client, readMessage(text, false)), text);
    player.leave();
  }
});

test('the helpers notice when something is missing that an older page needs', () => {
  readLikePage14({ t: 'kin', lv: 3, from: 2, free: 1 } as { t: string });
  readLikePage14({ t: 'kin', lv: 3, from: 2, free: 1, isNew: true } as { t: string });
  readLikePage14({ t: 'aMessageOfTomorrow' });
  const broken = [
    { t: 'kin', lv: 3, from: 2 },
    { t: 'kin', lv: '3', from: 2, free: 1 },
    { t: 'party', me: 1, l: [{ n: 1, id: 5 }] },
    { t: 'mates', l: [[1, 2, 3]] },
    { t: 'me' },
  ];
  for (const message of broken) assert.throws(() => readLikePage14(message), /a page of version 14 needs/);
});

const bytesOf = (write: (writer: Writer) => void) => {
  const writer = new Writer();
  write(writer);
  return Buffer.from(writer.done()).toString('hex');
};

test('messages in bytes are still the ones that an older page writes and reads', () => {
  const { input, self, being, runs } = BYTES;
  assert.equal(
    bytesOf((writer) => writeInput(writer, input.content)),
    input.bytes,
  );
  assert.equal(
    bytesOf((writer) => writeSelf(writer, self.content)),
    self.bytes,
  );
  assert.equal(
    bytesOf((writer) => writeEntity(writer, being.content, undefined)),
    being.bytes,
  );
  for (const { to, bytes } of being.changes)
    assert.equal(
      bytesOf((writer) => writeEntity(writer, { ...being.content, ...to }, { ...being.content })),
      bytes,
    );
  assert.equal(Buffer.from(encodeRuns(new Uint8Array(runs.content))).toString('hex'), runs.bytes);
});

// ---- the meadow ----

const world = new World();

test('the meadow is the one that older pages have built', () => {
  assert.equal(world.digest, MEADOW, 'apps with another meadow cannot play until they are updated');
});

test('bodies move in the way that older pages expect', () => {
  const env = { world, speed: 1, windX: 3, windZ: -2, canFly: true, dash: 2.4, isTwice: false };
  const STEPS = 15;
  const TICKS_PER_STEP = 20;
  /** The processors of two computers may round differently. */
  const TOLERANCE = 0.05;
  for (const { kind, from, buttons, to } of WAYS) {
    const { x, height, z } = from;
    const body = Object.assign(newBody(kind), { x, y: world.height(x, z) + height, z });
    const rng = new Rng(5);
    for (let step = 0; step < STEPS; step++) {
      const wish = { wx: rng.range(-1, 1), wy: 0, wz: rng.range(-1, 1), yaw: rng.range(-3, 3), pitch: 0 };
      const input = { ...wish, btn: buttons[step % buttons.length]! };
      for (let tick = 0; tick < TICKS_PER_STEP; tick++) stepMove(body, input, env, DT);
    }
    const end = [body.x, body.y, body.z];
    const isSame = end.every((value, axis) => Math.abs(value - to[axis]!) < TOLERANCE);
    assert.ok(isSame, `kind ${kind} from ${x}, ${z} ends at ${end.map((value) => value.toFixed(3))}`);
  }
});

// ---- what a page says about itself ----

test('the address of a connection names the version of the page and its app', () => {
  const read = (values: Record<string, string>) => readVersion(new URLSearchParams(values));
  const website = { protocol: PROTOCOL, store: '', app: '' } as const;
  const app = { protocol: 15, store: 'ios', app: '1.2.0' } as const;
  assert.deepEqual(read(describeVersion(website)), website);
  assert.deepEqual(read(describeVersion(app)), app);
  const unknown = { protocol: 0, store: '', app: '' };
  assert.deepEqual(read({}), unknown, 'a page from before these values');
  assert.deepEqual(read({ v: '-3', a: 'constructor', n: '1.0' }), unknown);
  assert.deepEqual(read({ v: '14.5', a: '', n: '1.0' }), unknown);
  assert.equal(read({ v: '15', a: 'steam', n: '<b>1</b>' }).app, '');
});

// ---- the real server ----

const APP = 'capacitor://localhost';
// nobody listens where the milestones go
const USAGE_URL = 'http://127.0.0.1:9/';
const gameServer = await server({ APP_ORIGINS: ` ${APP}, https://localhost`, USAGE_URL, DEV: '0' });
after(() => gameServer.close());

/** What a page hears first after it has connected, and the code with which the server has closed the connection. */
async function connect(query: string, origin?: string) {
  const socket = new WebSocket(`${gameServer.ws}${query}`, origin ? { origin } : {});
  const first = await new Promise<string>((resolve) => {
    socket.once('message', (data) => resolve(String(JSON.parse(String(data)).t)));
    socket.once('error', () => resolve('refused'));
    socket.once('open', () => socket.send(JSON.stringify({ t: 'peek', token: '' })));
  });
  const closed = new Promise<number>((resolve) => socket.once('close', resolve));
  if (first !== 'outdated') socket.close();
  return { first, code: first === 'refused' ? 0 : await closed };
}

test('only a page that is too old is turned away, and it hears why', async () => {
  const answers = await Promise.all(
    ['', `?v=${MIN_PROTOCOL}`, `?v=${PROTOCOL + 1}&a=ios&n=9.0`, `?v=${MIN_PROTOCOL - 1}`].map((query) =>
      connect(query),
    ),
  );
  assert.deepEqual(
    answers.map(({ first }) => first),
    ['peek', 'peek', 'peek', 'outdated'],
  );
  assert.equal(answers[3]!.code, 4001);
});

test('the apps that the operator has named may play and count, but get no cookie', async () => {
  const answers = await Promise.all(
    [APP, 'https://localhost', 'https://evil.example'].map((origin) => connect('', origin)),
  );
  assert.deepEqual(
    answers.map(({ first }) => first),
    ['peek', 'peek', 'refused'],
  );
  const post = (path: string, origin: string) =>
    fetch(`${gameServer.api}/${path}`, { method: 'POST', headers: { origin }, body: '{}' });
  const allowed = async (path: string, origin: string) =>
    (await post(path, origin)).headers.get('access-control-allow-origin');
  assert.equal(await allowed('milestone', APP), APP);
  assert.equal(await allowed('milestone', 'https://evil.example'), null);
  const keys = await post('keys', APP);
  assert.ok(!keys.ok, 'the keys are for the pages of the website');
  assert.equal(keys.headers.get('set-cookie'), null);
});
