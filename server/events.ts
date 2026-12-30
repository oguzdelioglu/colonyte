// Dünya olayları: birkaç dakikada bir bütün kolonin ortak işi. Nektar akını, karınca akını, güve gecesi ve yusufçuk sürüsü.
// Yalnız oyuncu varken başlar; herkesin katkısı ortak sayaca yazılır, katkısı olan herkes ödül alır.
import { Kind } from '../shared/constants.ts';
import { AREAS, blooms } from '../shared/wild.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

export type EventKind = 'flow' | 'ants' | 'moths' | 'swarm';
interface Live {
  k: EventKind;
  n: number;
  goal: number;
  until: number;
  zone: number;
  at: [number, number, number, number];
  who: Map<Ent, number>;
  lost: number;
}
const LENGTH: Record<EventKind, number> = { flow: 180, ants: 160, moths: 150, swarm: 130 };
export class Events {
  g: Game;
  cur: Live | null = null;
  next = 0;
  private last = '';
  private told = -1;
  constructor(g: Game) {
    this.g = g;
  }
  private get bees() {
    let n = 0;
    for (const c of this.g.clients) if (c.ent?.isBee && !c.ent.rookie) n++;
    return n;
  }
  /** Saniyede bir. */
  step() {
    const g = this.g;
    const c = this.cur;
    const N = this.bees;
    if (!this.next) this.next = g.time + g.rng.range(100, 160);
    if (c) {
      if (
        c.k === 'ants' &&
        c.n + g.wild.list.filter((b) => b.guest && b.e.kind === Kind.ant && b.e.alive).length < c.goal &&
        g.rng.chance(0.4)
      )
        g.wild.spawn(Kind.ant, 8, true);
      if (c.k === 'moths' && c.n + g.wild.alive(Kind.moth) < c.goal && g.rng.chance(0.4))
        g.wild.spawn(Kind.moth, 8, true);
      if (g.time > c.until) this.end(false);
      else if (this.told !== c.n) {
        this.told = c.n;
        this.tell();
      }
      return;
    }
    if (!N) {
      this.next = Math.max(this.next, g.time + 40);
      return;
    }
    if (g.time < this.next) return;
    const L = (['flow', 'ants', 'moths', 'swarm'] as EventKind[]).filter((k) => k !== this.last && this.can(k));
    if (!L.length) {
      this.next = g.time + 30;
      return;
    }
    this.start(g.rng.pick(L));
  }
  private can(k: EventKind) {
    const S = this.g.sky;
    const s = S.cal.season;
    const fair = s > 0.1 && s < 2.8 && S.rain < 0.25 && S.temp > 11;
    return k === 'moths'
      ? S.night > 0.6 && s > 0.2 && s < 2.8
      : k === 'ants'
        ? fair && S.night < 0.9
        : fair && S.night < 0.35;
  }
  start(k: EventKind) {
    const g = this.g;
    const N = Math.max(1, this.bees);
    const W = g.world;
    const r = g.rng;
    let zone = 8;
    let at: Live['at'] = [...W.gate(6), 60] as Live['at'];
    let goal = 1;
    if (k === 'flow') {
      const L = [0, 1, 2, 3, 4].filter((z) => blooms(W, z).length > 20);
      if (!L.length) return;
      zone = r.pick(L);
      goal = 14 + 12 * N;
    } else if (k === 'swarm') {
      zone = r.pick([0, 1, 2, 4]);
      goal = 3 + 2 * N;
    } else goal = k === 'ants' ? Math.min(16, 4 + 2 * N) : Math.min(10, 3 + N);
    if (k === 'flow' || k === 'swarm') {
      const A = AREAS[zone]!;
      at = [A.x, W.height(A.x, A.z) + 22, A.z, k === 'flow' ? A.r * 0.8 : 190];
    }
    this.cur = { k, n: 0, goal, until: g.time + LENGTH[k], zone, at, who: new Map(), lost: 0 };
    this.last = k;
    this.told = 0;
    if (k === 'flow') {
      g.flora.boost = zone;
      g.wild.spawn(Kind.crab, zone, true);
      g.wild.spawn(Kind.mantis, zone, true);
    } else if (k === 'swarm')
      for (let i = 0; i < Math.min(6, 2 + N); i++) {
        const b = g.wild.spawn(Kind.dragonfly, zone, true);
        if (b) {
          b.hx = at[0];
          b.hz = at[2];
          const a = r.range(0, 6.28);
          Object.assign(b.e.body, { x: at[0] + Math.cos(a) * 170, z: at[2] + Math.sin(a) * 170, y: at[1] + 26 });
        }
      }
    else if (k === 'ants') for (let i = 0; i < Math.min(8, goal); i++) g.wild.spawn(Kind.ant, 8, true);
    else for (let i = 0; i < Math.min(5, goal); i++) g.wild.spawn(Kind.moth, 8, true);
    this.tell(1);
  }
  stolen(n: number) {
    if (this.cur?.k === 'ants') this.cur.lost += n;
  }
  /** Katkı: toplanan öz, öldürülen ya da atlatılan canlı. */
  did(e: Ent, what: 'sip' | 'kill' | 'dodge' | 'hit', kind: number, v: number) {
    const c = this.cur;
    if (!c || !e.isBee || e.bot) return;
    const ok =
      c.k === 'flow'
        ? what === 'sip' && kind === c.zone
        : c.k === 'ants'
          ? what === 'kill' && kind === Kind.ant
          : c.k === 'moths'
            ? what === 'kill' && kind === Kind.moth
            : kind === Kind.dragonfly && what !== 'sip';
    if (!ok) return;
    c.n = Math.min(c.goal, c.n + v);
    c.who.set(e, (c.who.get(e) ?? 0) + v);
    if (c.n >= c.goal - 1e-6) this.end(true);
  }
  end(ok: boolean) {
    const g = this.g;
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    this.next = g.time + g.rng.range(210, 380);
    g.flora.boost = -1;
    for (const b of [...g.wild.list]) if (b.guest && b.e.kind !== Kind.moth && !(c.k === 'moths')) g.wild.remove(b);
    if (c.k === 'moths' && ok) for (const b of [...g.wild.list]) if (b.guest) g.wild.remove(b);
    for (const q of g.clients) {
      const e = q.ent;
      if (!e?.isBee) continue;
      const mine = c.who.get(e) ?? 0;
      const won = ok && mine > 0;
      if (won) {
        g.gain(e, c.k === 'flow' ? 'forager' : 'guard', 14);
        e.energy = Math.min(100, e.energy + 30);
        if (e.hp > 0) e.hp = Math.min(100, e.hp + 25);
        e.stat.event = (e.stat.event ?? 0) + 1;
      }
      q.event({ t: 'evend', k: c.k, ok: ok ? 1 : 0, mine: won ? 1 : 0, lost: c.lost || undefined });
    }
  }
  state(fresh = 0) {
    const c = this.cur;
    return c
      ? {
          t: 'event',
          k: c.k,
          n: +c.n.toFixed(1),
          goal: c.goal,
          s: Math.round(c.until - this.g.time),
          zone: c.zone,
          at: c.at.map(Math.round),
          fresh,
        }
      : null;
  }
  private tell(fresh = 0) {
    const m = this.state(fresh);
    if (m) for (const c of this.g.clients) if (c.ent?.isBee) c.event(m);
  }
}
