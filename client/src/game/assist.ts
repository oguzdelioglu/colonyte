// Kolaylaştırılmış konma, saldırı ve iş yapma. Yalnız oyuncunun istek yönünü düzeltir; sunucu için sıradan girdidir.
//  • E basılıyken uçan arı, baktığı yerdeki en uygun çiçeğe ya da yüzeye yavaşlayarak kendisi konar.
//  • Saldırı tuşu basılıyken en yakın düşmana yönelir, yetişir ve menzilde kalır; bakış yumuşakça hedefe döner.
//  • Yürürken saldırı tuşu basılıysa aynı yüzeydeki düşmanın üstüne yürür.
//  • Petekte E basılıyken görevin yanıp sönen gözüne kendisi yürür.
//  • Çiçek boşalınca E basılı kalırsa sıradaki hedef çiçeğe kendisi geçer.
import { Btn, Kind, MOVE } from '../../../shared/constants.ts';
import { Hint, Mode } from '../../../shared/actions.ts';
import { FLOWERS, Hit, Surf } from '../../../shared/world.ts';
import { Flag } from '../../../shared/protocol.ts';
import type { Body } from '../../../shared/move.ts';
import { clamp, damp, wrapPi } from '../engine/math.ts';
import type { GameClient } from './game.ts';
import { QUARRY, type Threat } from './threat.ts';
import { settings } from '../ui/store.ts';

export interface Spot { x: number; y: number; z: number; nx: number; ny: number; nz: number; /** çiçek sırası, yoksa -1 */ id: number; d: number; r: number }
/** Saldırı yardımının ulaştığı uzaklık. */
export const LOCK = 32;
const hit = new Hit(), h2 = new Hit();
export class Assist {
  /** Konulabilecek yer ve kilitlenilebilecek düşman; göstergeler bunları çizer. */ spot: Spot | null = null; foe: Threat | null = null; /** şu an yönlendiriyor mu */ busy: '' | 'land' | 'foe' | 'walk' = ''; private g: GameClient; private at = 0; private was = 0; private free = 0; /** boş çiçekte bekleme süresi */ private dry = 0; /** geçilen çiçek ve kalan süre */ private hop = -1; private hopT = 0;
  constructor(g: GameClient) { this.g = g; }
  private look() { const i = this.g.input, c = Math.cos(i.pitch); return [-Math.sin(i.yaw) * c, Math.sin(i.pitch), -Math.cos(i.yaw) * c] as const; }
  private spotOf(id: number, b: Body): Spot { const f = this.g.world.flowers[id]!; return { x: f.x, y: f.y, z: f.z, nx: f.nx, ny: f.ny, nz: f.nz, id, d: Math.hypot(f.x - b.x, f.y - b.y, f.z - b.z), r: Math.max(1, Math.min(3.2, f.r)) }; }
  /** Bakılan yöndeki en uygun konma yeri. */
  private find(b: Body): Spot | null {
    const { world: W, net, guide } = this.g, [fx, fy, fz] = this.look(), inside = W.inHive(b.x, b.y, b.z) > 0.5 || W.inNest(b.x, b.y, b.z) > 0.5, S = MOVE[b.kind]!; let best: Spot | null = null, bs = 1e9;
    if (!inside) { const F = net.flowers, goal = guide.step?.flower ?? -1, list: [number, Spot][] = []; for (const f of W.flowers) { if (!W.open[f.sp]) continue; const x = f.x - b.x, y = f.y - b.y, z = f.z - b.z; if (Math.abs(x) > 52 || Math.abs(z) > 52 || Math.abs(y) > 40) continue; const d = Math.hypot(x, y, z); if (d > 50) continue; const c = (x * fx + y * fy + z * fz) / (d || 1); if (c < 0.35 && d > 11) continue; const q = F ? F[f.id]! : 255, full = Math.max(FLOWERS[f.sp]!.nectar ? q & 15 : 0, FLOWERS[f.sp]!.pollen ? q >> 4 : 0) > 2; const s = (d + 5) * (1 + 2.4 * (1 - c)) * (f.id === goal ? 0.4 : 1) * (full ? 1 : 1.7); list.push([s, { x: f.x, y: f.y, z: f.z, nx: f.nx, ny: f.ny, nz: f.nz, id: f.id, d, r: Math.max(1, Math.min(3.2, f.r)) }]); }
      list.sort((p, q) => p[0] - q[0]); for (const [s, q] of list.slice(0, 4)) { const L = q.d - 2; if (L > 3 && W.march(b.x, b.y, b.z, (q.x - b.x) / q.d, (q.y - b.y) / q.d, (q.z - b.z) / q.d, L, 0.3, undefined, Surf.flower) < L - 1.5) continue; best = q; bs = s; break; } }
    // bakışın değdiği yüzey, yoksa en yakın yüzey
    const t = W.march(b.x, b.y, b.z, fx, fy, fz, 26, 0.2, h2); if (t < 25 && !(h2.tag === Surf.flower)) { const x = b.x + fx * t, y = b.y + fy * t, z = b.z + fz * t; W.nearest(x, y, z, hit); if (hit.tag !== Surf.flower && y > W.water(x, z) + 0.2) { const s = (t + 5) * (inside ? 1 : 1.5); if (s < bs) { bs = s; best = { x: x - hit.nx * hit.d, y: y - hit.ny * hit.d, z: z - hit.nz * hit.d, nx: hit.nx, ny: hit.ny, nz: hit.nz, id: -1, d: t, r: 1.1 }; } } }
    if (!best || best.d > 13) { W.nearest(b.x, b.y, b.z, hit); if (hit.d < 10 && (!best || hit.d < best.d * 0.45) && b.y > W.water(b.x, b.z) + 0.2) { const f = hit.tag === Surf.flower ? W.flowers[hit.ref] : null; best = f ? { x: f.x, y: f.y, z: f.z, nx: f.nx, ny: f.ny, nz: f.nz, id: f.id, d: hit.d, r: Math.max(1, Math.min(3.2, f.r)) } : { x: b.x - hit.nx * hit.d, y: b.y - hit.ny * hit.d, z: b.z - hit.nz * hit.d, nx: hit.nx, ny: hit.ny, nz: hit.nz, id: -1, d: hit.d, r: 1.1 }; } } void S; return best;
  }
  private target(b: Body, s: { kind: number }): Threat | null {
    const [fx, fy, fz] = this.look(), want = QUARRY[this.g.guide.duty?.k ?? ''] ?? []; let best: Threat | null = null, bs = 1e9; for (const q of this.g.threats.list) { if (!q.prey || q.d > LOCK) continue; const c = ((q.x - b.x) * fx + (q.y - b.y) * fy + (q.z - b.z) * fz) / (q.d || 1); if (c < 0 && q.d > 9) continue; const v = (q.d + 4) * (1 + 1.2 * (1 - c)) * (q.id === this.foe?.id ? 0.55 : 1) * (q.id === this.g.guide.step?.who ? 0.6 : 1) * (q.hot ? 0.7 : 1) * (want.includes(q.kind) ? 0.6 : 1) * (q.meek && !want.includes(q.kind) ? 1.8 : 1); if (v < bs) { bs = v; best = q; } } void s; return best;
  }
  update(dt: number, b: Body) {
    const s = this.g.self; this.free = Math.max(0, this.free - dt); if (!s || s.hp <= 0) { this.spot = this.foe = null; this.busy = ''; return; } const use = !!(this.g.input.btn & Btn.use), fly = b.mode === Mode.fly; this.foe = b.mode === Mode.held || b.mode === Mode.cell ? null : this.target(b, s); if (!fly) { this.spot = null; return; }
    // tuş basılıyken seçilen yer değişmez
    if (this.busy === 'land' && use && this.spot) { const q = this.spot; q.d = Math.hypot(q.x - b.x, q.y - b.y, q.z - b.z); if (q.d < 70) return; } if (use && this.hopT > 0) { this.hopT -= dt; this.spot = this.spotOf(this.hop, b); return; } this.hopT = 0; if ((this.at -= dt) > 0) return; this.at = 0.09; this.spot = this.find(b);
  }
  /** Girdiyi düzeltir: w istek yönüdür, düğmeler geri döner. */
  steer(w: number[], btn: number, b: Body, dt: number): number {
    const s = this.g.self, G = this.g; this.busy = ''; if (!s || s.hp <= 0) return btn; const S = MOVE[b.kind]!, W = G.world, wl = Math.hypot(w[0]!, w[1]!, w[2]!), fresh = btn & ~this.was; this.was = btn; const hornet = s.kind === Kind.hornet, q = this.foe;
    // ---- saldırı ----
    const strike = btn & Btn.attack || (btn & Btn.guard && (hornet ? !(s.flags & (Flag.holding | Flag.prey)) : q?.kind === 'hornet' && q.d < 18)); if (strike && q && settings.aidFoe && b.mode === Mode.walk && q.d < 15 && wl < 0.35) { // aynı yüzeyde yürüyerek yetişir
      const x = q.x - b.x, y = q.y - b.y, z = q.z - b.z, n = x * b.nx + y * b.ny + z * b.nz, X = x - b.nx * n, Y = y - b.ny * n, Z = z - b.nz * n, l = Math.hypot(X, Y, Z) || 1; if (Math.abs(n) < 4.5) { this.busy = 'foe'; const m = l > 0.9 ? 1 : 0; w[0] = (X / l) * m; w[1] = (Y / l) * m; w[2] = (Z / l) * m; return l > 2 ? btn | Btn.sprint : btn; }
    }
    if (strike && q && settings.aidFoe && b.mode === Mode.fly) {
      const o = G.seen(q.id), vx = o?.vx ?? 0, vy = o?.vy ?? 0, vz = o?.vz ?? 0, x = q.x + vx * 0.16 - b.x, y = q.y + vy * 0.16 - b.y, z = q.z + vz * 0.16 - b.z, d = Math.hypot(x, y, z) || 1, keep = hornet ? 1.5 : q.kind === 'mantis' || q.kind === 'lizard' ? 1.7 : 1.25, away = w[0]! * x + w[1]! * y + w[2]! * z < -0.45 * d * Math.max(wl, 0.01) && wl > 0.5; if (!away) {
        this.busy = 'foe'; const v = clamp((d - keep) * 5, -10, 95), fast = v > S.cruise * 0.9 && s.energy > 12, top = fast ? S.sprint : S.cruise; w[0] = clamp((x / d) * v + vx, -99, 99) / top; w[1] = clamp((y / d) * v + vy, -99, 99) / (top * 0.8); w[2] = clamp((z / d) * v + vz, -99, 99) / top; const l = Math.hypot(w[0], w[1], w[2]); if (l > 1) { w[0] /= l; w[1] /= l; w[2] /= l; } btn = fast ? btn | Btn.sprint : btn & ~Btn.sprint;
        const yaw = Math.atan2(-x, -z), pit = clamp(Math.asin(clamp(y / d, -1, 1)), -1.1, 1.1), k = damp(d < 2 ? 2 : 5.5, dt), i = G.input; i.yaw = wrapPi(i.yaw + wrapPi(yaw - i.yaw) * k); i.pitch += (pit - i.pitch) * k * 0.7; return btn; }
    }
    if (!(btn & Btn.use)) { this.dry = 0; this.hopT = 0; return btn; }
    // ---- konma ----
    const p = this.spot; if (settings.aidLand && b.mode === Mode.fly && p && this.free <= 0) {
      let tx = p.x + p.nx * S.stand - b.x, ty = p.y + p.ny * S.stand - b.y, tz = p.z + p.nz * S.stand - b.z; const flat = Math.hypot(tx - p.nx * (tx * p.nx + ty * p.ny + tz * p.nz), ty - p.ny * (tx * p.nx + ty * p.ny + tz * p.nz), tz - p.nz * (tx * p.nx + ty * p.ny + tz * p.nz)), over = p.id >= 0 ? clamp(flat * 0.5, 0, 5) : clamp(flat * 0.12, 0, 1.5); /* çiçeğe üstten yaklaşır */ tx += p.nx * over; ty += p.ny * over; tz += p.nz * over; const d = Math.hypot(tx, ty, tz) || 1;
      if (wl > 0.6 && (w[0]! * tx + w[1]! * ty + w[2]! * tz) / (wl * d) < -0.35) { this.free = 0.8; return btn; } /* oyuncu ters yöne itiyorsa bırakır */
      this.busy = 'land'; const v = clamp(d * 2.6 + 3, 6, S.cruise * 0.95); w[0] = (tx / d) * v / S.cruise; w[1] = (ty / d) * v / (S.cruise * 0.8); w[2] = (tz / d) * v / S.cruise; btn &= ~(Btn.sprint | Btn.up | Btn.down); W.nearest(b.x, b.y, b.z, hit); /* son metrede ortak hareket kodu indirir; başka bir yüzey daha yakınsa ona çekilmemeli */ const mine = p.id >= 0 ? hit.tag === Surf.flower && hit.ref === p.id : p.d < 9; if (!mine || hit.d > 9) btn &= ~Btn.use; return btn;
    }
    // ---- boşalan çiçekten sıradakine ----
    const st = G.guide.step; if (settings.aidLand && b.mode === Mode.walk && st?.flower !== undefined && st.flower !== b.ref && b.tag !== Surf.comb && wl < 0.15 && s.hint === Hint.none && G.guide.far < 60 && s.energy > 10) {
      if ((this.dry += dt) > 0.55) { if (this.hop !== st.flower || this.hopT <= 0) { this.hop = st.flower; this.hopT = 4; } const f = W.flowers[st.flower]!, i = G.input; i.yaw = wrapPi(i.yaw + wrapPi(Math.atan2(b.x - f.x, b.z - f.z) - i.yaw) * damp(5, dt)); this.busy = 'walk'; return (btn & ~(Btn.use | Btn.sprint)) | Btn.up; }
    } else this.dry = Math.max(0, this.dry - dt);
    // ---- petekte göreve yürüme ----
    if (b.mode === Mode.walk && st?.p && wl < 0.15 && G.guide.far < 26 && G.guide.far > 0.5 && (st.cell !== undefined || st.who !== undefined) && (s.hint === Hint.none || s.hint === Hint.eat || s.hint === Hint.eatPollen || s.hint === Hint.ripen || s.hint === Hint.rest || (s.hint === Hint.clean && G.guide.duty?.k === 'trash')) && !(fresh & Btn.use) && s.energy > 6) {
      const x = st.p[0] - b.x, y = st.p[1] - b.y, z = st.p[2] - b.z, n = x * b.nx + y * b.ny + z * b.nz; if (Math.abs(n) < 2.4) { const X = x - b.nx * n, Y = y - b.ny * n, Z = z - b.nz * n, l = Math.hypot(X, Y, Z) || 1, near = st.who !== undefined ? 1.15 : 0.25; if (l > near) { this.busy = 'walk'; const m = clamp(l * 1.2, 0.25, 1); w[0] = (X / l) * m; w[1] = (Y / l) * m; w[2] = (Z / l) * m; btn &= ~Btn.use; if (l > 5) btn |= Btn.sprint; } }
    }
    return btn;
  }
}
