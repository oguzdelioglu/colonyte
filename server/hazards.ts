// Doğanın tehlikeleri: örümcek ağları, kurbağa, arıkuşu ve bahçenin ilaçlanması.

import { Act, Mode } from '../shared/actions.ts';
import { Kind } from '../shared/constants.ts';
import { clamp } from '../shared/rng.ts';
import { GARDEN, POND } from '../shared/world.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';
import { dodged, evading } from './wild.ts';

interface Frog {
  e: Ent;
  aim: number;
  target: Ent | null;
  cool: number;
  hop: number;
  tx: number;
  ty: number;
  tz: number;
  strike: number;
}
interface Bird {
  e: Ent;
  target: Ent;
  t: number;
  hit: boolean;
  warn?: boolean;
  vx: number;
  vy: number;
  vz: number;
}
export class Hazards {
  g: Game;
  broken: number[];
  spiders: Ent[] = [];
  frogs: Frog[] = [];
  birds: Bird[] = [];
  spray = { on: false, warn: 0, until: 0, day: -1 };
  private high = new Map<Ent, number>();
  constructor(g: Game) {
    this.g = g;
    const W = g.world;
    this.broken = W.webs.map(() => -1);
    for (const w of W.webs) {
      const s = g.spawn(Kind.spider);
      Object.assign(s.body, {
        x: w.x,
        y: w.y,
        z: w.z,
        nx: w.nx,
        ny: 0,
        nz: w.nz,
        hx: 0,
        hy: -1,
        hz: 0,
        mode: Mode.walk,
      });
      s.hp = 60;
      this.spiders.push(s);
    }
    for (let i = 0; i < 2; i++) {
      const f = g.spawn(Kind.frog);
      f.body.mode = Mode.walk;
      this.frogs.push({ e: f, aim: 0, target: null, cool: 3, hop: 5 + i * 9, tx: 0, ty: 0, tz: 0, strike: 0 });
      this.perch(this.frogs[i]!);
    }
  }
  private perch(f: Frog) {
    const W = this.g.world;
    const L = W.prims.filter((p) => p.draw?.type === 'lily' && !p.draw.bloom);
    const p = this.g.rng.pick(L).draw!;
    const a = Math.atan2(POND.z - p.cz, POND.x - p.cx) + this.g.rng.range(-1.2, 1.2);
    Object.assign(f.e.body, {
      x: p.cx,
      y: p.cy + 0.2,
      z: p.cz,
      nx: 0,
      ny: 1,
      nz: 0,
      hx: Math.cos(a),
      hy: 0,
      hz: Math.sin(a),
    });
    f.e.setAct(Act.none);
  }
  tear(i: number) {
    this.broken[i] = this.g.time + 90;
    this.g.broadcast({ t: 'web', i, on: 0 });
  }

  step(dt: number) {
    this.webs(dt);
    if ((this.g.tick & 1) === 0) {
      this.frog(dt * 2);
      this.sky(dt * 2);
    }
    if (this.g.tick % 15 === 0) this.garden(0.5);
  }
  // ---- örümcek ağı ----
  private webs(dt: number) {
    const g = this.g;
    const W = g.world.webs;
    const winter = g.sky.cal.season > 2.95 || g.sky.cal.season < 0.2;
    W.forEach((w, i) => {
      const s = this.spiders[i]!;
      if (this.broken[i]! > 0) {
        if (g.time > this.broken[i]!) {
          this.broken[i] = -1;
          g.broadcast({ t: 'web', i, on: 1 });
          Object.assign(s.body, { x: w.x, y: w.y, z: w.z });
          s.body.mode = Mode.walk;
          s.hp = 60;
        } else {
          s.body.y += (w.y + w.r - 1 - s.body.y) * dt;
          return;
        }
      }
      if (winter) return;
      let prey: Ent | null = null;
      for (const e of g.ents) {
        if (e.web === i && e.body.mode === Mode.held) {
          prey = e;
          continue;
        }
        if (e.body.mode !== Mode.fly || e.kind > Kind.hornet || !e.up) continue;
        const x = e.body.x - w.x;
        const y = e.body.y - w.y;
        const z = e.body.z - w.z;
        const n = x * w.nx + z * w.nz;
        if (
          Math.abs(n) > 1.3 + Math.abs(e.body.vx * w.nx + e.body.vz * w.nz) * dt ||
          x * x + y * y + z * z - n * n > w.r * w.r * 0.9
        )
          continue;
        if (e.isHornet) {
          this.tear(i);
          e.stun = 0.4;
          return;
        }
        e.web = i;
        e.struggle = 0;
        e.heldT = 0;
        e.body.mode = Mode.held;
        e.body.x -= w.nx * n;
        e.body.z -= w.nz * n;
        e.body.vx = e.body.vy = e.body.vz = 0;
        e.body.nx = w.nx;
        e.body.ny = 0;
        e.body.nz = w.nz;
        e.body.hx = 0;
        e.body.hy = 1;
        e.body.hz = 0;
        e.setAct(Act.struggle);
        e.client?.event({ t: 'web', i, on: 2 });
        prey = e;
      }
      if (s.body.mode === Mode.dead) return;
      const tx = prey ? prey.body.x : w.x;
      const ty = prey ? prey.body.y : w.y;
      const tz = prey ? prey.body.z : w.z;
      if (prey) prey.heldT += dt;
      const wait = prey ? prey.heldT > 4 : true;
      const dx = tx - s.body.x;
      const dy = ty - s.body.y;
      const dz = tz - s.body.z;
      const d = Math.hypot(dx, dy, dz);
      s.setAct(prey && d < 2 ? Act.bite : prey ? Act.guard : Act.none);
      if (wait && d > (prey ? 1.4 : 0.1)) {
        const v = Math.min(d, dt * (prey ? 1.7 : 1)) / d;
        s.body.x += dx * v;
        s.body.y += dy * v;
        s.body.z += dz * v;
        s.body.hx = dx / d;
        s.body.hy = dy / d;
        s.body.hz = dz / d;
      }
      if (prey && d < 1.6 && (g.tick + i) % 30 === 0) g.combat.hurt(prey, 13, s, 'spider');
    });
  }
  // ---- kurbağa ----
  private frog(dt: number) {
    const g = this.g;
    const sleep = g.sky.cal.season > 2.9 || g.sky.cal.season < 0.15;
    for (const f of this.frogs) {
      const b = f.e.body;
      f.cool -= dt;
      if (f.strike > 0) {
        f.strike -= dt;
        if (f.strike <= 0) {
          const t = f.target;
          f.e.setAct(Act.none);
          f.cool = 5;
          f.aim = 0;
          f.target = null;
          if (t?.up && !evading(t) && Math.hypot(t.body.x - f.tx, t.body.y - f.ty, t.body.z - f.tz) < 3.4) {
            g.combat.hurt(t, 72, f.e, 'frog');
            t.wet = Math.min(1, t.wet + 0.4);
          } else if (t) dodged(g, t, f.e);
        }
        continue;
      }
      if (sleep) continue;
      let best: Ent | null = null;
      let bd = 17 * 17;
      if (f.cool <= 0)
        for (const e of g.ents) {
          if ((!e.isBee && !e.isHornet) || !e.up || e.inside > 0.3) continue;
          const d = e.dist2(b);
          if (d < bd && e.body.y < b.y + 15) {
            bd = d;
            best = e;
          }
        }
      if (best) {
        if (best !== f.target) {
          f.target = best;
          f.aim = 0;
        }
        const x = best.body.x - b.x;
        const z = best.body.z - b.z;
        const l = Math.hypot(x, z) || 1;
        const k = 1 - Math.exp(-3 * dt);
        b.hx += (x / l - b.hx) * k;
        b.hz += (z / l - b.hz) * k;
        const q = Math.hypot(b.hx, b.hz) || 1;
        b.hx /= q;
        b.hz /= q;
        const v = Math.hypot(best.body.vx, best.body.vy, best.body.vz);
        f.aim += dt * (v < 12 ? 0.75 : v < 34 ? 0.5 : 0.12);
        f.e.setAct(Act.guard);
        if (f.aim > 0.35 && !best.warned) {
          best.warned = true;
          best.client?.event({ t: 'frog', id: f.e.id });
          best.client?.event({ t: 'aim', id: f.e.id, k: Kind.frog, s: 0.9 });
        }
        if (f.aim >= 1) {
          f.tx = best.body.x + best.body.vx * 0.16;
          f.ty = best.body.y + best.body.vy * 0.16;
          f.tz = best.body.z + best.body.vz * 0.16;
          f.strike = 0.2;
          f.e.setAct(Act.bite);
          f.e.meter = Math.min(1, Math.sqrt(bd) / 20);
          best.warned = false;
        }
      } else {
        if (f.target) f.target.warned = false;
        f.target = null;
        f.aim = 0;
        if (f.e.act === Act.guard) f.e.setAct(Act.none);
        f.hop -= dt;
        if (f.hop <= 0) {
          f.hop = g.rng.range(35, 90);
          this.perch(f);
        }
      }
    }
  }
  // ---- arıkuşu: yüksekten uçanı avlar ----
  private sky(dt: number) {
    const g = this.g;
    const s = g.sky.cal.season;
    const active = g.sky.night < 0.4 && s > 0.25 && s < 2.75 && g.sky.rain < 0.4;
    for (const e of g.ents) {
      if ((!e.isBee && !e.isHornet) || e.body.mode !== Mode.fly) {
        this.high.delete(e);
        continue;
      }
      const alt = e.body.y - g.world.height(e.body.x, e.body.z);
      let t = this.high.get(e) ?? 0;
      t = active && alt > 235 ? t + dt * (1 + (alt - 235) / 160) : Math.max(0, t - dt * 1.5);
      if (t > 3 && t - dt * 2 <= 3) e.client?.event({ t: 'bird', w: 1 });
      if (t > 6 && this.birds.length < 3 && !this.birds.some((b) => b.target === e)) {
        t = -25;
        const a = g.rng.range(0, 6.28);
        const q = g.spawn(Kind.bird);
        Object.assign(q.body, {
          x: clamp(e.body.x + Math.cos(a) * 260, -2040, 2040),
          y: Math.min(e.body.y + 90, 700),
          z: clamp(e.body.z + Math.sin(a) * 260, -2040, 2040),
          mode: Mode.fly,
        });
        this.birds.push({ e: q, target: e, t: 0, hit: false, vx: 0, vy: 0, vz: 0 });
        e.client?.event({ t: 'bird', w: 2, id: q.id });
      }
      this.high.set(e, t);
    }
    for (let i = this.birds.length - 1; i >= 0; i--) {
      const b = this.birds[i]!;
      const p = b.e.body;
      const t = b.target;
      b.t += dt;
      const chase =
        !b.hit && b.t < 9 && t.up && !t.gone && t.inside < 0.3 && t.body.y > g.world.height(t.body.x, t.body.z) + 25;
      const tx = chase ? t.body.x + t.body.vx * 0.25 : p.x + b.vx;
      const ty = chase ? t.body.y : p.y + 40;
      const tz = chase ? t.body.z + t.body.vz * 0.25 : p.z + b.vz;
      const dx = tx - p.x;
      const dy = ty - p.y;
      const dz = tz - p.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      const v = 118;
      const k = 1 - Math.exp(-2.4 * dt);
      b.vx += ((dx / d) * v - b.vx) * k;
      b.vy += ((dy / d) * v - b.vy) * k;
      b.vz += ((dz / d) * v - b.vz) * k;
      p.x = clamp(p.x + b.vx * dt, -2045, 2045);
      p.y = Math.max(g.world.height(p.x, p.z) + 20, Math.min(1500, p.y + b.vy * dt));
      p.z = clamp(p.z + b.vz * dt, -2045, 2045);
      const l = Math.hypot(b.vx, b.vz) || 1;
      p.hx = b.vx / l;
      p.hz = b.vz / l;
      p.vx = b.vx;
      p.vy = b.vy;
      p.vz = b.vz;
      if (chase && !b.warn && t.dist2(p) < 95 * 95) {
        b.warn = true;
        t.client?.event({ t: 'aim', id: b.e.id, k: Kind.bird, s: 0.9 });
      }
      if (chase && t.dist2(p) < 7.5 * 7.5) {
        b.hit = true;
        b.e.setAct(Act.bite);
        const v2 = Math.hypot(t.body.vx, t.body.vy, t.body.vz);
        if (evading(t) || (v2 > 66 && g.rng.chance(0.55))) dodged(g, t, b.e);
        else g.combat.hurt(t, 78, b.e, 'bird');
      }
      if (b.t > 16) {
        g.remove(b.e);
        this.birds.splice(i, 1);
      }
    }
  }
  // ---- ilaçlama ----
  private garden(dt: number) {
    const g = this.g;
    const S = g.sky;
    const p = this.spray;
    const d = S.cal.dayIndex;
    if (!p.on && p.day !== d && S.cal.day > 0.36 && S.cal.day < 0.5 && S.cal.season > 0.4 && S.cal.season < 2.2) {
      p.day = d;
      if (S.rain < 0.1 && g.rng.chance(0.4)) {
        p.on = true;
        p.warn = g.time + 12;
        p.until = g.time + 95;
        g.broadcast({ t: 'spray', on: 1, s: 12 });
      }
    }
    if (!p.on) return;
    if (g.time > p.until) {
      p.on = false;
      g.broadcast({ t: 'spray', on: 0 });
      return;
    }
    if (g.time < p.warn) return;
    for (const e of g.ents)
      if (
        (e.isBee || e.isHornet) &&
        e.alive &&
        Math.hypot(e.body.x - GARDEN.x, e.body.z - GARDEN.z) < 270 &&
        e.body.y < g.world.height(e.body.x, e.body.z) + 110
      ) {
        g.combat.hurt(e, 1.7 * dt * 2, null, 'poison');
        e.stun = Math.max(e.stun, 0.05);
      }
  }
  /** Yeni bağlanana geçerli durum. */
  state() {
    return { t: 'hz', webs: this.broken.map((b) => (b > 0 ? 0 : 1)), spray: this.spray.on ? 1 : 0 };
  }
}
