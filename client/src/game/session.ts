// The session: secret token, connection, reconnecting and joining. The interface only listens to the callbacks.
import { PROTOCOL } from '../../../shared/protocol.ts';
import type { Ranking } from '../../../shared/ranking.ts';
import { language } from '../i18n/index.ts';
import type { Colony, HornetQuota, Peek, Welcome } from '../net/messages.ts';
import type { Net } from '../net/net.ts';
import { load, save } from '../ui/store.ts';

export type { Card, Colony, Peek, Welcome } from '../net/messages.ts';

/** other: the bee was opened in another tab. version: the page is older than the server. */
export type Status = 'connecting' | 'online' | 'offline' | 'other' | 'version';

/** Waiting time before the next attempt to connect. */
const RETRY_SECONDS = [0.5, 1, 2, 4, 8];
const PEEK_INTERVAL_MS = 5000;
/** The ranking changes slowly. */
const RANKING_INTERVAL_MS = 14_000;
/** The page reloads itself for a new version at most this often. */
const RELOAD_INTERVAL_MS = 60_000;
const RELOAD_DELAY_MS = 900;
/** After a reload the game continues without the menu if it does not take longer than this. */
const RESUME_WINDOW_MS = 60_000;

export class Session {
  net: Net;
  name = load('name');
  token = load('token');
  /** The player's own invitation code. */
  inv = '';
  kind = 0;
  lives = 0;
  peek: Peek | null = null;
  colony: Colony | null = null;
  ranking: Ranking | null = null;
  status: Status = 'connecting';
  /** In the game, or trying to get back into it. */
  playing = false;
  onStatus: (status: Status) => void = () => {};
  onPeek: (peek: Peek) => void = () => {};
  onRanking: (ranking: Ranking) => void = () => {};
  onWelcome: (welcome: Welcome) => void = () => {};
  onRefused: (reason: 'full' | 'quota') => void = () => {};
  onRecover: (succeeded: boolean) => void = () => {};
  onCode: (code: string) => void = () => {};
  onColony: (colony: Colony) => void = () => {};
  private readonly url: string;
  private failedAttempts = 0;
  private rankingAskedAt = 0;
  private retryTimer = 0;
  /** Invitation code of the friend whose link opened the page. */
  private friend: string;
  private readonly digest: () => number | string | null;

  /** digest: fingerprint of the world in this page, or null as long as it is not built. */
  constructor(net: Net, url: string, digest: () => number | string | null) {
    this.net = net;
    this.url = url;
    this.digest = digest;
    this.friend = new URLSearchParams(location.search).get('with') ?? '';
    this.listenToConnection();
    this.listenToServer();
    this.stayConnected();
  }

  private listenToConnection() {
    const { net } = this;
    net.listen('open', () => {
      this.failedAttempts = 0;
      this.setStatus('online');
      if (this.playing) this.join();
      else this.ask();
    });
    net.listen('close', () => {
      if (this.status === 'other' || this.status === 'version') return;
      this.setStatus('offline');
      this.retry();
    });
    net.listen('other', () => {
      this.playing = false;
      this.setStatus('other');
    });
  }

  private listenToServer() {
    const { net } = this;
    net.listen('peek', (peek) => {
      this.peek = peek;
      this.colony = peek.col;
      this.onPeek(peek);
    });
    net.listen('ranking', (ranking) => {
      this.ranking = ranking;
      this.onRanking(ranking);
    });
    net.listen('col', (colony) => {
      this.colony = colony;
      this.onColony(colony);
    });
    net.listen('full', () => {
      this.playing = false;
      this.onRefused('full');
    });
    net.listen('quota', (quota) => this.refuseHornet(quota));
    net.listen('recovered', ({ token }) => {
      if (token) {
        this.token = token;
        save('token', token);
        this.rankingAskedAt = 0;
        this.ask();
      }
      this.onRecover(!!token);
    });
    net.listen('code', ({ code }) => this.onCode(code));
    net.listen('welcome', (welcome) => this.enter(welcome));
  }

  private stayConnected() {
    setInterval(() => {
      if (this.net.open && !this.playing && !document.hidden) this.ask();
    }, PEEK_INTERVAL_MS);
    addEventListener('online', () => {
      if (!this.net.open) this.connectAtOnce();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.net.open && this.status === 'offline') this.connectAtOnce();
    });
  }

  private refuseHornet(quota: HornetQuota) {
    this.playing = false;
    if (this.peek) this.peek.quota = quota;
    this.onRefused('quota');
  }

  private enter(welcome: Welcome) {
    const digest = this.digest();
    if (welcome.protocol !== PROTOCOL || (digest !== null && welcome.digest !== digest)) {
      this.reloadForNewVersion();
      return;
    }
    this.token = welcome.token;
    this.inv = welcome.inv;
    this.kind = welcome.kind;
    this.lives = welcome.lives;
    save('token', welcome.token);
    this.friend = '';
    this.playing = true;
    this.onWelcome(welcome);
  }

  private setStatus(status: Status) {
    if (status === this.status) return;
    this.status = status;
    this.onStatus(status);
  }

  // ---- connection ----

  connect() {
    clearTimeout(this.retryTimer);
    this.net.connect(this.url);
  }

  private connectAtOnce() {
    this.failedAttempts = 0;
    this.connect();
  }

  private retry() {
    clearTimeout(this.retryTimer);
    const seconds = RETRY_SECONDS[Math.min(this.failedAttempts, RETRY_SECONDS.length - 1)]!;
    this.failedAttempts++;
    // Spread out, so that not every player returns at the same moment.
    this.retryTimer = window.setTimeout(() => this.connect(), seconds * 1000 * (0.8 + Math.random() * 0.4));
  }

  /** The server runs a new version: the page reloads once. If that does not help, the message stays. */
  private reloadForNewVersion() {
    const wasPlaying = this.playing;
    this.playing = false;
    this.setStatus('version');
    const lastReload = Number(load('reload') || 0);
    if (Date.now() - lastReload <= RELOAD_INTERVAL_MS) return;
    save('reload', String(Date.now()));
    if (wasPlaying) save('again', `${Date.now()}:${this.kind}`);
    setTimeout(() => location.reload(), RELOAD_DELAY_MS);
  }

  /** Right after a reload for a new version the game continues without the menu: the kind of the bee, or null. */
  kindToResume(): number | null {
    const [reloadedAt, kind] = load('again').split(':').map(Number);
    save('again', '');
    const isRecent = reloadedAt && Date.now() - reloadedAt < RESUME_WINDOW_MS;
    return isRecent && this.token && this.name ? (kind ?? 0) : null;
  }

  // ---- requests ----

  /** Asks for the content of the menu. */
  ask() {
    this.net.send({ t: 'peek', token: this.token });
    if (Date.now() - this.rankingAskedAt < RANKING_INTERVAL_MS) return;
    this.rankingAskedAt = Date.now();
    this.net.send({ t: 'ranking', token: this.token });
  }

  private join() {
    this.net.send({
      t: 'join',
      name: this.name,
      kind: this.kind,
      token: this.token,
      lang: language(),
      ...(this.friend ? { with: this.friend } : {}),
    });
  }

  play(name: string, kind: number) {
    this.name = name;
    this.kind = kind;
    save('name', name);
    this.playing = true;
    if (this.net.open) this.join();
    else if (this.status === 'other') {
      this.setStatus('connecting');
      this.connect();
    }
  }

  /** Takes the bee back that was opened in another tab. */
  resume() {
    this.playing = true;
    this.setStatus('connecting');
    this.connect();
  }

  /** The bee retires to its cell: a new connection, back in the menu. */
  leave() {
    this.playing = false;
    this.net.drop();
    this.setStatus('connecting');
    this.connect();
  }

  reborn(trait: string, kind: number) {
    this.kind = kind;
    this.net.send({ t: 'reborn', trait, kind });
  }

  recover(code: string) {
    this.net.send({ t: 'recover', code });
  }

  code() {
    this.net.send({ t: 'code' });
  }

  signal(k: number) {
    this.net.send({ t: 'sig', k });
  }

  help() {
    this.net.send({ t: 'help' });
  }

  giveUp() {
    this.net.send({ t: 'giveup' });
  }

  get invite() {
    return `${location.origin}${location.pathname}?with=${this.inv}`;
  }
}
