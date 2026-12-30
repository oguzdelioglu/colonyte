// Tehlike sezgisi: çevredeki düşmanları bulur, hangisinin oyuncunun peşinde olduğunu izler. Göstergeler ve saldırı yardımı buradan beslenir.
import { Kind } from '../../../shared/constants.ts';
import { Mode } from '../../../shared/actions.ts';
import { EntFlag } from '../../../shared/protocol.ts';
import type { GameClient } from './game.ts';

export type ThreatKind = 'hornet' | 'spider' | 'frog' | 'bird' | 'web' | 'bee' | 'queen';
export interface Threat { id: number; kind: ThreatKind; x: number; y: number; z: number; /** uzaklık */ d: number; /** oyuncunun peşinde */ hot: boolean; /** can 0..1, bilinmiyorsa -1 */ hp: number; name: string; bot: boolean; /** yakalanabilir av ya da sokulabilir düşman */ prey: boolean }
/** Gösterilecek en büyük uzaklık. */
const SEE: Record<ThreatKind, number> = { hornet: 420, spider: 60, frog: 150, bird: 430, web: 75, bee: 130, queen: 0 };
export class Threats {
  list: Threat[] = []; /** en yakın ve en tehlikeli; ekran kenarındaki ışık buna bakar */ worst: Threat | null = null; private hot = new Map<number, number>(); private g: GameClient; private time = 0;
  constructor(g: GameClient) { this.g = g; const N = g.net, on = (k: string, sec: number) => N.listen(k, (m) => { if (m.id) this.hot.set(m.id, this.time + sec); }); on('hunt', 6); on('chase', 2.6); on('frog', 4); on('bird', 5); on('hurt', 4); N.listen('welcome', () => { this.hot.clear(); this.list = []; this.worst = null; }); }
  update(dt: number) {
    this.time += dt; const { g } = this, s = g.self, L: Threat[] = (this.list = []); this.worst = null; if (!s || s.mode === Mode.dead) return; const v = g.pred.view, bee = s.kind !== Kind.hornet, inside = g.world.inHive(v.x, v.y, v.z) > 0.5;
    for (const [id, o] of g.net.remotes) {
      const k = o.net.kind, kind: ThreatKind | null = k === Kind.hornet ? (bee ? 'hornet' : null) : k === Kind.spider ? 'spider' : k === Kind.frog ? 'frog' : k === Kind.bird ? 'bird' : k === Kind.bee && !bee ? 'bee' : null; if (!kind) continue; const p = g.seen(id); if (!p || p.mode === Mode.dead || p.mode === Mode.cell || (k === Kind.hornet && p.mode === Mode.down)) continue; const d = Math.hypot(p.x - v.x, p.y - v.y, p.z - v.z); if (d > SEE[kind]) continue; if (kind === 'bee' && (o.net.flags & EntFlag.friend || p.mode === Mode.held || g.world.inHive(p.x, p.y, p.z) > 0.5)) continue; if (inside && kind !== 'hornet' && kind !== 'bee') continue;
      L.push({ id, kind, x: p.x, y: p.y, z: p.z, d, hot: (this.hot.get(id) ?? 0) > this.time, hp: k <= Kind.hornet || k === Kind.spider ? o.net.hp / 250 : -1, name: o.net.name, bot: !!(o.net.flags & EntFlag.bot), prey: k === Kind.hornet || k === Kind.spider || k === Kind.bee });
    }
    if (!inside && bee) g.world.webs.forEach((w, i) => { if (!g.scene.critters.webOn[i]) return; const d = Math.hypot(w.x - v.x, w.y - v.y, w.z - v.z); if (d < SEE.web && !L.some((q) => q.kind === 'spider' && Math.hypot(q.x - w.x, q.z - w.z) < w.r + 3)) L.push({ id: -1 - i, kind: 'web', x: w.x, y: w.y, z: w.z, d, hot: false, hp: -1, name: '', bot: true, prey: false }); });
    L.sort((a, b) => a.d - b.d); if (!bee) { let n = 0; for (let i = L.length - 1; i >= 0; i--) if (L[i]!.kind === 'bee' && i > 4) L.splice(i, 1); for (const q of L) if (q.kind === 'bee') n++; void n; }
    let bs = 0; for (const q of L) { if (q.kind === 'bee' || q.kind === 'web') continue; const near = 1 - q.d / (q.hot ? 420 : q.kind === 'hornet' ? 130 : 80), k = Math.max(0, near) * (q.hot ? 1 : 0.55); if (k > bs) { bs = k; this.worst = q; } }
  }
  /** Peşindeki en yakın düşman. */
  get hunter() { return this.list.find((q) => q.hot && q.kind !== 'web') ?? null; }
}
