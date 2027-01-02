// The session: the key of the account, connection, reconnecting and joining. The interface only listens to the callbacks.

import type { SharedPage } from '../../../shared/adventures.ts';
import {
  type AlbumEntry,
  type Branch,
  type LineageView,
  type LookPlace,
  packStyle,
  type Side,
  styleOf,
} from '../../../shared/lineage.ts';
import type { LoginNote, LoginWay } from '../../../shared/login.ts';
import type { KeyHolder } from '../../../shared/people.ts';
import { PROTOCOL } from '../../../shared/protocol.ts';
import type { Period, Ranking } from '../../../shared/ranking.ts';
import { CROWN_LOOK, crownStyle } from '../../../shared/results.ts';
import { language } from '../i18n/index.ts';
import { backUpKeys, forgetKey } from '../net/account-keys.ts';
import type { AccountAnswer, AccountWish, Card, Colony, Peek, RefusalReport, Welcome } from '../net/messages.ts';
import type { Net } from '../net/net.ts';
import { serverAddress } from '../platform/addresses.ts';
import { shell } from '../platform/shell.ts';
import {
  allKeys,
  forgetPerson,
  isChild,
  isVisitor,
  keyHolders,
  makePlaceFor,
  noteChild,
  readPerson,
} from '../ui/people.ts';
import { keepPerson, NOBODY, personInUse, usePerson } from '../ui/storage.ts';
import { load, save } from '../ui/store.ts';
import { beforeLeaving, couch, isHalf, neighbour, reloadPage, seat } from './seat.ts';

export type { Card, Colony, Peek, Welcome } from '../net/messages.ts';

/** Why the server does not let the player in. */
export type Refusal = 'full' | 'nohornet' | RefusalReport['why'];
export type RefusalDetails = Partial<RefusalReport>;
/** What a player can do with the lineage, see ui/panels/lineage/. Everything is answered with its new state. */
export type LineageRequest =
  | { do: 'open' }
  | { do: 'spend'; side: Side; branch: Branch }
  | { do: 'spread' | 'reset'; side: Side }
  | { do: 'look'; place: LookPlace; choice: number };

/** other: the bee was opened in another tab. version: the page is older than the server. Both stay until somebody acts. */
export type Status = 'connecting' | 'online' | 'offline' | 'other' | 'version';

/** Waiting time before the next attempt to connect. */
const RETRY_SECONDS = [0.5, 1, 2, 4, 8];

const PEEK_INTERVAL_MS = 5000;
/** The ranking changes slowly: how often to ask for it in the menu, during the game, and while its panel is open. */
const RANKING_INTERVAL_MS = 14_000;
const RANKING_INTERVAL_IN_GAME_MS = 24_000;
const RANKING_INTERVAL_WATCHED_MS = 4_500;
/** An answer that is this young is shown as it is when the panel opens. */
const FRESH_RANKING_MS = 2_000;
/** The server needs a moment to count the reward of a task. */
const REWARD_COUNTED_MS = 700;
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
  /** How long the player has done nothing, in seconds. */
  secondsAway: () => number = () => 0;
  onStatus: (status: Status) => void = () => {};
  onPeek: (peek: Peek) => void = () => {};
  onRanking: (ranking: Ranking) => void = () => {};
  onWelcome: (welcome: Welcome) => void = () => {};
  /** The server has not even let this network connect. */
  sentAway: RefusalReport | null = null;
  onRefused: (reason: Refusal, details?: RefusalDetails) => void = () => {};
  /** The player was away for too long: the bee has gone to rest. */
  onRest: () => void = () => {};
  onRecover: (succeeded: boolean) => void = () => {};
  /** Another account plays in this page from now on. */
  onSwitch: () => void = () => {};
  onAccount: (answer: AccountAnswer) => void = () => {};
  /** The logins of this account, as the server has told them last. */
  logins: LoginNote[] = [];
  onLogins: () => void = () => {};
  /** Somebody has given the account a login since this browser was here last, and it was not this browser. */
  onStrangeLogin: (logins: LoginNote[]) => void = () => {};
  /** The account of this page is gone for good. */
  onErased: () => void = () => {};
  /** The player has another name than before. */
  onRenamed: () => void = () => {};
  /** This app is too old for the server, and the player has to get a new one from its store. */
  onOutdated: () => void = () => {};
  /** The lineage as the server has told it last, and who wants to hear of the next answer. */
  lineage: LineageView | null = null;
  private readonly lineageWatchers = new Set<(lineage: LineageView) => void>();
  /** What the player wears, see packStyle() in shared/lineage.ts. */
  style = 0;
  onAlbum: (lives: AlbumEntry[], pages: SharedPage[]) => void = () => {};
  onLifeCard: (life: number, card: Card | null) => void = () => {};
  onColony: (colony: Colony) => void = () => {};
  private readonly url: string;
  private failedAttempts = 0;
  private rankingAskedAt = 0;
  /** The last answer has all rows of the boards. */
  private hasLongRanking = false;
  /** The panel with the ranking is open. */
  private isRankingWatched = false;
  /** The server keeps a place for this player, in the game or at the life card. */
  private hasPlace = false;
  /** After a life card: what the next life inherits. Null: there is a life to go on with. */
  private inherited: string | null = null;
  private retryTimer = 0;
  /** Seconds that the server wants us to wait, or 0. */
  private retryPause = 0;
  /** Invitation code of the friend whose link opened the page. */
  private friend: string;
  /** The next entry comes from the start screen: with a player in the other half, it leads to their side. */
  private isArrival = true;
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
    beforeLeaving(() => this.rememberLife());
  }

  private listenToConnection() {
    const { net } = this;
    net.listen('open', () => {
      this.failedAttempts = 0;
      this.setStatus('online');
      if (this.playing) void this.join();
      else this.ask();
    });
    net.listen('close', () => {
      this.hasPlace = false;
      if (this.isParted) return;
      this.setStatus('offline');
      this.retry();
    });
    net.listen('other', () => {
      this.playing = false;
      this.setStatus('other');
    });
    net.listen('outdated', () => this.becomeOutdated());
  }

  /** The connection was given up for a reason, so it does not come back by itself. */
  private get isParted() {
    return this.status === 'other' || this.status === 'version';
  }

  private listenToServer() {
    const { net } = this;
    net.listen('peek', (peek) => {
      this.peek = peek;
      this.colony = peek.col;
      this.style = peek.me?.style ?? 0;
      if (peek.me) noteChild(peek.me.child === 1);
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
    for (const reason of ['full', 'nohornet'] as const)
      net.listen(reason, () => {
        this.playing = false;
        this.onRefused(reason);
      });
    net.listen('refused', (refusal) => {
      const wasPlaying = this.playing;
      this.playing = false;
      this.hasPlace = false;
      if (refusal.s) this.sentAway = refusal;
      this.retryPause = refusal.s;
      if (wasPlaying) this.onRefused(refusal.why, refusal);
    });
    net.listen('peek', () => {
      this.sentAway = null;
    });
    // the life card can stay open for long: a new connection must not begin the next life before the player does
    net.listen('death', () => {
      this.playing = false;
    });
    net.listen('missed', () => {
      this.playing = false;
      this.hasPlace = false;
    });
    net.listen('rest', () => {
      this.playing = false;
      this.hasPlace = false;
      this.onRest();
    });
    net.listen('recovered', ({ token, name = '', child }) =>
      this.onRecover(!!token && this.openAccount({ key: token, name, child })),
    );
    net.listen('account', (answer) => {
      if (answer.do === 'child') noteChild(answer.child === 1);
      if (this.peek?.me) this.peek.me.signed = answer.logins.length ? 1 : undefined;
      this.logins = answer.logins;
      this.rememberLogins();
      this.onLogins();
      this.onAccount(answer);
    });
    net.listen('erased', () => this.loseAccount());
    net.listen('renamed', ({ name }) => {
      this.name = name;
      save('name', name);
      keepPerson();
      this.onRenamed();
    });
    net.listen('me', ({ style }) => {
      this.style = style;
    });
    net.listen('lineage', ({ points, level, trees, open, book, look, tales, lives }) => {
      this.lineage = { points, level, trees, open, book, look, tales, lives };
      // the chosen look does not know of the crown
      const style = packStyle(look);
      this.style = this.isCrowned ? crownStyle(style) : style;
      for (const tell of this.lineageWatchers) tell(this.lineage);
    });
    net.listen('album', (album) => {
      if ('card' in album) this.onLifeCard(album.id, album.card);
      else this.onAlbum(album.l, album.pages ?? []);
    });
    net.listen('done', () => setTimeout(() => this.askForRanking(FRESH_RANKING_MS), REWARD_COUNTED_MS));
    net.listen('welcome', (welcome) => this.enter(welcome));
  }

  private stayConnected() {
    setInterval(() => {
      if (!this.net.open || document.hidden) return;
      if (!this.playing) this.ask();
      else this.askForRanking(this.isRankingWatched ? RANKING_INTERVAL_WATCHED_MS : RANKING_INTERVAL_IN_GAME_MS);
    }, PEEK_INTERVAL_MS);
    addEventListener('online', () => {
      if (!this.net.open && !this.isParted) this.connectAtOnce();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.net.open && this.status === 'offline') this.connectAtOnce();
    });
  }

  /**
   * Whether this page can play with the server. A page of the website gets the same version by loading itself again. An app
   * keeps its files until its store brings new ones, and plays on as long as the meadow is the same.
   */
  private fits({ protocol, digest }: Welcome) {
    const own = this.digest();
    return (own === null || digest === own) && (protocol === PROTOCOL || shell !== null);
  }

  private enter(welcome: Welcome) {
    // first of all: somebody new needs this key also after the page has loaded itself again
    this.keepAccount(welcome);
    if (!this.fits(welcome)) {
      this.becomeOutdated();
      return;
    }
    this.inv = welcome.inv;
    this.kind = welcome.kind;
    this.lives = welcome.lives;
    this.friend = '';
    this.isArrival = false;
    this.inherited = null;
    this.playing = true;
    this.hasPlace = true;
    this.onWelcome(welcome);
    this.logins = welcome.logins ?? [];
    this.lookForStrangeLogins();
  }

  private keepAccount({ token, child }: Welcome) {
    this.token = token;
    save('token', token);
    noteChild(child === 1);
    keepPerson();
    void backUpKeys(keyHolders());
  }

  /** A code has brought another account. Returns false when somebody plays with it in the other half of the screen. */
  private openAccount(holder: KeyHolder): boolean {
    if (!makePlaceFor(holder)) return false;
    void backUpKeys(keyHolders());
    this.findPerson();
    return true;
  }

  /** The account was deleted: nobody can go on with it, and whoever plays next says who they are. */
  private loseAccount() {
    const key = forgetPerson(personInUse());
    if (key) void forgetKey(key, keyHolders());
    usePerson(NOBODY);
    this.switchPerson();
    this.onErased();
  }

  /** The storage has the keys of the accounts again. */
  findPerson() {
    this.readPerson();
    if (this.net.open) this.ask();
  }

  /** Somebody else plays from now on, see ui/people.ts. Only on the start screen. */
  switchPerson() {
    this.readPerson();
    // an answer about the one before may still be on its way
    this.leave();
  }

  private readPerson() {
    this.name = load('name');
    this.token = load('token');
    this.inv = '';
    if (this.peek) this.peek = { ...this.peek, me: null };
    this.lineage = null;
    this.logins = [];
    this.style = 0;
    this.rankingAskedAt = 0;
    this.onSwitch();
    readPerson();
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
    const usual = RETRY_SECONDS[Math.min(this.failedAttempts, RETRY_SECONDS.length - 1)]!;
    const seconds = Math.max(usual, this.retryPause);
    this.retryPause = 0;
    this.failedAttempts++;
    // Spread out, so that not every player returns at the same moment.
    this.retryTimer = window.setTimeout(() => this.connect(), seconds * 1000 * (0.8 + Math.random() * 0.4));
  }

  /** The server runs a version that this page cannot play with. */
  private becomeOutdated() {
    if (!shell) {
      this.reloadForNewVersion();
      return;
    }
    this.playing = false;
    this.hasPlace = false;
    this.net.drop();
    this.setStatus('version');
    this.onOutdated();
  }

  /** The page reloads once. If that does not help, the message stays. */
  private reloadForNewVersion() {
    this.rememberLife();
    this.playing = false;
    this.setStatus('version');
    const lastReload = Number(load('reload') || 0);
    if (Date.now() - lastReload <= RELOAD_INTERVAL_MS) return;
    save('reload', String(Date.now()));
    setTimeout(reloadPage, RELOAD_DELAY_MS);
  }

  /** The page is about to be loaded again: whoever plays wants to go on. */
  private rememberLife() {
    if (this.playing) save('again', `${Date.now()}:${this.kind}`);
  }

  /** Right after such a reload the game continues without the menu: the kind of the bee, or null. */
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
    this.askForRanking(RANKING_INTERVAL_MS);
  }

  /**
   * Asks for the ranking, unless it was asked for less than `pause` milliseconds ago. All rows are only sent to someone
   * who sees them.
   */
  private askForRanking(pause: number) {
    const isLong = !this.playing || this.isRankingWatched;
    if (isLong && !this.hasLongRanking) pause = 0;
    if (!this.net.open || Date.now() - this.rankingAskedAt < pause) return;
    this.rankingAskedAt = Date.now();
    this.hasLongRanking = isLong;
    this.net.send({ t: 'ranking', token: this.token, long: isLong ? 1 : 0 });
  }

  /** Place of a being in the ranking of the week, or 0. */
  placeOf(id: number): number {
    return this.colony?.ranked.find(([being]) => being === id)?.[1] ?? 0;
  }

  /** Somebody finds the name of a family in the ranking bad. */
  reportFamily(id: number) {
    this.net.send({ t: 'family', do: 'report', id, token: this.token });
  }
  /** The same for a player: one of the ranking, or one whose key the lists of this player have. */
  reportName(who: { board: Period; name: string } | { key: string }) {
    this.net.send({ t: 'badname', token: this.token, ...who });
  }

  /** While the panel with the ranking is open, its numbers follow the game. */
  watchRanking(isWatched: boolean) {
    this.isRankingWatched = isWatched;
    if (isWatched) this.askForRanking(FRESH_RANKING_MS);
  }

  /** Into the saved life, or after a life card into the next one. */
  private async join() {
    if (this.isArrival && couch && isHalf() && seat) {
      await couch.turnToEnter(seat);
      // the player has gone back to the start screen, or there is no connection any more
      if (!this.playing || !this.net.open) return;
    }
    const beside = this.isArrival ? neighbour()?.invite : undefined;
    this.net.send({
      ...(this.inherited === null ? { t: 'join' } : { t: 'reborn', trait: this.inherited }),
      name: this.name,
      kind: this.kind,
      token: this.token,
      lang: language(),
      away: Math.round(this.secondsAway()),
      ...(this.friend ? { with: this.friend } : {}),
      ...(beside ? { beside } : {}),
      ...(isChild() ? { child: 1 } : {}),
      // nobody can be in a family with somebody who is forgotten afterwards
      ...(isVisitor() ? { guest: 1 } : {}),
    });
  }

  /** Somebody is at the device: the place stays taken. */
  showPresence() {
    if (this.hasPlace && this.net.open) this.net.send({ t: 'here' });
  }

  play(name: string, kind: number) {
    this.name = name;
    this.kind = kind;
    save('name', name);
    this.inherited = null;
    this.playing = true;
    if (this.net.open) void this.join();
    else if (this.status === 'version') this.becomeOutdated();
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
    this.hasPlace = false;
    this.isArrival = true;
    if (this.status === 'version') return;
    this.net.drop();
    this.setStatus('connecting');
    this.connect();
  }

  /** Into the next life. Without a connection it begins as soon as there is one. */
  reborn(trait: string, kind: number) {
    this.kind = kind;
    this.inherited = trait;
    this.playing = true;
    if (this.net.open) void this.join();
    else this.connectAtOnce();
  }

  /** The keys tell the server which accounts are on the list already. */
  recover(code: string) {
    this.net.send({ t: 'recover', code, keys: allKeys() });
  }

  /** How one can sign in on this server. An app of a store would need a way back from the browser of the device. */
  get loginWays(): LoginWay[] {
    return shell ? [] : (this.peek?.ways ?? []);
  }

  /** Whether a login opens this account already. */
  get isSigned(): boolean {
    return !!this.peek?.me?.signed;
  }

  /** Somebody has just signed in. */
  noteLogin() {
    // this browser has done it: nobody has to be told
    save('logins', '');
    if (this.peek?.me) this.peek.me.signed = 1;
    if (this.net.open && !this.playing) this.ask();
  }

  /** Whoever had the account open for a moment could have given it a login of their own. */
  private lookForStrangeLogins() {
    const seen = load('logins');
    const strange = this.logins.filter(({ id }) => seen && !seen.split(' ').includes(String(id)));
    this.rememberLogins();
    if (strange.length) this.onStrangeLogin(strange);
  }

  private rememberLogins() {
    save('logins', this.logins.map(({ id }) => id).join(' ') || '0');
  }

  /** A login no longer opens this account. */
  unlink(id: number) {
    this.net.send({ t: 'account', do: 'unlink', token: this.token, id });
  }

  manageAccount(request: AccountWish, isOn = false) {
    this.net.send({
      t: 'account',
      do: request,
      token: this.token,
      ...(request === 'child' ? { on: isOn ? 1 : 0 } : {}),
    });
  }

  manageLineage(request: LineageRequest) {
    this.net.send({ t: 'lineage', token: this.token, ...request });
  }

  /** Hears every answer about the lineage, until the returned function is called. */
  watchLineage(watcher: (lineage: LineageView) => void): () => void {
    this.lineageWatchers.add(watcher);
    return () => this.lineageWatchers.delete(watcher);
  }

  /** Asks for the finished lives, or for the card of one of them. */
  openAlbum(life?: number) {
    this.net.send({ t: 'album', token: this.token, ...(life === undefined ? {} : { id: life }) });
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

  /** The player wears the crown of the week, in place of the chosen flower. */
  get isCrowned() {
    return styleOf(this.style, 'flower') === CROWN_LOOK;
  }

  /** The address of the start page, also when this page is one half of the screen or the page of an app. */
  get invite() {
    return serverAddress(`/?with=${this.inv}`);
  }
}
