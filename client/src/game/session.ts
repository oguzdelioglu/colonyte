// Oturum: gizli anahtar, bağlantı, yeniden bağlanma ve katılma. Arayüz yalnız geri çağrıları dinler.
import { PROTOCOL } from '../../../shared/protocol.ts';
import type { Net } from '../net/net.ts';
import { load, save } from '../ui/store.ts';
import { language } from '../i18n/index.ts';

export interface Colony {
  pop: number;
  honey: number;
  nectar: number;
  pollen: number;
  brood: number;
  larva: number;
  dirty: number;
  clean: number;
  built: number;
  temp: number;
  gate: number;
  gen: number;
  queen: number | boolean;
  bees: number;
  hornets: number;
  players: number;
  nest: number;
  top: { id: number; n: string; s: number }[];
}
export interface Peek {
  me: {
    name: string;
    bee: { age: number; hp: number } | null;
    hornet: { age: number; hp: number } | null;
    lives: number;
  } | null;
  quota: { cap: number; have: number };
  players: number;
  now: number;
  col: Colony;
}
export interface Card {
  name: string;
  kind: number;
  cause: string;
  by: string;
  age: number;
  full: boolean;
  gen: number;
  job: string;
  lv: number[];
  flowers: number;
  nectar: number;
  pollen: number;
  fed: number;
  clean: number;
  built: number;
  honey: number;
  dances: number;
  rescues: number;
  balls: number;
  prey: number;
  km: number;
  trait: string /** ömür boyu kazanılan yetenekler ve avlanan hayvan sayısı */;
  perks?: string[];
  hunts?: number;
  life: number;
  date: number;
}
export interface Welcome {
  id: number;
  token: string;
  inv: string;
  protocol: number;
  digest: number | string;
  now: number;
  kind: number;
  yaw: number;
  lives: number;
}
export type Status = 'connecting' | 'online' | 'offline' | 'other' | 'version';
const BACKOFF = [0.5, 1, 2, 4, 8];

export class Session {
  net: Net;
  name = load('name');
  token = load('token');
  inv = '';
  kind = 0;
  lives = 0;
  peek: Peek | null = null;
  col: Colony | null = null;
  status: Status = 'connecting'; /** oyunda ya da oyuna dönmeye çalışıyor */
  playing = false;
  private url: string;
  private tries = 0;
  private timer = 0;
  private friend: string;
  private digest: () => number | string | null;
  onStatus: (s: Status) => void = () => {};
  onPeek: (p: Peek) => void = () => {};
  onWelcome: (m: Welcome) => void = () => {};
  onRefused: (why: 'full' | 'quota') => void = () => {};
  onRecover: (ok: boolean) => void = () => {};
  onCode: (code: string) => void = () => {};
  onColony: (c: Colony) => void = () => {};
  /** digest: istemcinin dünya özeti; dünya henüz kurulmadıysa null. */
  constructor(net: Net, url: string, digest: () => number | string | null) {
    this.net = net;
    this.url = url;
    this.digest = digest;
    this.friend = new URLSearchParams(location.search).get('with') ?? '';
    net.listen('open', () => {
      this.tries = 0;
      this.set('online');
      if (this.playing) this.join();
      else this.ask();
    });
    net.listen('close', () => {
      if (this.status === 'other' || this.status === 'version') return;
      this.set('offline');
      this.retry();
    });
    net.listen('other', () => {
      this.playing = false;
      this.set('other');
    });
    net.listen('peek', (m: Peek) => {
      this.peek = m;
      this.col = m.col;
      this.onPeek(m);
    });
    net.listen('col', (m: Colony) => {
      this.col = m;
      this.onColony(m);
    });
    net.listen('full', () => {
      this.playing = false;
      this.onRefused('full');
    });
    net.listen('quota', (m) => {
      this.playing = false;
      if (this.peek) this.peek.quota = m;
      this.onRefused('quota');
    });
    net.listen('recovered', (m) => {
      if (m.token) {
        this.token = m.token;
        save('token', m.token);
        this.ask();
      }
      this.onRecover(!!m.token);
    });
    net.listen('code', (m) => this.onCode(m.code));
    net.listen('welcome', (m: Welcome) => {
      const d = this.digest();
      if (m.protocol !== PROTOCOL || (d !== null && m.digest !== d)) {
        this.stale();
        return;
      }
      this.token = m.token;
      this.inv = m.inv;
      this.kind = m.kind;
      this.lives = m.lives;
      save('token', m.token);
      this.friend = '';
      this.playing = true;
      this.onWelcome(m);
    });
    setInterval(() => {
      if (this.net.open && !this.playing && !document.hidden) this.ask();
    }, 5000);
    addEventListener('online', () => {
      if (!this.net.open) {
        this.tries = 0;
        this.connect();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.net.open && this.status === 'offline') {
        this.tries = 0;
        this.connect();
      }
    });
  }
  private set(s: Status) {
    if (s === this.status) return;
    this.status = s;
    this.onStatus(s);
  }
  connect() {
    clearTimeout(this.timer);
    this.net.connect(this.url);
  }
  private retry() {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(
      () => this.connect(),
      BACKOFF[Math.min(this.tries++, BACKOFF.length - 1)]! * 1000 * (0.8 + Math.random() * 0.4),
    );
  }
  /** Yeni sürüm yayınlanmış: sayfa bir kez yenilenir, düzelmezse ileti kalır. */
  private stale() {
    const was = this.playing;
    this.playing = false;
    this.set('version');
    const last = Number(load('reload') || 0);
    if (Date.now() - last > 60000) {
      save('reload', String(Date.now()));
      if (was) save('again', `${Date.now()}:${this.kind}`);
      setTimeout(() => location.reload(), 900);
    }
  }
  /** Sürüm yenilemesinden hemen sonra oyuna menüsüz dönülür: arının türü ya da null. */
  again(): number | null {
    const [at, kind] = load('again').split(':').map(Number);
    save('again', '');
    return at && Date.now() - at < 60000 && this.token && this.name ? (kind ?? 0) : null;
  }
  ask() {
    this.net.send({ t: 'peek', token: this.token });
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
      this.set('connecting');
      this.connect();
    }
  }
  /** Başka sekmede açılan arıyı bu sekmeye geri alır. */
  resume() {
    this.playing = true;
    this.set('connecting');
    this.connect();
  }
  /** Hücresine çekilir: bağlantı yenilenir, menüye dönülür. */
  leave() {
    this.playing = false;
    this.net.drop();
    this.set('connecting');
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
