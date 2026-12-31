// The way of the milestones through the game server: what is passed on, and what is refused.
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { forwardUsage, readEvent } from '../../server/usage.ts';

const VISITOR = '0b8f6a52-3f0e-4c1c-9d0a-5b1f7c1f2a11';
const message = (changes: object = {}) =>
  JSON.stringify({
    event: 'join_game',
    distinct_id: VISITOR,
    timestamp: '2026-01-02T03:04:05.000Z',
    properties: { side: 'bee', $host: 'colonyte.com' },
    ...changes,
  });

const received: Record<string, unknown>[] = [];
let service: Server;
let game: Server;
let address = '';

const listen = (server: Server) =>
  new Promise<string>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`)),
  );
const post = (body: string, ip = '203.0.113.7') =>
  fetch(address, { method: 'POST', body, headers: { 'x-test-ip': ip } }).then(({ status }) => status);

before(async () => {
  service = createServer(async (request, response) => {
    let body = '';
    for await (const part of request) body += part;
    received.push(JSON.parse(body));
    response.end('{}');
  });
  const handle = forwardUsage(await listen(service));
  game = createServer((request, response) => void handle(request, response, String(request.headers['x-test-ip'])));
  address = await listen(game);
});
after(() => {
  for (const server of [service, game]) {
    server.close();
    server.closeAllConnections();
  }
});

test('an event is passed on with our key, the prefix of the game and the address of the player', async () => {
  const forged = { api_key: 'phc_other', properties: { side: 'bee', $ip: '198.51.100.1' } };
  assert.equal(await post(message(forged)), 204);
  for (let tries = 0; !received.length && tries < 100; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
  const [event] = received;
  assert.equal(event!.event, 'colonyte_join_game');
  assert.equal(event!.distinct_id, VISITOR);
  assert.notEqual(event!.api_key, 'phc_other');
  assert.deepEqual(event!.properties, { side: 'bee', $ip: '203.0.113.7' });
});

test('everything else is refused and not passed on', async () => {
  const before = received.length;
  const bad = ['', 'null', '[]', '{', message({ event: 'Bad Name' }), message({ distinct_id: 'x' })];
  bad.push(message({ timestamp: 'x' }), message({ properties: [] }), 'x'.repeat(9000));
  for (const body of bad) assert.equal(await post(body), 400, body.slice(0, 60));
  assert.equal((await fetch(address)).status, 405);
  assert.equal(received.length, before);
});

test('one address cannot flood the service', async () => {
  const answers = await Promise.all(Array.from({ length: 70 }, () => post('{', '203.0.113.8')));
  assert.equal(answers.filter((status) => status === 429).length, 10);
  assert.equal(await post('{', '203.0.113.9'), 400);
});

test('properties keep only plain values of limited length', () => {
  const properties = { ok: 1, yes: true, long: 'x'.repeat(900), deep: { a: 1 }, 'bad name': 1, nothing: null };
  const event = readEvent(message({ properties }));
  assert.deepEqual(event!.properties, { ok: 1, yes: true, long: 'x'.repeat(500) });
});
