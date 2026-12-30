// Yön bulma: görevin şu anki adımını, dünyadaki yerini ve bölgesini bulur; kovan, besin, alarm ve yardım işaretlerini üretir.

import { Mode } from '../../../shared/actions.ts';
import { Cell, neighbors } from '../../../shared/comb.ts';
import { Kind } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import { RINGS, ringAt } from '../../../shared/rings.ts';
import { CELLS_PER_SIDE, FLOWERS, HIVE, NEST, POND, Surf, type World } from '../../../shared/world.ts';
import { type MessageKey, t } from '../i18n/index.ts';
import type { Net, Remote } from '../net/net.ts';
import { KIND_OF, QUARRY, type ThreatKind } from './threat.ts';

export type MarkKind =
  'goal' | 'hive' | 'nest' | 'exit' | 'site' | 'food' | 'dance' | 'alarm' | 'sos' | 'signal' | 'friend' | 'event';
export interface Mark {
  key: string;
  kind: MarkKind;
  x: number;
  y: number;
  z: number;
  label: string;
  until: number /** dünya üzerinde de göster */;
  world: boolean;
  id?: number;
  icon?: string;
}
/** Sunucudan gelen görev. at: [x, y, z, yarıçap]. */
export interface Duty {
  k: string;
  n: number;
  goal: number;
  job: string;
  step: number;
  at?: [number, number, number, number];
  zone?: number;
  seen?: number[];
  who?: number;
  ttl?: number;
  risk?: 1 | 2 | 3;
}
type V = [number, number, number];
/** Görevin şu anki adımı: ne yapılacak (say), nerede (p), hangi bölge (r), hangi arı (who), hangi petek gözleri (want). */
export interface Step {
  say: MessageKey;
  p: V | null;
  r: number;
  who?: number;
  want?: [number, number, number, number];
  flower?: number;
  cell?: number /** renk: 0 bal, 1 acil, 2 su */;
  tone?: number /** aranan canlı */;
  foe?: ThreatKind;
}
interface Me {
  kind: number;
  nectar: number;
  pollen: number;
  water: number;
  resin: number;
  jelly: number;
  prey: boolean;
  canFly: boolean;
  energy: number;
  mode: number;
  cargo: boolean;
}
export class Guide {
  marks = new Map<string, Mark>();
  duty: Duty | null = null;
  step: Step | null = null;
  site: { x: number; z: number; sp: number } | null = null; /** gidilecek yere uzaklık */
  far = 0; /** görev ilerlemeden geçen süre */
  idle = 0;
  private world: World;
  private net: Net;
  private at = 0;
  private flower = -1;
  private nb: number[] = [];
  private time = 0;
  private hungry = false;
  private been: number[] = [];
  private last = '';
  constructor(world: World, net: Net) {
    this.world = world;
    this.net = net;
    const put = (
      key: string,
      kind: MarkKind,
      x: number,
      y: number,
      z: number,
      label: string,
      sec: number,
      id?: number,
      icon?: string,
    ) => this.marks.set(key, { key, kind, x, y, z, label, until: this.time + sec, world: true, id, icon });
    net.listen('welcome', () => {
      this.marks.clear();
      this.duty = this.step = null;
      this.site = null;
      this.flower = -1;
      this.been = [];
    });
    net.listen('duty', (m) => {
      const s = `${m.k}|${m.step}|${m.n}`;
      if (s !== this.last) this.idle = 0;
      this.last = s;
      if (this.duty?.k !== m.k) this.been = [];
      this.duty = m;
      this.at = 0;
    });
    net.listen('me', (m) => {
      this.site = m.site || null;
    });
    net.listen('event', (m) => {
      const [x, y, z] = m.at;
      put('event', 'event', x, m.zone === 8 ? y : y + 14, z, '', m.s, undefined, m.k);
    });
    net.listen('evend', () => this.marks.delete('event'));
    net.listen('dance', (m) =>
      put(
        'dance',
        'dance',
        m.x,
        world.height(m.x, m.z) + 34,
        m.z,
        t('markers.dance', { name: m.by || t('menu.bee') }),
        260,
      ),
    );
    net.listen('alarm', (m) => put('alarm', 'alarm', m.x, m.y + 3, m.z, t('markers.alarm'), 10));
    net.listen('sos', (m) => put(`sos${m.id}`, 'sos', m.x, m.y + 2, m.z, t('markers.hurt', { name: m.by }), 60, m.id));
    net.listen('rescued', () => {
      for (const k of this.marks.keys()) if (k.startsWith('sos')) this.marks.delete(k);
    });
    net.listen('sig', (m) => {
      if (m.id !== net.self?.id)
        put(`sig${m.id}`, 'signal', m.x, m.y + 3, m.z, '', m.k === 2 ? 14 : 9, m.id, String(m.k));
    });
    net.listen('friend', (m) => put('friend', 'friend', 0, -9999, 0, t('status.friend', { name: m.by }), 1e9, m.id));
  }
  /** En yakın uygun hücre; aynı yüzdekiler önceliklidir. */
  private cell(b: Body, ok: (byte: number, id: number) => number): number {
    const C = this.net.comb;
    const W = this.world;
    const side = b.tag === Surf.comb && b.mode !== Mode.fly ? b.ref * 2 + (b.nx > 0 ? 1 : 0) : -1;
    let best = -1;
    let bs = 1e9;
    const o: number[] = [];
    for (let i = 0; i < C.length; i++) {
      const v = ok(C[i]!, i);
      if (v <= 0) continue;
      W.cell(i, o);
      const s = Math.floor(i / CELLS_PER_SIDE);
      const d =
        Math.hypot(o[1]! - b.y, o[2]! - b.z) +
        (side < 0 ? Math.abs(o[0]! + o[3]! * 4 - b.x) * 0.8 : s === side ? 0 : 30) -
        v * 3;
      if (d < bs) {
        bs = d;
        best = i;
      }
    }
    return best;
  }
  /** En yakın uygun çiçek. skip: gidilmiş çiçek ya da tadılmış türler. */
  /** Yük yeri olan ürünler: dolu sepetle polen, dolu kursakla nektar gösterilmez. */ private room = {
    n: true,
    p: true,
  };
  private bloom(
    b: Body,
    want: 'nectar' | 'pollen' | 'any',
    skip: (id: number, sp: number) => boolean = () => false,
  ): number {
    const F = this.net.flowers;
    const W = this.world;
    let best = -1;
    let bs = 1e9;
    for (const f of W.flowers) {
      const s = FLOWERS[f.sp]!;
      const B = F ? F[f.id]! : 255;
      const n = s.nectar ? B & 15 : 0;
      const p = s.pollen ? B >> 4 : 0;
      const v = want === 'nectar' ? n : want === 'pollen' ? p : Math.max(this.room.n ? n : 0, this.room.p ? p : 0);
      if (v < 5 || !W.open[f.sp] || f.y > 90 || skip(f.id, f.sp)) continue;
      const d =
        Math.hypot(f.x - b.x, f.y - b.y, f.z - b.z) *
        (want === 'any' ? 1 : 1.25 - 0.25 * Math.min(1.5, s[want])) *
        (f.id === this.flower ? 0.6 : 1);
      if (d < bs) {
        bs = d;
        best = f.id;
      }
    }
    return best;
  }
  /** En yakın uygun arı ya da başka varlık. */
  private near(b: Body, ok: (o: Remote, id: number, p: Remote['buf'][0]) => boolean): [number, V] | null {
    let bd = 1e9;
    let r: [number, V] | null = null;
    for (const [id, o] of this.net.remotes) {
      const p = o.buf[o.buf.length - 1];
      if (!p || p.mode === Mode.dead || !ok(o, id, p)) continue;
      const d = Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) * (id === this.step?.who ? 0.6 : 1);
      if (d < bd) {
        bd = d;
        r = [id, [p.x + p.nx * 0.6, p.y + p.ny * 0.6, p.z + p.nz * 0.6]];
      }
    }
    return r;
  }
  private nest(): V {
    return [NEST.x + NEST.ax * NEST.half, this.world.nestY + NEST.ay * NEST.half, NEST.z + NEST.az * NEST.half];
  }

  /** Görevin şu anki adımı. */
  private plan(b: Body, inside: boolean, s: Me): Step | null {
    const d = this.duty;
    if (!d) return null;
    const W = this.world;
    const k = d.k;
    const out: Step = { say: 'steps.leaveHive', p: W.gate(-8) as V, r: 0 };
    const home: Step = { say: s.kind === Kind.hornet ? 'steps.goToHive' : 'steps.goHome', p: W.gate(10) as V, r: 15 };
    if (s.mode === Mode.cell) return { say: 'steps.emerge', p: null, r: 0 };
    const cell = (say: MessageKey, i: number, type: number, lo = 0, hi = 15): Step => {
      const c = i < 0 ? null : W.cell(i);
      return { say, p: c && [c[0]! + c[3]! * 0.7, c[1]!, c[2]!], r: 0, want: [type, lo, hi, i], cell: i };
    };
    const flower = (w: 'nectar' | 'pollen' | 'any', skip?: (id: number, sp: number) => boolean): Step => {
      const f = W.flowers[(this.flower = this.bloom(b, w, skip))];
      return { say: 'steps.flower', p: f ? [f.x, f.y + f.r * 0.3 + 1.2, f.z] : null, r: f ? 20 : 0, flower: f?.id };
    };
    const store = (type: number): Step => {
      const i = this.cell(b, (v) => {
        const q = v & 15;
        const l = v >> 4;
        return q === type && l < 15
          ? 3
          : type === Cell.nectar && q === Cell.honey && l < 15
            ? 2.5
            : q === Cell.clean
              ? 1
              : 0;
      });
      const q = i < 0 ? type : this.net.comb[i]! & 15;
      return cell('steps.store', i, q, 0, q === Cell.clean ? 15 : 14);
    };
    const at = (say: MessageKey, tone = 0): Step => ({
      say,
      p: d.at ? [d.at[0], d.at[1], d.at[2]] : null,
      r: d.at?.[3] ?? 0,
      tone,
    });
    // arı sütü bitince önce polen yenir
    const jelly = (need: number): Step | null =>
      s.jelly >= need
        ? null
        : cell(
            'steps.needJelly',
            this.cell(b, (v) => ((v & 15) === Cell.pollen && v >> 4 > 0 ? 1 : 0)),
            Cell.pollen,
            1,
          );
    switch (k) {
      case 'clean':
        return inside
          ? cell(
              'steps.cell',
              this.cell(b, (v) => ((v & 15) === Cell.dirty ? 1 : 0)),
              Cell.dirty,
            )
          : home;
      case 'feed':
        return !inside
          ? home
          : (jelly(0.1) ??
              cell(
                'steps.larva',
                this.cell(b, (v) => ((v & 15) === Cell.larva && v >> 4 <= 11 ? 1 + (11 - (v >> 4)) * 0.4 : 0)),
                Cell.larva,
                0,
                11,
              ));
      case 'honey':
        return inside
          ? cell(
              'steps.cell',
              this.cell(b, (v) => ((v & 15) === Cell.nectar && v >> 4 >= 8 ? 1 : 0)),
              Cell.nectar,
              8,
            )
          : home;
      case 'build':
        return inside
          ? cell(
              'steps.build',
              this.cell(b, (v, i) => {
                if ((v & 15) !== Cell.none) return 0;
                for (const n of neighbors(i, this.nb))
                  if ((this.net.comb[n]! & 15) !== Cell.none) return 1 + (v >> 4) * 0.6;
                return 0;
              }),
              Cell.none,
              0,
              15,
            )
          : home;
      case 'queen': {
        if (!inside) return home;
        const j = jelly(0.05);
        if (j) return j;
        const q = this.near(b, (o) => o.net.kind === Kind.queen);
        return { say: 'steps.queen', p: q?.[1] ?? null, r: 0, who: q?.[0] };
      }
      case 'ask': {
        if (!inside) return home;
        const q = this.near(b, (o, _i, p) => o.net.kind === Kind.bee && !!(o.net.flags & 1) && p.mode === Mode.walk);
        return { say: 'steps.nurse', p: q?.[1] ?? null, r: 0, who: q?.[0] };
      }
      case 'groom':
      case 'give': {
        if (k === 'give' && s.nectar < 0.05) return inside ? out : flower('nectar');
        if (!inside) return home;
        const q = this.near(
          b,
          (o, id, p) =>
            o.net.kind === Kind.bee &&
            p.mode === Mode.walk &&
            p.z < HIVE.z + 34 &&
            !d.seen?.includes(id) &&
            (k === 'groom' || !!(o.net.flags & 1)),
        );
        return { say: k === 'groom' ? 'steps.groom' : 'steps.give', p: q?.[1] ?? null, r: 0, who: q?.[0] };
      }
      case 'exit':
        return s.kind === Kind.hornet ? { say: 'steps.leaveNest', p: this.nest(), r: 0 } : out;
      case 'orient':
      case 'patrol':
        return inside ? out : at('steps.ring');
      case 'visit':
        return inside
          ? s.kind === Kind.hornet
            ? { say: 'steps.leaveNest', p: this.nest(), r: 0 }
            : out
          : at('steps.visit');
      case 'sip':
        return inside ? out : flower('nectar');
      case 'nectar':
        if (s.nectar > (d.step < 99 ? 0.22 : 0.9) || (inside && s.nectar > 0.04))
          return inside ? store(Cell.nectar) : home;
        return inside ? out : flower('nectar');
      case 'pollen':
        if (s.pollen > 0.92 || (inside && s.pollen > 0.05)) return inside ? store(Cell.pollen) : home;
        return inside ? out : { ...flower('pollen'), say: 'steps.flowerPollen' };
      case 'flowers':
        return inside ? out : flower('any', (id) => this.been.includes(id));
      case 'taste':
        return inside ? out : { ...flower('any', (_i, sp) => !!d.seen?.includes(sp)), say: 'steps.tasteNew' };
      case 'water': {
        if (s.water > 0.9 || (inside && s.water > 0.08))
          return inside
            ? cell(
                'steps.spreadWater',
                this.cell(b, (v) => ((v & 15) === Cell.larva || (v & 15) === Cell.brood ? 1 : 0)),
                Cell.brood,
              )
            : home;
        if (inside) return out;
        const q = W.birdbath;
        const dp = Math.hypot(b.x - POND.x, b.z - POND.z) - POND.r;
        const dq = Math.hypot(b.x - q[0], b.z - q[2]);
        if (dq < dp) return { say: 'steps.water', p: [q[0], q[1] + 1, q[2]], r: q[3] + 5, tone: 2 };
        const a = Math.atan2(b.z - POND.z, b.x - POND.x);
        const e = POND.r * 0.92;
        return {
          say: 'steps.water',
          p: [POND.x + Math.cos(a) * e, POND.level + 1, POND.z + Math.sin(a) * e],
          r: 26,
          tone: 2,
        };
      }
      case 'resin': {
        if (s.resin > 0.9 || (inside && s.resin > 0.1))
          return inside ? out : { say: 'steps.seal', p: W.gate(6) as V, r: 13 };
        if (inside) return out;
        let bd = 1e9;
        let r: V | null = null;
        for (const q of W.resins) {
          const e = Math.hypot(q.x - b.x, q.y - b.y, q.z - b.z);
          if (e < bd) {
            bd = e;
            r = [q.x + q.nx * 1.5, q.y, q.z + q.nz * 1.5];
          }
        }
        return { say: 'steps.resin', p: r, r: 9 };
      }
      case 'guard':
        return inside && b.z < HIVE.z + 34 ? out : { say: 'steps.guard', p: W.gate(4) as V, r: 14 };
      case 'dance':
        if (!this.site) return inside ? out : { ...flower('nectar'), say: 'steps.findFlower' };
        return inside
          ? {
              say: 'steps.dance',
              p: Math.hypot(b.y - W.hiveY - 4, b.z - HIVE.z) > 9 ? [b.x, W.hiveY + 4, HIVE.z] : null,
              r: 0,
            }
          : home;
      case 'follow': {
        if (!inside) return home;
        const q = this.near(b, (o, _i, p) => o.net.kind === Kind.bee && p.mode === Mode.dance);
        return { say: q ? 'steps.followDance' : 'steps.waitDance', p: q?.[1] ?? null, r: 0, who: q?.[0] };
      }
      case 'prey':
      case 'bite': {
        const q = this.near(
          b,
          (o, _i, p) =>
            o.net.kind === Kind.bee &&
            p.mode !== Mode.cell &&
            p.mode !== Mode.held &&
            W.inHive(p.x, p.y, p.z) < 0.5 &&
            Math.hypot(p.x - b.x, p.z - b.z) < 170,
        );
        if (q) return { say: k === 'prey' ? 'steps.prey' : 'steps.bite', p: q[1], r: 0, who: q[0], tone: 1 };
        return inside ? { say: 'steps.leaveNest', p: this.nest(), r: 0 } : { ...home, p: W.gate(24) as V, r: 30 };
      }
      case 'nestfood':
        return { say: inside ? 'steps.feedNest' : 'steps.goToNest', p: this.nest(), r: inside ? 0 : 24 };
      case 'sap':
        return inside ? { say: 'steps.secretion', p: null, r: 0 } : { say: 'steps.goToNest', p: this.nest(), r: 24 };
      case 'trash':
        return s.cargo
          ? inside
            ? { ...out, say: 'steps.carryWaste' }
            : at('steps.dropWaste')
          : inside
            ? cell(
                'steps.takeWaste',
                this.cell(b, (v) => ((v & 15) === Cell.dirty ? 1 : 0)),
                Cell.dirty,
              )
            : home;
      case 'crab':
      case 'mantis':
      case 'lizard':
      case 'dragonfly':
      case 'ant':
      case 'moth':
      case 'grub':
      case 'dodge': {
        const nest = s.kind === Kind.hornet;
        const want = QUARRY[k]!;
        if (k === 'moth' ? !inside : inside)
          return k === 'moth' ? home : nest ? { say: 'steps.leaveNest', p: this.nest(), r: 0 } : out;
        const q = this.near(b, (o) => want.includes(KIND_OF[o.net.kind]!));
        const foe = (q && KIND_OF[this.net.remotes.get(q[0])!.net.kind]) || want[0]!;
        return q
          ? { say: k === 'dodge' ? 'steps.dodge' : 'steps.hunt', p: q[1], r: 0, who: q[0], tone: 1, foe }
          : { ...at('steps.seek', 1), foe };
      }
      case 'field':
        return inside
          ? out
          : W.zone(b.x, b.z) !== d.zone
            ? at('steps.visit')
            : flower('any', (id) => W.flowers[id]!.zone !== d.zone || this.been.includes(id));
      case 'trip':
        return d.n >= 2
          ? inside
            ? null
            : home
          : inside
            ? out
            : W.zone(b.x, b.z) !== d.zone || d.n < 1
              ? at('steps.visit')
              : flower('any', (id) => W.flowers[id]!.zone !== d.zone);
      case 'race':
        return inside ? out : at('steps.race');
      case 'dew':
        return inside ? out : at('steps.honeydew');
      case 'loot':
        return W.inHive(b.x, b.y, b.z) > 0.5
          ? cell(
              'steps.loot',
              this.cell(b, (v) => ((v & 15) === Cell.honey && v >> 4 >= 3 ? 1 : 0)),
              Cell.honey,
              3,
            )
          : inside
            ? { say: 'steps.leaveNest', p: this.nest(), r: 0 }
            : home;
      case 'warm':
        return !inside
          ? home
          : {
              say: 'steps.warm',
              p: Math.hypot(b.y - W.hiveY - 8, b.z - HIVE.z) > 7 ? [b.x, W.hiveY + 8, HIVE.z] : null,
              r: 0,
            };
      case 'rescue':
      case 'defend': {
        const o = d.who === undefined ? undefined : this.net.remotes.get(d.who);
        const p = o?.buf[o.buf.length - 1];
        const say: MessageKey = k === 'rescue' ? 'steps.rescue' : 'steps.defend';
        if (p) return { say, p: [p.x, p.y + 0.6, p.z], r: k === 'rescue' ? 9 : 0, who: d.who, tone: 1 };
        return at(say, 1);
      }
    }
    return null;
  }
  /** Sıradaki halkalar: [x, y, z, yarıçap, yön]. İlki şimdi geçilecek olan. */
  rings(): number[][] {
    const d = this.duty;
    const W = this.world;
    const o: number[][] = [];
    const N = d ? RINGS[d.k] : 0;
    if (!d?.at || !N) return o;
    const g = W.gate(6);
    const now = Math.floor(d.n + 1e-6);
    for (let i = now; i < N && o.length < 3; i++) {
      const p = i === now ? d.at : ringAt(W, d.k, i);
      const q = i > 0 ? ringAt(W, d.k, i - 1) : g;
      const x = p[0] - q[0];
      const y = (p[1] - q[1]) * 0.4;
      const z = p[2] - q[2];
      const l = Math.hypot(x, y, z) || 1;
      o.push([p[0], p[1], p[2], p[3], x / l, y / l, z / l]);
    }
    return o;
  }
  /** Enerji azalınca en yakın besin: kovanda ballı göz, dışarıda çiçek; eşek arısına özsu ya da yuvadaki salgı. */
  private food(b: Body, inside: boolean, hornet: boolean): V | null {
    const W = this.world;
    if (inside) {
      if (hornet) return null;
      const i = this.cell(b, (v) => ((v & 15) === Cell.honey || (v & 15) === Cell.nectar ? 1 : 0));
      const c = i < 0 ? null : W.cell(i);
      return c && [c[0]! + c[3]! * 0.7, c[1]!, c[2]!];
    }
    let r: V | null = null;
    let bd = 1e9;
    const put = (x: number, y: number, z: number, k = 1) => {
      const d = Math.hypot(x - b.x, y - b.y, z - b.z) * k;
      if (d < bd) {
        bd = d;
        r = [x, y, z];
      }
    };
    const f = W.flowers[this.bloom(b, 'nectar')];
    if (f) put(f.x, f.y + f.r * 0.3 + 1.5, f.z);
    if (hornet) {
      for (const s of W.resins) put(s.x + s.nx * 1.5, s.y, s.z + s.nz * 1.5);
      put(...this.nest(), 0.8);
    } else if (!f) put(...(W.gate(10) as V));
    return r;
  }
  update(dt: number, b: Body, inside: boolean, self: Me) {
    this.time += dt;
    this.room.n = self.nectar + self.water < 0.97;
    this.room.p = self.pollen < 0.97 && self.resin <= 0;
    if (self.mode !== Mode.dead) this.idle += dt;
    const M = this.marks;
    const set = (key: string, kind: MarkKind, p: V | null, label: string, world = true) => {
      if (!p) {
        M.delete(key);
        return;
      }
      const o = M.get(key);
      if (o) {
        o.x = p[0];
        o.y = p[1];
        o.z = p[2];
        o.label = label;
        o.world = world;
      } else M.set(key, { key, kind, x: p[0], y: p[1], z: p[2], label, until: 1e12, world });
    };
    for (const [k, m] of M) {
      if (m.until < this.time) {
        M.delete(k);
        continue;
      }
      if (m.id !== undefined) {
        const o = this.net.remotes.get(m.id);
        const p = o?.buf[o.buf.length - 1];
        if (p) {
          m.x = p.x;
          m.y = p.y + 1.6;
          m.z = p.z;
          if (m.kind === 'sos' && p.mode !== Mode.down && p.mode !== Mode.held) M.delete(k);
        } else if (m.kind === 'friend') m.y = -9999;
      }
      if (m.kind === 'dance' && Math.hypot(m.x - b.x, m.z - b.z) < 70) M.delete(k);
    }
    if (
      b.mode === Mode.walk &&
      b.tag === Surf.flower &&
      b.ref >= 0 &&
      !this.been.includes(b.ref) &&
      (self.pollen > 0.02 || self.nectar > 0.02)
    ) {
      this.been.push(b.ref);
      if (this.been.length > 24) this.been.shift();
    }
    // hareketli hedef her karede izlenir
    const S = this.step;
    const who = S?.who === undefined ? undefined : this.net.remotes.get(S.who)?.buf;
    if (S && who?.length) {
      const p = who[who.length - 1]!;
      S.p = [p.x + p.nx * 0.6, p.y + p.ny * 0.6, p.z + p.nz * 0.6];
      const g = M.get('goal');
      if (g) {
        g.x = S.p[0];
        g.y = S.p[1];
        g.z = S.p[2];
      }
    }
    this.far = S?.p ? Math.hypot(S.p[0] - b.x, S.p[1] - b.y, S.p[2] - b.z) : 0;
    if ((this.at -= dt) > 0) return;
    this.at = 0.3;
    const hornet = self.kind === Kind.hornet;
    const g = this.world.gate(10);
    const dh = Math.hypot(b.x - g[0], b.z - g[2]);
    if (hornet) {
      set('nest', 'nest', inside ? null : this.nest(), t('status.nest'), dh > 0);
      set('hive', 'hive', inside && dh > 200 ? null : (g as V), t('status.hive'), dh > 60);
    } else {
      set('hive', 'hive', inside ? null : (g as V), t('status.hive'), dh > 45);
      set(
        'site',
        'site',
        this.site && !inside && Math.hypot(this.site.x - b.x, this.site.z - b.z) > 160
          ? [this.site.x, this.world.height(this.site.x, this.site.z) + 30, this.site.z]
          : null,
        t('markers.yourPatch'),
      );
    }
    this.step = this.plan(b, inside, self);
    if (this.step && !self.canFly && b.mode !== Mode.fly && !inside && self.energy < 12 && self.mode === Mode.walk)
      this.step = { say: 'steps.rest', p: null, r: 0 };
    set('goal', 'goal', this.step?.p ?? null, t('markers.task')); /* hedefle aynı yeri gösteren işaret kalkar */
    const G = M.get('goal');
    const join = (key: string, d: number) => {
      const o = M.get(key);
      if (G && o && Math.hypot(G.x - o.x, G.y - o.y, G.z - o.z) < d) M.delete(key);
    };
    join('hive', 24);
    join('nest', 6);
    if (this.step?.who !== undefined) M.delete(`sos${this.step.who}`);
    this.hungry = self.energy < (this.hungry ? 45 : 30);
    set('food', 'food', this.hungry ? this.food(b, inside, hornet) : null, t('markers.food'));
    join('food', 6);
    if (inside && !hornet && !M.has('goal') && b.mode === Mode.fly)
      set('exit', 'exit', [...this.world.gate(-8)] as V, t('status.exit'));
    else M.delete('exit');
  }
}
