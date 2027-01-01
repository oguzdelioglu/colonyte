// The admin page behind /admin/: who is connected, what happens, what was reported, bans, families and bots. The page itself
// is a static file without secrets; everything it shows comes through a WebSocket that needs a session (admin/auth.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import type { WebSocket, WebSocketServer } from 'ws';
import type { AdminCommand, AdminMessage } from '../shared/admin.ts';
import { AdminAuth } from './admin/auth.ts';
import { readCommand, runCommand } from './admin/commands.ts';
import { listFamilies } from './admin/families.ts';
import { History } from './admin/history.ts';
import { listReports } from './admin/reports.ts';
import { describeNow } from './admin/state.ts';
import type { Game } from './game.ts';
import type { Guard } from './guard.ts';
import { isSecure, readObject } from './request.ts';

const PATH = '/api/admin/';
const LIVE_PATH = `${PATH}live`;
const STATE_INTERVAL_MS = 1000;
/** After somebody has come or gone the page learns it this soon. */
const SOON_MS = 60;
const SAMPLE_INTERVAL_MS = 60_000;
/** The history is stored after this many samples. */
const SAMPLES_PER_SAVE = 10;
const MAX_BODY_BYTES = 1024;
const MAX_PAGES = 8;
/** Nothing more is sent to a page that is this far behind. */
const MAX_UNSENT_BYTES = 1_000_000;
const SOCKET_OPEN = 1;
const SESSION_OVER = 4003;
/** These only look. */
const QUESTIONS: ReadonlySet<AdminCommand['t']> = new Set(['accounts', 'account']);
/** These can take messages of the chat back. */
const CLEANING: ReadonlySet<AdminCommand['t']> = new Set(['settle', 'takename', 'ban']);

export interface AdminOptions {
  game: Game;
  guard: Guard;
  webSockets: WebSocketServer;
  password: string;
  addressOf: (request: IncomingMessage) => string;
  hasOwnOrigin: (request: IncomingMessage) => boolean;
}

export class Admin {
  private readonly options: AdminOptions;
  private readonly auth: AdminAuth;
  private readonly history: History;
  /** The open pages, and when their session ends. */
  private readonly pages = new Map<WebSocket, number>();
  private samples = 0;
  private familiesHaveChanged = false;
  private reportsHaveChanged = false;
  private soon: NodeJS.Timeout | null = null;

  constructor(options: AdminOptions) {
    this.options = options;
    this.auth = new AdminAuth(options.password, options.game.store);
    this.history = new History(options.game);
    if (options.password && !this.auth.isEnabled)
      console.log('ADMIN_PASSWORD is too short: the admin page stays closed');
    options.game.journal.onEntry = (entry) => {
      this.broadcast({ t: 'news', entry });
      if (entry.what.startsWith('family')) this.familiesHaveChanged = true;
      if (entry.what === 'erased') this.forgetPlayer();
      this.sendStateSoon();
    };
    options.game.chat.onLine = (line) => this.broadcast({ t: 'said', line });
    options.game.reports.onChange = () => {
      this.reportsHaveChanged = true;
      this.sendStateSoon();
    };
    setInterval(() => this.sendState(), STATE_INTERVAL_MS).unref();
    setInterval(() => this.sample(), SAMPLE_INTERVAL_MS).unref();
  }

  // ---- requests ----

  isResponsibleFor = (path: string) => path.startsWith(PATH);

  async handleRequest(request: IncomingMessage, response: ServerResponse) {
    const path = (request.url ?? '').split('?')[0];
    response.setHeader('cache-control', 'no-store');
    if (!this.auth.isEnabled) return answer(response, 404, { why: 'off' });
    if (path === `${PATH}session` && request.method === 'GET')
      return answer(response, 200, { open: this.auth.sessionEnd(request) > 0 });
    // a browser always names the page that sends something
    const isOwnPage = !!request.headers.origin && this.options.hasOwnOrigin(request);
    if (request.method !== 'POST' || !isOwnPage) return answer(response, 403, {});
    if (path === `${PATH}login`) return this.logIn(request, response);
    if (path === `${PATH}logout`) {
      response.setHeader('set-cookie', this.auth.close(request, isSecure(request)));
      return answer(response, 200, {});
    }
    answer(response, 404, {});
  }

  private async logIn(request: IncomingMessage, response: ServerResponse) {
    const { guard, addressOf, game } = this.options;
    if (!guard.allowsLogin(addressOf(request))) return answer(response, 429, { why: 'wait' });
    const body = await readObject(request, MAX_BODY_BYTES);
    if (!this.auth.isPassword(body?.password)) return answer(response, 401, { why: 'password' });
    game.journal.add('login', null);
    response.setHeader('set-cookie', this.auth.open(isSecure(request)));
    answer(response, 200, {});
  }

  /** The live connection of a page. Everyone else is refused without an answer. */
  acceptUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
    const end = this.auth.sessionEnd(request);
    const isOwnPage = !!request.headers.origin && this.options.hasOwnOrigin(request);
    const isLive = (request.url ?? '').split('?')[0] === LIVE_PATH;
    if (!end || !isOwnPage || !isLive || this.pages.size >= MAX_PAGES) {
      socket.destroy();
      return;
    }
    this.options.webSockets.handleUpgrade(request, socket, head, (page) => this.open(page, end));
  }

  private open(page: WebSocket, end: number) {
    const { game } = this.options;
    this.pages.set(page, end);
    page.on('error', () => page.terminate());
    page.on('close', () => this.pages.delete(page));
    page.on('message', (data: Buffer, isBinary: boolean) => {
      const command = isBinary ? null : readCommand(data.toString());
      if (!command || end < Date.now()) return;
      send(page, runCommand(game, command));
      if (command.t === 'ban' || command.t === 'unban') this.sendBans();
      if (command.t === 'rename' || command.t === 'dissolve' || command.t === 'settle') this.sendFamilies();
      if (CLEANING.has(command.t)) this.sendChat();
      if (!QUESTIONS.has(command.t)) this.sendStateSoon();
    });
    send(page, { t: 'state', ...describeNow(game) });
    send(page, { t: 'journal', list: game.journal.list() });
    send(page, { t: 'chat', list: game.chat.list() });
    send(page, { t: 'history', list: this.history.list() });
    send(page, { t: 'bans', list: game.moderation.list() });
    send(page, { t: 'families', ...listFamilies(game) });
    send(page, { t: 'reports', ...listReports(game) });
  }

  // ---- news for the pages ----

  private broadcast(message: AdminMessage) {
    for (const page of this.pages.keys()) send(page, message);
  }
  private sendState() {
    if (!this.pages.size) return;
    for (const [page, end] of this.pages) if (end < Date.now()) page.close(SESSION_OVER, 'session over');
    this.broadcast({ t: 'state', ...describeNow(this.options.game) });
    if (this.familiesHaveChanged) this.sendFamilies();
    if (this.reportsHaveChanged) this.sendReports();
  }
  private sendStateSoon() {
    if (this.soon || !this.pages.size) return;
    this.soon = setTimeout(() => {
      this.soon = null;
      this.sendState();
    }, SOON_MS);
  }
  /** An account was deleted: nothing of it stays on the pages that are open. */
  private forgetPlayer() {
    this.familiesHaveChanged = true;
    this.broadcast({ t: 'journal', list: this.options.game.journal.list() });
    this.sendChat();
    this.sendBans();
  }
  private sendChat() {
    this.broadcast({ t: 'chat', list: this.options.game.chat.list() });
  }
  private sendBans() {
    this.broadcast({ t: 'bans', list: this.options.game.moderation.list() });
  }
  private sendFamilies() {
    this.familiesHaveChanged = false;
    this.broadcast({ t: 'families', ...listFamilies(this.options.game) });
  }
  private sendReports() {
    this.reportsHaveChanged = false;
    this.broadcast({ t: 'reports', ...listReports(this.options.game) });
  }
  private sample() {
    this.history.sample();
    if (++this.samples % SAMPLES_PER_SAVE === 0) this.history.save();
    if (!this.pages.size) return;
    this.broadcast({ t: 'history', list: this.history.list() });
    this.sendBans();
    this.sendFamilies();
    this.sendReports();
  }

  /** Before the server ends. */
  close() {
    this.history.save();
    for (const page of this.pages.keys()) page.close(1001, 'the server is restarting');
  }
}

function answer(response: ServerResponse, status: number, value: unknown) {
  response.statusCode = status;
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(value));
}

function send(page: WebSocket, message: AdminMessage) {
  if (page.readyState === SOCKET_OPEN && page.bufferedAmount < MAX_UNSENT_BYTES) page.send(JSON.stringify(message));
}
