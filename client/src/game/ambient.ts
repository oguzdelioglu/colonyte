// Kalabalık hissi: petekte gezinen ve giriş önünde uçuşan süs arıları. Yalnız istemcide yaşarlar,
// gerçek arılara ve oyuncuya yol verirler; etkileşime girmezler.

import { Act, Mode } from '../../../shared/actions.ts';
import { MOVE } from '../../../shared/constants.ts';
import { CELLS_PER_SIDE, COMB, COMB_BOTTOM, HIVE, type World } from '../../../shared/world.ts';
import { type Actor, type Crew, SP } from '../bee/crew.ts';
import { clamp, damp, smooth, TAU } from '../engine/math.ts';

interface Walker {
  a: Actor;
  side: number;
  y: number;
  z: number;
  hy: number;
  hz: number;
  ty: number;
  tz: number;
  wait: number;
  act: number;
  at: number;
  v: number;
}
interface Flyer {
  a: Actor;
  t: number;
  out: boolean;
  dx: number;
  dz: number;
  up: number;
  len: number;
  w: number;
  sp: number;
  wait: number;
  x: number;
  y: number;
  z: number;
}
const R = Math.random;
const ACTS = [Act.none, Act.clean, Act.nurse, Act.none, Act.groom, Act.fan, Act.nurse, Act.none];
export class Ambient {
  private walk: Walker[] = [];
  private fly: Flyer[] = [];
  private crew: Crew;
  private world: World;
  constructor(crew: Crew, world: World, walkers: number, flyers: number) {
    this.crew = crew;
    this.world = world;
    for (let i = 0; i < walkers; i++) {
      const a = crew.actor(SP.bee, 900 + i * 1.37);
      a.input.age = R() ** 2 * 0.7;
      this.walk.push({ a, side: -1, y: 0, z: 0, hy: 1, hz: 0, ty: 0, tz: 0, wait: 0, act: 0, at: 0, v: 2 });
    }
    for (let i = 0; i < flyers; i++) {
      const a = crew.actor(SP.bee, 700 + i * 2.11);
      a.input.age = 0.4 + R() * 0.5;
      this.fly.push({
        a,
        t: 2,
        out: i % 2 === 0,
        dx: 0,
        dz: 1,
        up: 30,
        len: 200,
        w: R() * 9,
        sp: 45,
        wait: R() * 2.5,
        x: 0,
        y: 0,
        z: 0,
      });
    }
  }
  private built(comb: Uint8Array, side: number, y: number, z: number) {
    const x = HIVE.x + ((side >> 1) - 1) * COMB.gap;
    const i = this.world.cellAt(side >> 1, side & 1 ? 1 : -1, y, z);
    void x;
    return i >= 0 && (comb[i]! & 15) !== 0;
  }
  /** p: oyuncunun yeri; others: gerçek arıların yerleri. */
  inside(
    dt: number,
    time: number,
    p: { x: number; y: number; z: number },
    others: { x: number; y: number; z: number }[],
    comb: Uint8Array | null,
  ) {
    if (!comb) return;
    const W = this.world;
    const stand = MOVE[0]!.stand;
    for (const w of this.walk) {
      const i = w.a.input;
      w.at += dt;
      w.wait -= dt;
      const far = w.side < 0 || Math.abs(w.y - p.y) + Math.abs(w.z - p.z) > 48;
      if (far) {
        for (let k = 0; k < 6; k++) {
          const s = Math.floor(R() * 6);
          const an = R() * TAU;
          const r = (w.side < 0 ? 3 : 14) + R() * 18;
          const y = clamp(p.y + Math.sin(an) * r, W.hiveY + COMB_BOTTOM + 2, W.hiveY + COMB.top - 2);
          const z = clamp(p.z + Math.cos(an) * r, HIVE.z - COMB.halfZ + 1.5, HIVE.z + COMB.halfZ - 1.5);
          if (!this.built(comb, s, y, z)) continue;
          w.side = s;
          w.y = w.ty = y;
          w.z = w.tz = z;
          const q = R() * TAU;
          w.hy = Math.sin(q);
          w.hz = Math.cos(q);
          w.wait = R() * 6;
          w.act = ACTS[Math.floor(R() * ACTS.length)]!;
          w.at = 0;
          break;
        }
        if (w.side < 0) continue;
      }
      if (w.wait <= 0) {
        const an = R() * TAU;
        const r = 2 + R() * 9;
        const y = w.y + Math.sin(an) * r;
        const z = clamp(w.z + Math.cos(an) * r, HIVE.z - COMB.halfZ + 1, HIVE.z + COMB.halfZ - 1);
        if (y < W.hiveY + COMB.top - 1.5 && this.built(comb, w.side, y, z)) {
          w.ty = y;
          w.tz = z;
        }
        w.act = 0;
        w.at = 0;
        w.v = 1.4 + R() * 2.6;
        w.wait = 3 + R() * 9;
      }
      let dy = w.ty - w.y;
      let dz = w.tz - w.z;
      const d = Math.hypot(dy, dz);
      let vy = 0;
      let vz = 0;
      if (d > 0.25) {
        const k = damp(5, dt);
        w.hy += (dy / d - w.hy) * k;
        w.hz += (dz / d - w.hz) * k;
        const l = Math.hypot(w.hy, w.hz) || 1;
        w.hy /= l;
        w.hz /= l;
        const f = clamp((w.hy * dy + w.hz * dz) / d);
        vy = w.hy * w.v * f;
        vz = w.hz * w.v * f;
        w.act = 0;
      } else if (!w.act && w.wait > 1.5 && w.at > 0.4) {
        w.act = ACTS[Math.floor(R() * ACTS.length)]!;
        w.at = 0;
      }
      // yol ver: yakındaki gerçek arılardan ve öteki süs arılarından uzaklaş
      const x = HIVE.x + ((w.side >> 1) - 1) * COMB.gap + (w.side & 1 ? 1 : -1) * (COMB.halfT + stand);
      const push = (o: { x: number; y: number; z: number }, r: number, k: number) => {
        if (Math.abs(o.x - x) > 1.2) return;
        dy = w.y - o.y;
        dz = w.z - o.z;
        const q = Math.hypot(dy, dz);
        if (q < r && q > 1e-3) {
          vy += (dy / q) * (r - q) * k;
          vz += (dz / q) * (r - q) * k;
          if (r > 2) {
            w.ty = w.y + dy;
            w.tz = w.z + dz;
          }
        }
      };
      push(p, 3.2, 5);
      for (const o of others) push(o, 2.1, 4);
      for (const o of this.walk) if (o !== w && o.side === w.side) push({ x, y: o.y, z: o.z }, 1.35, 3);
      w.y = clamp(w.y + vy * dt, W.hiveY + COMB_BOTTOM + 1, W.hiveY + COMB.top - 1);
      w.z = clamp(w.z + vz * dt, HIVE.z - COMB.halfZ + 0.6, HIVE.z + COMB.halfZ - 0.6);
      const s = w.side & 1 ? 1 : -1;
      i.x = x;
      i.y = w.y;
      i.z = w.z;
      i.vx = 0;
      i.vy = vy;
      i.vz = vz;
      i.mode = Mode.walk;
      i.ux = s;
      i.uy = 0;
      i.uz = 0;
      i.fx = 0;
      i.fy = w.hy;
      i.fz = w.hz;
      i.act = Math.hypot(vy, vz) > 0.5 ? 0 : w.act;
      i.actT = w.at;
      i.inside = 1;
      i.ttc = 0;
      const face = x - s * stand;
      this.crew.add(w.a, dt, time, (_x, y, z, o) => {
        o[0] = face;
        o[1] = y;
        o[2] = z;
        o[3] = s;
        o[4] = 0;
        o[5] = 0;
      });
    }
  }
  /** Girişteki trafik: gündüz, yağmursuz ve ılık havada. amt 0..1 */
  outside(dt: number, time: number, amt: number, cam: { x: number; y: number; z: number }) {
    const G = this.world.gate(6);
    const near = Math.hypot(cam.x - G[0]!, cam.z - G[2]!) < 520;
    let n = 0;
    for (const f of this.fly) {
      const i = f.a.input;
      if (f.t >= 1) {
        if (!near || n++ >= Math.round(this.fly.length * amt)) continue;
        f.wait -= dt;
        if (f.wait > 0) continue;
        const a = (R() - 0.5) * 2.3;
        f.out = R() < 0.5;
        f.t = 0;
        f.dx = Math.sin(a);
        f.dz = Math.cos(a);
        f.up = 14 + R() * 60;
        f.len = 150 + R() * 160;
        f.sp = 34 + R() * 22;
        f.wait = R() * 1.6;
        f.w = R() * 99;
        f.a.anim.reset();
        const l = this.at(f, 0, G);
        i.x = f.x = l[0];
        i.y = f.y = l[1];
        i.z = f.z = l[2];
        i.pollen = f.out ? 0 : R() < 0.5 ? 0.4 + R() * 0.6 : 0;
        i.nectar = f.out ? 0 : R();
      } else n++;
      f.t += (dt * f.sp * (0.35 + 0.65 * smooth(0, 0.16, f.out ? f.t : 1 - f.t))) / f.len;
      const p = this.at(f, Math.min(1, f.t), G);
      const ex = f.x;
      const ey = f.y;
      const ez = f.z;
      f.x = p[0];
      f.y = p[1];
      f.z = p[2];
      if (dt <= 0) continue;
      const vx = (f.x - ex) / dt;
      const vy = (f.y - ey) / dt;
      const vz = (f.z - ez) / dt;
      const h = Math.hypot(vx, vz) || 1;
      i.x = f.x;
      i.y = f.y;
      i.z = f.z;
      i.vx = vx;
      i.vy = vy;
      i.vz = vz;
      i.mode = Mode.fly;
      i.act = 0;
      i.ux = 0;
      i.uy = 1;
      i.uz = 0;
      i.fx = vx / h;
      i.fy = 0;
      i.fz = vz / h;
      i.ttc = 9;
      i.inside = 0;
      this.crew.add(f.a, dt, time, null);
    }
  }
  private at(f: Flyer, t: number, G: ArrayLike<number>): [number, number, number] {
    const u = f.out ? t : 1 - t;
    const s = u * f.len;
    const w = f.w;
    const k = smooth(0, 0.25, u);
    const x = G[0]! + f.dx * s * k + Math.sin(u * 7 + w) * 7 * k;
    const z = G[2]! + Math.max(f.dz * s, s * 0.35) + Math.cos(u * 6 + w) * 6 * k;
    const y = G[1]! + (f.out ? u ** 1.3 : u ** 0.9) * f.up + Math.sin(u * 9 + w) * 3 * k + Math.sin(w) * (1 - k) * 1.5;
    return [x + Math.sin(w * 3) * 1.4 * (1 - k), Math.max(y, this.world.height(x, z) + 6), z];
  }
}
void CELLS_PER_SIDE;
