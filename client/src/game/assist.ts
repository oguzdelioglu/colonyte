// Kolaylaştırılmış konma, saldırı ve iş yapma. Yalnız oyuncunun istek yönünü düzeltir; sunucu için sıradan girdidir.
//  • E basılıyken uçan arı, baktığı yerdeki en uygun çiçeğe ya da yüzeye yavaşlayarak kendisi konar.
//  • Saldırı tuşu basılıyken en yakın düşmana yönelir, yetişir ve menzilde kalır; bakış yumuşakça hedefe döner.
//  • Yürürken saldırı tuşu basılıysa aynı yüzeydeki düşmanın üstüne yürür.
//  • The last few steps to the blinking cell or bee are walked for you. Getting near it is up to the player.
//  A press that has done its work neither walks nor lands again: the key must be released first.

import { Hint, Mode } from '../../../shared/actions.ts';
import { Btn, Kind, MOVE } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import { Flag } from '../../../shared/protocol.ts';
import { FLOWERS, Hit, Surf } from '../../../shared/world.ts';
import { clamp, damp, wrapPi } from '../engine/math.ts';
import { settings } from '../ui/store.ts';
import type { GameClient } from './game.ts';
import { QUARRY, type Threat } from './threat.ts';

export interface Spot {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number /** çiçek sırası, yoksa -1 */;
  id: number;
  d: number;
  r: number;
}
/** Saldırı yardımının ulaştığı uzaklık. */
export const LOCK = 32;
/** Reach of the landing aid, and of the last steps toward a cell or a moving bee. */
export const LAND = 22;
const STEP = { cell: 3.2, who: 7 } as const;
const hit = new Hit();
const h2 = new Hit();
export class Assist {
  /** Konulabilecek yer ve kilitlenilebilecek düşman; göstergeler bunları çizer. */ spot: Spot | null = null;
  foe: Threat | null = null; /** şu an yönlendiriyor mu */
  busy: '' | 'land' | 'foe' | 'walk' = '';
  private g: GameClient;
  private at = 0;
  private was = 0;
  private free = 0; /** this press was already used on a surface */
  private used = false;
  constructor(g: GameClient) {
    this.g = g;
  }
  private look() {
    const i = this.g.input;
    const c = Math.cos(i.pitch);
    return [-Math.sin(i.yaw) * c, Math.sin(i.pitch), -Math.cos(i.yaw) * c] as const;
  }
  /** Bakılan yöndeki en uygun konma yeri. */
  private find(b: Body): Spot | null {
    const { world: W, net, guide } = this.g;
    const [fx, fy, fz] = this.look();
    const inside = W.inHive(b.x, b.y, b.z) > 0.5 || W.inNest(b.x, b.y, b.z) > 0.5;
    const S = MOVE[b.kind]!;
    let best: Spot | null = null;
    let bs = 1e9;
    if (!inside) {
      const F = net.flowers;
      const goal = guide.step?.flower ?? -1;
      const list: [number, Spot][] = [];
      for (const f of W.flowers) {
        if (!W.open[f.sp]) continue;
        const x = f.x - b.x;
        const y = f.y - b.y;
        const z = f.z - b.z;
        if (Math.abs(x) > LAND || Math.abs(z) > LAND || Math.abs(y) > LAND) continue;
        const d = Math.hypot(x, y, z);
        if (d > LAND) continue;
        const c = (x * fx + y * fy + z * fz) / (d || 1);
        if (c < 0.6 && d > 7) continue;
        const q = F ? F[f.id]! : 255;
        const full = Math.max(FLOWERS[f.sp]!.nectar ? q & 15 : 0, FLOWERS[f.sp]!.pollen ? q >> 4 : 0) > 2;
        const s = (d + 5) * (1 + 2.4 * (1 - c)) * (f.id === goal ? 0.4 : 1) * (full ? 1 : 1.7);
        list.push([
          s,
          { x: f.x, y: f.y, z: f.z, nx: f.nx, ny: f.ny, nz: f.nz, id: f.id, d, r: Math.max(1, Math.min(3.2, f.r)) },
        ]);
      }
      list.sort((p, q) => p[0] - q[0]);
      for (const [s, q] of list.slice(0, 4)) {
        const L = q.d - 2;
        if (
          L > 3 &&
          W.march(
            b.x,
            b.y,
            b.z,
            (q.x - b.x) / q.d,
            (q.y - b.y) / q.d,
            (q.z - b.z) / q.d,
            L,
            0.3,
            undefined,
            Surf.flower,
          ) <
            L - 1.5
        )
          continue;
        best = q;
        bs = s;
        break;
      }
    }
    // bakışın değdiği yüzey, yoksa en yakın yüzey
    const t = W.march(b.x, b.y, b.z, fx, fy, fz, LAND, 0.2, h2);
    if (t < LAND - 1 && !(h2.tag === Surf.flower)) {
      const x = b.x + fx * t;
      const y = b.y + fy * t;
      const z = b.z + fz * t;
      W.nearest(x, y, z, hit);
      if (hit.tag !== Surf.flower && y > W.water(x, z) + 0.2) {
        const s = (t + 5) * (inside ? 1 : 1.5);
        if (s < bs) {
          bs = s;
          best = {
            x: x - hit.nx * hit.d,
            y: y - hit.ny * hit.d,
            z: z - hit.nz * hit.d,
            nx: hit.nx,
            ny: hit.ny,
            nz: hit.nz,
            id: -1,
            d: t,
            r: 1.1,
          };
        }
      }
    }
    if (!best || best.d > 13) {
      W.nearest(b.x, b.y, b.z, hit);
      if (hit.d < 10 && (!best || hit.d < best.d * 0.45) && b.y > W.water(b.x, b.z) + 0.2) {
        const f = hit.tag === Surf.flower ? W.flowers[hit.ref] : null;
        best = f
          ? {
              x: f.x,
              y: f.y,
              z: f.z,
              nx: f.nx,
              ny: f.ny,
              nz: f.nz,
              id: f.id,
              d: hit.d,
              r: Math.max(1, Math.min(3.2, f.r)),
            }
          : {
              x: b.x - hit.nx * hit.d,
              y: b.y - hit.ny * hit.d,
              z: b.z - hit.nz * hit.d,
              nx: hit.nx,
              ny: hit.ny,
              nz: hit.nz,
              id: -1,
              d: hit.d,
              r: 1.1,
            };
      }
    }
    void S;
    return best;
  }
  private target(b: Body, s: { kind: number }): Threat | null {
    const [fx, fy, fz] = this.look();
    const want = QUARRY[this.g.guide.duty?.k ?? ''] ?? [];
    let best: Threat | null = null;
    let bs = 1e9;
    for (const q of this.g.threats.list) {
      if (!q.prey || q.d > LOCK) continue;
      const c = ((q.x - b.x) * fx + (q.y - b.y) * fy + (q.z - b.z) * fz) / (q.d || 1);
      if (c < 0 && q.d > 9) continue;
      const v =
        (q.d + 4) *
        (1 + 1.2 * (1 - c)) *
        (q.id === this.foe?.id ? 0.55 : 1) *
        (q.id === this.g.guide.step?.who ? 0.6 : 1) *
        (q.hot ? 0.7 : 1) *
        (want.includes(q.kind) ? 0.6 : 1) *
        (q.meek && !want.includes(q.kind) ? 1.8 : 1);
      if (v < bs) {
        bs = v;
        best = q;
      }
    }
    void s;
    return best;
  }
  update(dt: number, b: Body) {
    const s = this.g.self;
    this.free = Math.max(0, this.free - dt);
    if (!s || s.hp <= 0) {
      this.spot = this.foe = null;
      this.busy = '';
      return;
    }
    const use = !!(this.g.input.btn & Btn.use);
    const fly = b.mode === Mode.fly;
    this.foe = b.mode === Mode.held || b.mode === Mode.cell ? null : this.target(b, s);
    if (!fly) {
      this.spot = null;
      return;
    }
    // tuş basılıyken seçilen yer değişmez
    if (this.busy === 'land' && use && this.spot) {
      const q = this.spot;
      q.d = Math.hypot(q.x - b.x, q.y - b.y, q.z - b.z);
      if (q.d < 70) return;
    }
    if ((this.at -= dt) > 0) return;
    this.at = 0.09;
    this.spot = this.find(b);
  }
  /** Girdiyi düzeltir: w istek yönüdür, düğmeler geri döner. */
  steer(w: number[], btn: number, b: Body, dt: number): number {
    const s = this.g.self;
    const G = this.g;
    this.busy = '';
    if (!s || s.hp <= 0) return btn;
    const S = MOVE[b.kind]!;
    const W = G.world;
    const wl = Math.hypot(w[0]!, w[1]!, w[2]!);
    const fresh = btn & ~this.was;
    this.was = btn;
    const hornet = s.kind === Kind.hornet;
    const q = this.foe;
    // ---- saldırı ----
    const strike =
      btn & Btn.attack ||
      (btn & Btn.guard && (hornet ? !(s.flags & (Flag.holding | Flag.prey)) : q?.kind === 'hornet' && q.d < 18));
    if (strike && q && settings.aidFoe && b.mode === Mode.walk && q.d < 15 && wl < 0.35) {
      // aynı yüzeyde yürüyerek yetişir
      const x = q.x - b.x;
      const y = q.y - b.y;
      const z = q.z - b.z;
      const n = x * b.nx + y * b.ny + z * b.nz;
      const X = x - b.nx * n;
      const Y = y - b.ny * n;
      const Z = z - b.nz * n;
      const l = Math.hypot(X, Y, Z) || 1;
      if (Math.abs(n) < 4.5) {
        this.busy = 'foe';
        const m = l > 0.9 ? 1 : 0;
        w[0] = (X / l) * m;
        w[1] = (Y / l) * m;
        w[2] = (Z / l) * m;
        return l > 2 ? btn | Btn.sprint : btn;
      }
    }
    if (strike && q && settings.aidFoe && b.mode === Mode.fly) {
      const o = G.seen(q.id);
      const vx = o?.vx ?? 0;
      const vy = o?.vy ?? 0;
      const vz = o?.vz ?? 0;
      const x = q.x + vx * 0.16 - b.x;
      const y = q.y + vy * 0.16 - b.y;
      const z = q.z + vz * 0.16 - b.z;
      const d = Math.hypot(x, y, z) || 1;
      const keep = hornet ? 1.5 : q.kind === 'mantis' || q.kind === 'lizard' ? 1.7 : 1.25;
      const away = w[0]! * x + w[1]! * y + w[2]! * z < -0.45 * d * Math.max(wl, 0.01) && wl > 0.5;
      if (!away) {
        this.busy = 'foe';
        const v = clamp((d - keep) * 5, -10, 95);
        const fast = v > S.cruise * 0.9 && s.energy > 12;
        const top = fast ? S.sprint : S.cruise;
        w[0] = clamp((x / d) * v + vx, -99, 99) / top;
        w[1] = clamp((y / d) * v + vy, -99, 99) / (top * 0.8);
        w[2] = clamp((z / d) * v + vz, -99, 99) / top;
        const l = Math.hypot(w[0], w[1], w[2]);
        if (l > 1) {
          w[0] /= l;
          w[1] /= l;
          w[2] /= l;
        }
        btn = fast ? btn | Btn.sprint : btn & ~Btn.sprint;
        const yaw = Math.atan2(-x, -z);
        const pit = clamp(Math.asin(clamp(y / d, -1, 1)), -1.1, 1.1);
        const k = damp(d < 2 ? 2 : 5.5, dt);
        const i = G.input;
        i.yaw = wrapPi(i.yaw + wrapPi(yaw - i.yaw) * k);
        i.pitch += (pit - i.pitch) * k * 0.7;
        return btn;
      }
    }
    if (!(btn & Btn.use)) {
      this.used = false;
      return btn;
    }
    if (b.mode === Mode.walk && (s.spent || s.prog > 0)) this.used = true;
    // ---- konma ----
    const p = this.spot;
    if (settings.aidLand && b.mode === Mode.fly && p && this.free <= 0 && !this.used) {
      let tx = p.x + p.nx * S.stand - b.x;
      let ty = p.y + p.ny * S.stand - b.y;
      let tz = p.z + p.nz * S.stand - b.z;
      const flat = Math.hypot(
        tx - p.nx * (tx * p.nx + ty * p.ny + tz * p.nz),
        ty - p.ny * (tx * p.nx + ty * p.ny + tz * p.nz),
        tz - p.nz * (tx * p.nx + ty * p.ny + tz * p.nz),
      );
      const over = p.id >= 0 ? clamp(flat * 0.5, 0, 5) : clamp(flat * 0.12, 0, 1.5); /* çiçeğe üstten yaklaşır */
      tx += p.nx * over;
      ty += p.ny * over;
      tz += p.nz * over;
      const d = Math.hypot(tx, ty, tz) || 1;
      if (wl > 0.6 && (w[0]! * tx + w[1]! * ty + w[2]! * tz) / (wl * d) < -0.35) {
        this.free = 0.8;
        return btn;
      } /* oyuncu ters yöne itiyorsa bırakır */
      this.busy = 'land';
      const v = clamp(d * 2.6 + 3, 6, S.cruise * 0.95);
      w[0] = ((tx / d) * v) / S.cruise;
      w[1] = ((ty / d) * v) / (S.cruise * 0.8);
      w[2] = ((tz / d) * v) / S.cruise;
      btn &= ~(Btn.sprint | Btn.up | Btn.down);
      W.nearest(
        b.x,
        b.y,
        b.z,
        hit,
      ); /* son metrede ortak hareket kodu indirir; başka bir yüzey daha yakınsa ona çekilmemeli */
      const mine = p.id >= 0 ? hit.tag === Surf.flower && hit.ref === p.id : p.d < 9;
      if (!mine || hit.d > 9) btn &= ~Btn.use;
      return btn;
    }
    const st = G.guide.step;
    // ---- petekte göreve yürüme ----
    if (
      b.mode === Mode.walk &&
      st?.p &&
      wl < 0.15 &&
      !this.used &&
      G.guide.far < (st.who !== undefined ? STEP.who : STEP.cell) &&
      G.guide.far > 0.5 &&
      (st.cell !== undefined || st.who !== undefined) &&
      (s.hint === Hint.none ||
        s.hint === Hint.eat ||
        s.hint === Hint.eatPollen ||
        s.hint === Hint.ripen ||
        s.hint === Hint.rest ||
        (s.hint === Hint.clean && G.guide.duty?.k === 'trash')) &&
      !(fresh & Btn.use) &&
      s.energy > 6
    ) {
      const x = st.p[0] - b.x;
      const y = st.p[1] - b.y;
      const z = st.p[2] - b.z;
      const n = x * b.nx + y * b.ny + z * b.nz;
      if (Math.abs(n) < 2.4) {
        const X = x - b.nx * n;
        const Y = y - b.ny * n;
        const Z = z - b.nz * n;
        const l = Math.hypot(X, Y, Z) || 1;
        const near = st.who !== undefined ? 1.15 : 0.25;
        if (l > near) {
          this.busy = 'walk';
          const m = clamp(l * 1.2, 0.25, 1);
          w[0] = (X / l) * m;
          w[1] = (Y / l) * m;
          w[2] = (Z / l) * m;
          btn &= ~Btn.use;
          if (l > 5) btn |= Btn.sprint;
        }
      }
    }
    return btn;
  }
}
