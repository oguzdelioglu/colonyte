// Tehlike sezgisi: çevredeki düşmanları ve avları bulur, hangisinin oyuncunun peşinde olduğunu ve ne zaman vuracağını izler.
// Göstergeler, kaçınma uyarısı ve saldırı yardımı buradan beslenir.

import { Mode } from '../../../shared/actions.ts';
import { Kind } from '../../../shared/constants.ts';
import { EntFlag } from '../../../shared/protocol.ts';
import { WILD, type WildKey } from '../../../shared/wild.ts';
import type { GameClient } from './game.ts';

export type ThreatKind = 'hornet' | 'spider' | 'frog' | 'bird' | 'web' | 'bee' | 'queen' | WildKey;
export interface Threat {
  id: number;
  kind: ThreatKind;
  x: number;
  y: number;
  z: number /** uzaklık */;
  d: number /** oyuncunun peşinde */;
  hot: boolean /** can 0..1, bilinmiyorsa -1 */;
  hp: number;
  name: string;
  bot: boolean /** yakalanabilir av ya da sokulabilir düşman */;
  prey: boolean /** zararsız av */;
  meek: boolean;
}
/** Vuruş uyarısı: süre dolunca saldırı iner. */
export interface Aim {
  id: number;
  kind: ThreatKind;
  t: number;
  s: number;
}
/** Gösterilecek en büyük uzaklık. Gizlenenler (yengeç örümceği, tırtıl, karınca) ancak yakından seçilir. */
const SEE: Record<ThreatKind, number> = {
  hornet: 420,
  spider: 60,
  frog: 150,
  bird: 430,
  web: 75,
  bee: 130,
  queen: 0,
  crab: 26,
  mantis: 120,
  lizard: 130,
  dragonfly: 260,
  ant: 40,
  moth: 60,
  grub: 45,
};
export const KIND_OF: Record<number, ThreatKind> = {
  [Kind.hornet]: 'hornet',
  [Kind.spider]: 'spider',
  [Kind.frog]: 'frog',
  [Kind.bird]: 'bird',
  [Kind.crab]: 'crab',
  [Kind.mantis]: 'mantis',
  [Kind.dragonfly]: 'dragonfly',
  [Kind.lizard]: 'lizard',
  [Kind.moth]: 'moth',
  [Kind.ant]: 'ant',
  [Kind.grub]: 'grub',
};
const MEEK = new Set<ThreatKind>(['moth', 'grub']);
/** Görevin aradığı türler. */
export const QUARRY: Record<string, ThreatKind[]> = {
  crab: ['crab'],
  mantis: ['mantis'],
  lizard: ['lizard'],
  dragonfly: ['dragonfly'],
  ant: ['ant'],
  moth: ['moth'],
  grub: ['grub'],
  dodge: ['mantis', 'lizard', 'dragonfly'],
  defend: ['hornet'],
};
export class Threats {
  list: Threat[] = []; /** en yakın ve en tehlikeli; ekran kenarındaki ışık buna bakar */
  worst: Threat | null = null; /** şu an oyuncuya nişan alan saldırı */
  aim: Aim | null = null;
  private hot = new Map<number, number>();
  private g: GameClient;
  private time = 0;
  constructor(g: GameClient) {
    this.g = g;
    const N = g.net;
    const on = (k: string, sec: number) =>
      N.listen(k, (m) => {
        if (m.id) this.hot.set(m.id, this.time + sec);
      });
    on('hunt', 6);
    on('chase', 2.6);
    on('frog', 4);
    on('bird', 5);
    on('hurt', 4);
    on('stalk', 5);
    on('aim', 3.5);
    N.listen('aim', (m) => {
      this.aim = {
        id: m.id,
        kind: KIND_OF[m.k] ?? 'hornet',
        t: 0,
        s: Math.max(0.2, m.s - Math.min(0.12, N.rtt / 2000)),
      };
    });
    const end = (m: { id?: number }) => {
      if (!m.id || m.id === this.aim?.id) this.aim = null;
    };
    N.listen('unaim', end);
    N.listen('dodge', end);
    N.listen('hurt', end);
    N.listen('welcome', () => {
      this.hot.clear();
      this.list = [];
      this.worst = this.aim = null;
    });
  }
  update(dt: number) {
    this.time += dt;
    if (this.aim && (this.aim.t += dt) > this.aim.s + 0.25) this.aim = null;
    const { g } = this;
    const s = g.self;
    const L: Threat[] = (this.list = []);
    this.worst = null;
    if (!s || s.mode === Mode.dead) {
      this.aim = null;
      return;
    }
    const v = g.pred.view;
    const bee = s.kind !== Kind.hornet;
    const inside = g.world.inHive(v.x, v.y, v.z) > 0.5;
    const want = QUARRY[g.guide.duty?.k ?? ''] ?? [];
    const keen = g.vision > 0.5 || g.has('scout');
    for (const [id, o] of g.net.remotes) {
      const k = o.net.kind;
      const kind: ThreatKind | null =
        k === Kind.hornet ? (bee ? 'hornet' : null) : k === Kind.bee ? (bee ? null : 'bee') : (KIND_OF[k] ?? null);
      if (!kind) continue;
      if (kind === 'grub' && bee && !want.includes('grub')) continue;
      const p = g.seen(id);
      if (!p || p.mode === Mode.dead || p.mode === Mode.cell || (k === Kind.hornet && p.mode === Mode.down)) continue;
      const up = WILD[k]?.head ?? 0;
      const x = p.x + p.nx * up;
      const y = p.y + p.ny * up;
      const z = p.z + p.nz * up;
      const d = Math.hypot(x - v.x, y - v.y, z - v.z);
      const hot = (this.hot.get(id) ?? 0) > this.time;
      const see = want.includes(kind)
        ? Math.max(170, SEE[kind])
        : keen && k >= Kind.crab
          ? Math.max(90, SEE[kind] * 1.4)
          : SEE[kind];
      if (d > see && !hot) continue;
      if (
        kind === 'bee' &&
        (o.net.flags & EntFlag.friend || p.mode === Mode.held || g.world.inHive(p.x, p.y, p.z) > 0.5)
      )
        continue;
      if (inside && kind !== 'hornet' && kind !== 'bee' && kind !== 'moth' && kind !== 'ant') continue;
      if (!inside && kind === 'moth') continue;
      L.push({
        id,
        kind,
        x,
        y,
        z,
        d,
        hot,
        hp: k <= Kind.hornet || k === Kind.spider || k >= Kind.crab ? o.net.hp / 250 : -1,
        name: o.net.name,
        bot: !!(o.net.flags & EntFlag.bot),
        prey: k !== Kind.frog && k !== Kind.bird,
        meek: MEEK.has(kind),
      });
    }
    if (!inside && bee)
      g.world.webs.forEach((w, i) => {
        if (!g.scene.critters.webOn[i]) return;
        const d = Math.hypot(w.x - v.x, w.y - v.y, w.z - v.z);
        if (d < SEE.web && !L.some((q) => q.kind === 'spider' && Math.hypot(q.x - w.x, q.z - w.z) < w.r + 3))
          L.push({
            id: -1 - i,
            kind: 'web',
            x: w.x,
            y: w.y,
            z: w.z,
            d,
            hot: false,
            hp: -1,
            name: '',
            bot: true,
            prey: false,
            meek: false,
          });
      });
    L.sort((a, b) => a.d - b.d);
    if (!bee) for (let i = L.length - 1; i > 4; i--) if (L[i]!.kind === 'bee') L.splice(i, 1);
    let bs = 0;
    for (const q of L) {
      if (q.kind === 'bee' || q.kind === 'web' || q.meek) continue;
      const near =
        1 - q.d / (q.hot ? 420 : q.kind === 'hornet' ? 130 : q.kind === 'ant' || q.kind === 'crab' ? 24 : 80);
      const k = Math.max(0, near) * (q.hot ? 1 : 0.55);
      if (k > bs) {
        bs = k;
        this.worst = q;
      }
    }
  }
  /** Peşindeki en yakın düşman. */
  get hunter() {
    return this.list.find((q) => q.hot && q.kind !== 'web' && !q.meek) ?? null;
  }
}
