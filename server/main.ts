// The game server: WebSocket connections and, in production, the static files of the built client.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import { MIN_PROTOCOL } from '../shared/protocol.ts';
import { BACKUP_HOURS } from '../shared/retention.ts';
import { Admin } from './admin.ts';
import { Client } from './client.ts';
import { answerErase, ERASE_PATH } from './erase-request.ts';
import { Game } from './game.ts';
import { Guard, networkOf, type Refusal } from './guard.ts';
import { answerKeys, KEYS_PATH } from './key-cookie.ts';
import { readLoginSettings } from './login/settings.ts';
import { LoginDesk } from './login.ts';
import { banMessage } from './moderation.ts';
import { addresses, isLocal, isLoopback } from './net.ts';
import { originOf } from './origin.ts';
import { Store } from './persist.ts';
import { sendJson } from './request.ts';
import { serveStatic } from './static.ts';
import { forwardUsage } from './usage.ts';

/** Several ports are separated by commas. The first one is the main address. */
const PORTS = (process.env.PORT ?? '8787').split(',').map(Number);
const HOST = process.env.HOST ?? '127.0.0.1';
const DIST = resolve(import.meta.dirname, '../dist');
const DATABASE = process.env.DB ?? resolve(import.meta.dirname, '../data/colonyte.db');
/** Limits for one address, see guard.ts. */
const MAX_PER_IP = Number(process.env.MAX_PER_IP ?? 16);
const MAX_PLAYERS_PER_IP = Number(process.env.MAX_PLAYERS_PER_IP ?? 8);
/** Number of trusted proxies in front of us. The address is read from the end of the list, where a client cannot add a false one. */
const TRUSTED_PROXIES = Number(process.env.TRUST_PROXY ?? 0);
/** LAN=1: only this computer, the local network and Tailscale can connect. */
const IS_LAN_ONLY = process.env.LAN === '1';
/** Where counted milestones go. Without it this server counts nothing. */
const USAGE_URL = process.env.USAGE_URL ?? '';
/** The most players at the same time, for a server that cannot carry the usual number. */
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS) || undefined;
/** Seconds without a sign of life after which a player gives up the place; 0: never. */
const AWAY_LIMIT = process.env.AWAY_LIMIT ? Number(process.env.AWAY_LIMIT) : undefined;
/** Opens the admin page at /admin/. Without it there is none. */
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? '';
/** Where the apps of the stores have their pages from, separated by commas, for example `capacitor://localhost`. */
const APP_ORIGINS: ReadonlySet<string> = new Set(
  (process.env.APP_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);
const MAX_MESSAGE_BYTES = 2048;
const PING_INTERVAL_MS = 15000;
const TIDY_INTERVAL_MS = 60_000;
/** Code of the closing of a connection that the guard has refused. */
const TURNED_AWAY = 4001;
const CLOSE_TIMEOUT_MS = 2000;
/** A page that was sent away tries again after this time at the earliest. */
const RETRY_SECONDS = 20;
const FIRST_BACKUP_MS = 600_000;
const BACKUP_INTERVAL_MS = BACKUP_HOURS * 3600_000;
/** Accounts that nobody has used for long are looked for once a day. */
const PRUNE_INTERVAL_MS = 24 * 3600_000;
/** How often a provider hears of logins that are gone. */
const FAREWELL_INTERVAL_MS = 300_000;
/** Time for the closing messages to reach the players. */
const SHUTDOWN_DELAY_MS = 300;

const store = new Store(DATABASE);
store.prune();
const guard = new Guard({ connections: MAX_PER_IP, players: MAX_PLAYERS_PER_IP });
const game = new Game({ store, guard, maxPlayers: MAX_PLAYERS, awayLimit: AWAY_LIMIT });
const loginSettings = readLoginSettings(process.env);
const desk =
  loginSettings && new LoginDesk({ settings: loginSettings, store, guard, profileOf: (id) => game.profileOf(id) });
game.loginWays = desk?.ways ?? [];
game.loginMails = () => desk?.mailsToday ?? null;
game.start();

// ---- connections ----

const webSockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES, perMessageDeflate: false });

/** Browsers may connect only from the game's own page. Other programs send no origin. */
function hasOwnOrigin(request: IncomingMessage): boolean {
  const { origin, host } = request.headers;
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** An app carries its pages with it. They may play and count milestones, but get nothing that needs a cookie. */
const isFromApp = ({ headers }: IncomingMessage) => APP_ORIGINS.has(headers.origin ?? '');

function forwardedAddress(request: IncomingMessage): string {
  const address = String(request.headers['x-forwarded-for'] ?? '')
    .split(',')
    .at(-TRUSTED_PROXIES)
    ?.trim();
  // nobody comes from this computer through a proxy, and whoever says so wants to have no limits
  return address && !isLoopback(address) ? address : '';
}

const addressOf = (request: IncomingMessage) =>
  (TRUSTED_PROXIES && forwardedAddress(request)) || request.socket.remoteAddress || '?';

const refusalMessage = (why: Refusal, ip: string) => ({
  t: 'refused',
  why,
  s: Math.max(guard.banLeft(ip), RETRY_SECONDS),
});

/** The journal shows a refused network once in a while, not with every attempt. */
const refusalNotedAt = new Map<string, number>();
function noteRefusal(why: Refusal, ip: string) {
  const network = networkOf(ip);
  if (Date.now() - (refusalNotedAt.get(network) ?? 0) < TIDY_INTERVAL_MS) return;
  refusalNotedAt.set(network, Date.now());
  game.journal.add('refused', null, why);
}

/** Tells the page why it cannot connect. A browser would not learn it from a refused handshake. */
function turnAway(request: IncomingMessage, socket: Duplex, head: Buffer, message: { t: string; why?: string }) {
  webSockets.handleUpgrade(request, socket, head, (webSocket) => {
    webSocket.on('error', () => webSocket.terminate());
    webSocket.send(JSON.stringify(message));
    webSocket.close(TURNED_AWAY, message.why ?? message.t);
    setTimeout(() => webSocket.terminate(), CLOSE_TIMEOUT_MS).unref();
  });
}

function acceptWebSocket(request: IncomingMessage, socket: Duplex, head: Buffer) {
  const ip = addressOf(request);
  const path = (request.url ?? '').split('?')[0]!;
  if (admin.isResponsibleFor(path)) {
    admin.acceptUpgrade(request, socket, head);
    return;
  }
  const mayPlay = path === '/ws' && (hasOwnOrigin(request) || isFromApp(request));
  const refusal = mayPlay ? guard.admit(ip) : 'hasty';
  // a flood of attempts gets no answer
  if (refusal === 'hasty') {
    socket.destroy();
    return;
  }
  if (refusal) {
    noteRefusal(refusal, ip);
    turnAway(request, socket, head, refusalMessage(refusal, ip));
    return;
  }
  // counted once, also when the handshake fails
  socket.once('close', () => guard.release(ip));
  const ban = game.moderation.banOfNetwork(ip);
  if (ban) {
    turnAway(request, socket, head, banMessage(ban, true));
    return;
  }
  const origin = originOf(request.headers, request.url);
  if (origin.protocol && origin.protocol < MIN_PROTOCOL) {
    turnAway(request, socket, head, { t: 'outdated' });
    return;
  }
  webSockets.handleUpgrade(request, socket, head, (webSocket) => {
    const client = new Client(webSocket, game, ip, origin);
    game.clients.add(client);
    game.journal.add('visit', client);
  });
}

// ---- pages ----

const serveFile = serveStatic(DIST);
const passOnUsage = USAGE_URL ? forwardUsage(USAGE_URL) : null;

/** Addresses for others in the network. Shown only on the computer that runs the server. */
function shareableAddresses(request: IncomingMessage) {
  if (!IS_LAN_ONLY || !isLoopback(request.socket.remoteAddress ?? '')) return [];
  return addresses().map(({ net, ip }) => ({ net, url: `http://${ip}:${PORTS[0]}` }));
}

function handleRequest(request: IncomingMessage, response: ServerResponse) {
  if (request.url === '/api/health') {
    sendJson(response, { ok: true, ...game.stats() });
    return;
  }
  if (request.url === '/api/addr') {
    sendJson(response, shareableAddresses(request));
    return;
  }
  if (admin.isResponsibleFor(request.url ?? '')) {
    void admin.handleRequest(request, response);
    return;
  }
  answerPage(request, response).catch(() => {
    if (!response.headersSent) response.statusCode = 500;
    response.end();
  });
}

/** What the page sends besides the WebSocket, and its files. */
function answerPage(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const isOwnPage = hasOwnOrigin(request);
  if (desk?.isResponsibleFor(request.url ?? '')) {
    return desk.answer(request, response, !!request.headers.origin && isOwnPage, addressOf(request));
  }
  // a browser always names the page that sends something
  if (request.headers.origin && isOwnPage) {
    if (request.url === KEYS_PATH) return answerKeys(store, request, response);
    if (request.url === ERASE_PATH) return answerErase(game, request, response, addressOf(request));
  }
  if (request.url === '/api/milestone' && passOnUsage && (isOwnPage || isFromApp(request))) {
    // without this a page from elsewhere would see its request fail
    if (!isOwnPage) response.setHeader('access-control-allow-origin', request.headers.origin!);
    return passOnUsage(request, response, addressOf(request));
  }
  return serveFile(request, response);
}

function listen(port: number, isMainPort: boolean) {
  // whoever sends a request slowly, to keep the connection, is cut off
  const server = createServer({ headersTimeout: 10_000, requestTimeout: 20_000 }, handleRequest);
  if (IS_LAN_ONLY) {
    server.on('connection', (socket) => {
      if (!isLocal(socket.remoteAddress ?? '')) socket.destroy();
    });
  }
  server.on('upgrade', acceptWebSocket);
  server.on('error', (error) => {
    console.log(`could not open port ${port}: ${error.message}`);
    // the game still runs when only a side port is taken
    if (isMainPort) process.exit(1);
  });
  // scripts/stage.ts and tests/e2e/update.ts wait for the words "server ready" in this line
  server.listen(port, HOST, () => console.log(`COLONYTE server ready: ${HOST}:${port}`));
  return server;
}

const admin = new Admin({ game, guard, webSockets, password: ADMIN_PASSWORD, addressOf, hasOwnOrigin });
const servers = PORTS.map((port, index) => listen(port, index === 0));

// ---- regular work ----

/** Drops connections that did not answer the previous ping. */
function pingClients() {
  for (const client of game.clients) {
    if (!client.alive) {
      client.ws.terminate();
      continue;
    }
    client.alive = false;
    client.ws.ping();
  }
}
setInterval(pingClients, PING_INTERVAL_MS).unref();
function tidy() {
  guard.tidy();
  game.moderation.tidy();
  game.reports.tidy();
  game.journal.tidy();
  store.visits.removeOld();
  store.keys.removeOldCodes();
  desk?.tidy();
  for (const [network, at] of refusalNotedAt) if (Date.now() - at > TIDY_INTERVAL_MS) refusalNotedAt.delete(network);
}
setInterval(tidy, TIDY_INTERVAL_MS).unref();
setInterval(() => store.prune(), PRUNE_INTERVAL_MS).unref();
if (desk) setInterval(() => void desk.sayFarewell(), FAREWELL_INTERVAL_MS).unref();

function backUp(directory: string) {
  try {
    store.backup(directory);
  } catch (error) {
    console.error('backup failed:', (error as Error).message);
  }
}
const backupDirectory = process.env.BACKUP_DIR;
if (backupDirectory) {
  setTimeout(backUp, FIRST_BACKUP_MS, backupDirectory).unref();
  setInterval(backUp, BACKUP_INTERVAL_MS, backupDirectory).unref();
}

// ---- shutdown ----

let isShuttingDown = false;
function shutDown() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  game.stop();
  game.saveAll(true);
  admin.close();
  for (const client of game.clients) client.ws.close(1001, 'the server is restarting');
  for (const server of servers) server.close();
  setTimeout(() => {
    store.close();
    process.exit(0);
  }, SHUTDOWN_DELAY_MS);
}
process.on('SIGINT', shutDown);
process.on('SIGTERM', shutDown);
