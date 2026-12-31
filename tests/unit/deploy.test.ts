// Safety of the live server: backup while running, no connections from foreign pages, the real address behind a proxy.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { WebSocket } from 'ws';
import { server } from '../../scripts/stage.ts';
import { Store } from '../../server/persist.ts';
import { serveStatic } from '../../server/static.ts';

const folder = mkdtempSync(join(tmpdir(), 'colonyte-test-'));
const gameServer = await server({ TRUST_PROXY: '2', MAX_PER_IP: '2' });
after(async () => {
  await gameServer.close();
  rmSync(folder, { recursive: true, force: true });
});

/** Time in which the server closes a connection that it does not want. */
const REFUSAL_MS = 80;

/** Opens a socket to the game server, or returns null when it is refused. */
const connect = (headers: Record<string, string>) =>
  new Promise<WebSocket | null>((resolve) => {
    const socket = new WebSocket(gameServer.ws, { headers });
    socket.once('open', () =>
      setTimeout(() => resolve(socket.readyState === WebSocket.OPEN ? socket : null), REFUSAL_MS),
    );
    socket.once('error', () => resolve(null));
  });
/** Connects as the proxies in front of the server would do it. */
const connectVia = (...addresses: string[]) => connect({ 'x-forwarded-for': addresses.join(', ') });

test('backup: a readable copy of the open database, only the newest are kept, other files stay', async () => {
  const store = new Store(join(folder, 'a.db'));
  const backups = join(folder, 'backups');
  store.put('token', {
    name: 'Ada',
    bee: null,
    hornet: null,
    meta: { lives: 1, best: 0, heir: null, trait: '', seen: 0, inv: 'X', card: null },
  });
  store.setWorld('colony', { a: 1 });
  let newest = '';
  for (let i = 0; i < 4; i++) {
    newest = store.backup(backups, 2);
    if (i === 0) writeFileSync(join(backups, 'note.txt'), 'mine');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  store.close();
  const files = readdirSync(backups);
  assert.equal(files.filter((file) => file.endsWith('.db')).length, 2);
  assert.ok(files.includes('note.txt'));

  const copy = new Store(newest);
  assert.equal(copy.get('token')?.name, 'Ada');
  assert.deepEqual(copy.world('colony'), { a: 1 });
  copy.close();
});

test('a socket opens only from our own page or from outside a browser', async () => {
  const fromOwnPage = await connect({ origin: `http://127.0.0.1:${gameServer.port}` });
  const withoutOrigin = await connectVia('9.9.9.1', '1.1.1.1');
  assert.ok(fromOwnPage);
  assert.ok(withoutOrigin);
  assert.equal(await connect({ origin: 'https://other.example' }), null);
  assert.equal(await connect({ origin: 'null' }), null);
  fromOwnPage.terminate();
  withoutOrigin.terminate();
});

test('behind a proxy the limit counts for the address of the player; a forged address in front is useless', async () => {
  const PROXY = '1.1.1.1';
  const first = await connectVia('5.5.5.5', PROXY);
  const second = await connectVia('7.7.7.7', '5.5.5.5', PROXY);
  assert.ok(first);
  assert.ok(second);
  assert.equal(await connectVia('8.8.8.8', '5.5.5.5', PROXY), null);
  const otherPlayer = await connectVia('6.6.6.6', PROXY);
  assert.ok(otherPlayer);
  for (const socket of [first, second, otherPlayer]) socket.terminate();
});

test('pages are sent with full addresses, compressed, and in a form that a proxy may not change', async () => {
  const site = join(folder, 'site');
  mkdirSync(site);
  // letters outside ASCII: length in bytes and in characters differ
  const text = 'bée '.repeat(400);
  writeFileSync(join(site, 'index.html'), `<meta property="og:image" content="/og.jpg">${text}`);
  const serveFile = serveStatic(site);
  const web = createServer((request, response) => void serveFile(request, response));
  await new Promise<void>((resolve) => web.listen(0, '127.0.0.1', resolve));
  after(() => {
    web.close();
  });
  const url = `http://127.0.0.1:${(web.address() as AddressInfo).port}/`;
  for (const encoding of ['br', 'gzip', 'identity']) {
    const isCompressed = encoding !== 'identity';
    const response = await fetch(url, { headers: { 'accept-encoding': encoding, 'x-forwarded-proto': 'https' } });
    const html = await response.text();
    assert.equal(response.headers.get('content-encoding'), isCompressed ? encoding : null);
    assert.match(response.headers.get('cache-control')!, /no-transform/);
    assert.ok(html.includes(`content="https://127.0.0.1:`) && html.includes('/og.jpg"'));
    if (isCompressed) assert.ok(Number(response.headers.get('content-length')) < 500);
  }
});
