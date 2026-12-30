// Yabanın canlıları: çiçekte pusu kuran yengeç örümceği, peygamberdevesi, yusufçuk, kertenkele, mum güvesi, karınca ve tırtıl.
// Her saldırı önce belli edilir (uyarı süresi), sonra oyuncunun o anki yerine yapılır: yana atılan kaçar ve kısa bir karşı vuruş fırsatı kazanır.
// Yakınında oyuncu olmayan canlı uyur; bot arılar oyuncu kadar sert avlanmaz.

import { Act, Mode } from '../shared/actions.ts';
import { Cell } from '../shared/comb.ts';
import { DASH, Kind, MOVE } from '../shared/constants.ts';
import { clamp } from '../shared/rng.ts';
import { AREAS, blooms, dewSpots, GROUNDS, WILD, type WildSpec } from '../shared/wild.ts';
import { GARDEN, HIVE, Hit, POND, Surf } from '../shared/world.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

type State = 'rest' | 'aim' | 'strike' | 'back' | 'chase' | 'flee' | 'go' | 'steal';
export interface Beast {
  e: Ent;
  s: WildSpec;
  zone: number;
  st: State;
  t: number;
  cool: number;
  target: Ent | null /** vurulacak nokta */;
  px: number;
  py: number;
  pz: number /** yuvası */;
  hx: number;
  hy: number;
  hz: number;
  ref: number /** olayla gelen: olay bitince gider */;
  guest: boolean;
  mad: number;
  a: number;
  hot: number;
}
const hit = new Hit();
const AWAKE = 340;
const FRESH = 6;
/** Oyuncu yokken bekleyen doğumlar: bölge ve tür başına bir sonraki an. */
export class Wild {
  g: Game;
  list: Beast[] = [];
  private due = new Map<string, number>();
  on: boolean;
  constructor(g: Game, on: boolean) {
    this.g = g;
    this.on = on;
  }

  // ---- nüfus ----
  spawn(kind: number, zone: number, guest = false): Beast | null {
    const g = this.g;
    const W = g.world;
    const r = g.rng;
    const s = WILD[kind]!;
    const at = this.place(kind, zone);
    if (!at) return null;
    const e = g.spawn(kind);
    e.hp = s.hp;
    Object.assign(e.body, {
      x: at[0],
      y: at[1],
      z: at[2],
      nx: at[3],
      ny: at[4],
      nz: at[5],
      mode: kind === Kind.dragonfly ? Mode.fly : Mode.walk,
      hx: 0,
      hy: 0,
      hz: 1,
      tag: 0,
    });
    {
      const a = r.range(0, 6.28);
      this.face(e, Math.cos(a), 0, Math.sin(a), 1);
    }
    const b: Beast = {
      e,
      s,
      zone,
      st: 'rest',
      t: r.range(2, 8),
      cool: 1.5,
      target: null,
      px: 0,
      py: 0,
      pz: 0,
      hx: at[0],
      hy: at[1],
      hz: at[2],
      ref: at[6] ?? -1,
      guest,
      mad: 0,
      a: r.range(0, 6.28),
      hot: 0,
    };
    if (at[6] !== undefined && at[6] >= 0) this.dye(b);
    this.list.push(b);
    void W;
    return b;
  }
  /** Yengeç örümceği ve tırtıl kondukları çiçeğin rengini taşır: ağdaki polen türü alanı bunun için kullanılır. */
  private dye(b: Beast) {
    const f = this.g.world.flowers[b.ref];
    if (f) {
      b.e.pollen = 1;
      b.e.pollenSp = f.sp;
    }
  }
  /** [x, y, z, normal, çiçek] */
  private place(kind: number, zone: number): number[] | null {
    const g = this.g;
    const W = g.world;
    const r = g.rng;
    const s = WILD[kind]!;
    const st = MOVE[kind]!.stand;
    if (kind === Kind.crab || kind === Kind.mantis || (kind === Kind.grub && r.chance(0.6))) {
      const L = blooms(W, zone).filter((f) => f.ny > 0.35 && (kind !== Kind.mantis || f.y - W.height(f.x, f.z) > 5));
      if (!L.length) return null;
      for (let k = 0; k < 8; k++) {
        const f = r.pick(L);
        if (this.list.some((b) => b.ref === f.id) || this.seen(f.x, f.y, f.z, 70)) continue;
        return [f.x + f.nx * st, f.y + f.ny * st, f.z + f.nz * st, f.nx, f.ny, f.nz, f.id];
      }
      return null;
    }
    if (kind === Kind.dragonfly) {
      const a = r.range(0, 6.28);
      return [POND.x + Math.cos(a) * 330, POND.level + 40, POND.z + Math.sin(a) * 330, 0, 1, 0];
    }
    if (kind === Kind.lizard) {
      const q = zone === 5 ? W.birdbath : null;
      const L = W.prims.filter(
        (p) =>
          p.tag === Surf.stone &&
          p.draw?.type === 'stone' &&
          p.draw.rx > 7 &&
          (q ? Math.hypot(p.draw.cx - GARDEN.x, p.draw.cz - GARDEN.z) < 420 : W.zone(p.draw.cx, p.draw.cz) === zone),
      );
      for (let k = 0; k < 8; k++) {
        const p = L.length ? r.pick(L).draw : null;
        const x = p ? p.cx + r.range(-2, 2) : AREAS[zone]!.x + r.range(-120, 120);
        const z = p ? p.cz + r.range(-2, 2) : AREAS[zone]!.z + r.range(-120, 120);
        if (this.seen(x, W.height(x, z), z, 90)) continue;
        return this.ground(x, z, st, 14);
      }
      return null;
    }
    if (kind === Kind.ant && zone === 7) {
      const d = r.pick(dewSpots(W));
      if (!d || this.seen(d.x, d.y, d.z, 40)) return null;
      return this.stick(d.x + r.range(-5, 5), d.y + r.range(-9, 9), d.z + r.range(-5, 5), st);
    }
    if (kind === Kind.ant) {
      const q = W.gate(0);
      const a = r.range(-0.42, 0.42);
      return this.stick(q[0] + Math.sin(a) * 66, q[1] - r.range(22, 46), HIVE.z + Math.cos(a) * 66, st);
    }
    if (kind === Kind.moth) {
      const i = g.colony.pick(r.chance(0.5) ? Cell.pollen : Cell.honey, 40, () => r.next());
      if (i < 0) return null;
      const c = W.cell(i);
      return [c[0]! + c[3]! * st, c[1]!, c[2]!, c[3]!, 0, 0];
    }
    const Z = AREAS[zone]!;
    const a = r.range(0, 6.28);
    const d = Math.sqrt(r.next()) * Z.r * 0.7;
    const x = Z.x + Math.cos(a) * d;
    const z = Z.z + Math.sin(a) * d;
    if (this.seen(x, W.height(x, z), z, 60)) return null;
    void s;
    return this.ground(x, z, st, 6);
  }
  private ground(x: number, z: number, st: number, up: number) {
    const W = this.g.world;
    let y = W.height(x, z) + up + st;
    for (let i = 0; i < 24; i++) {
      W.nearest(x, y, z, hit, Surf.flower);
      if (hit.d < st + 0.05 || hit.ny < 0.2) break;
      y -= Math.max(0.05, (hit.d - st) * 0.9);
    }
    return [x, y, z, 0, 1, 0];
  }
  private stick(x: number, y: number, z: number, st: number) {
    const W = this.g.world;
    for (let i = 0; i < 12; i++) {
      W.nearest(x, y, z, hit, Surf.flower);
      const d = hit.d - st;
      x -= hit.nx * d;
      y -= hit.ny * d;
      z -= hit.nz * d;
      if (Math.abs(d) < 0.02) break;
    }
    return [x, y, z, hit.nx, hit.ny, hit.nz];
  }
  /** Bir oyuncu bu kadar yakında mı. */
  private seen(x: number, y: number, z: number, r: number) {
    for (const c of this.g.clients) if (c.ent && c.ent.dist2({ x, y, z }) < r * r) return true;
    return false;
  }
  remove(b: Beast) {
    const i = this.list.indexOf(b);
    if (i >= 0) this.list.splice(i, 1);
    if (b.e.alive) this.g.remove(b.e);
  }
  alive(kind: number, zone = -1) {
    let n = 0;
    for (const b of this.list) if (b.e.kind === kind && b.e.alive && (zone < 0 || b.zone === zone)) n++;
    return n;
  }
  /** En yakın sağ canlı. */
  nearest(kind: number | number[], e: Ent, max = 1e9): Ent | null {
    const K = Array.isArray(kind) ? kind : [kind];
    let best: Ent | null = null;
    let bd = max * max;
    for (const b of this.list)
      if (K.includes(b.e.kind) && b.e.alive) {
        const d = b.e.dist2(e.body);
        if (d < bd) {
          bd = d;
          best = b.e;
        }
      }
    return best;
  }
  of(e: Ent) {
    return this.list.find((b) => b.e === e) ?? null;
  }
  /** Her 2 saniyede: mevsimi gelen canlılar yerleşir, ölenlerin yeri bir süre sonra dolar, uyuyanlar çekilir. */
  private populate() {
    const g = this.g;
    const S = g.sky;
    const s = S.cal.season;
    const winter = s > 2.9 || s < 0.1;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i]!;
      if (b.e.gone) {
        this.list.splice(i, 1);
        continue;
      }
      if (!b.e.alive) {
        this.list.splice(i, 1);
        if (!b.guest) this.due.set(`${b.zone}:${b.e.kind}`, g.time + g.rng.range(45, 90));
        continue;
      }
      if (
        !b.guest &&
        (winter || (!b.s.night && S.night > 0.75) || S.temp < 6) &&
        !this.seen(b.e.body.x, b.e.body.y, b.e.body.z, 160)
      )
        this.remove(b);
    }
    if (!this.on || winter || S.temp < 7) return;
    let left = 2;
    GROUNDS.forEach((G, z) => {
      for (const [k, n] of G.foes) {
        if (
          left <= 0 ||
          (!WILD[k]!.night && S.night > 0.6) ||
          this.alive(k, z) >= n ||
          g.time < (this.due.get(`${z}:${k}`) ?? 0)
        )
          continue;
        if (g.time < 4) {
          while (this.alive(k, z) < n && this.spawn(k, z));
        } else if (this.spawn(k, z)) left--;
      }
    });
    // gece peteğe tek tük mum güvesi girer
    if (g.clients.size && S.night > 0.7 && this.alive(Kind.moth) < 1 && g.time > (this.due.get('moth') ?? 0)) {
      this.due.set('moth', g.time + g.rng.range(120, 220));
      this.spawn(Kind.moth, 8, true);
    }
  }

  // ---- ortak davranış ----
  private face(e: Ent, x: number, y: number, z: number, k: number) {
    const b = e.body;
    const d = x * b.nx + y * b.ny + z * b.nz;
    x -= b.nx * d;
    y -= b.ny * d;
    z -= b.nz * d;
    const l = Math.hypot(x, y, z);
    if (l < 1e-3) return;
    b.hx += (x / l - b.hx) * k;
    b.hy += (y / l - b.hy) * k;
    b.hz += (z / l - b.hz) * k;
    const q = Math.hypot(b.hx, b.hy, b.hz) || 1;
    b.hx /= q;
    b.hy /= q;
    b.hz /= q;
  }
  /** Yüzeyde yürür; kalan uzaklığı döndürür. */
  private crawl(e: Ent, tx: number, ty: number, tz: number, v: number, dt: number): number {
    const b = e.body;
    const W = this.g.world;
    const st = MOVE[e.kind]!.stand;
    let x = tx - b.x;
    let y = ty - b.y;
    let z = tz - b.z;
    const D = Math.hypot(x, y, z);
    const n = x * b.nx + y * b.ny + z * b.nz;
    x -= b.nx * n;
    y -= b.ny * n;
    z -= b.nz * n;
    const l = Math.hypot(x, y, z);
    if (l < 0.05) {
      b.vx = b.vy = b.vz = 0;
      return D;
    }
    const s = Math.min(v * dt, l);
    b.vx = (x / l) * v;
    b.vy = (y / l) * v;
    b.vz = (z / l) * v;
    b.x += (x / l) * s;
    b.y += (y / l) * s;
    b.z += (z / l) * s;
    this.face(e, x, y, z, 1 - Math.exp(-9 * dt));
    const skip = e.kind === Kind.lizard || e.kind === Kind.mantis ? Surf.flower : -1;
    W.nearest(b.x, b.y, b.z, hit, skip);
    if (hit.d > st + 3) {
      const g = this.ground(b.x, b.z, st, 6);
      b.x = g[0]!;
      b.y += (g[1]! - b.y) * Math.min(1, dt * 12);
      W.nearest(b.x, b.y, b.z, hit, skip);
    } else {
      const er = hit.d - st;
      b.x -= hit.nx * er;
      b.y -= hit.ny * er;
      b.z -= hit.nz * er;
    }
    const m = 1 - Math.exp(-10 * dt);
    b.nx += (hit.nx - b.nx) * m;
    b.ny += (hit.ny - b.ny) * m;
    b.nz += (hit.nz - b.nz) * m;
    const q = Math.hypot(b.nx, b.ny, b.nz) || 1;
    b.nx /= q;
    b.ny /= q;
    b.nz /= q;
    b.tag = hit.tag;
    b.ref = hit.ref;
    return D;
  }
  /** Avı olabilecek canlı mı. Yengeç, karınca ve güve eşek arısına karışmaz. */
  private prey(b: Beast, o: Ent) {
    return (
      (o.isBee || (o.isHornet && b.s.hp > 60)) &&
      o.up &&
      o.body.mode !== Mode.held &&
      o.body.mode !== Mode.cell &&
      o.body.mode !== Mode.cling &&
      (b.e.kind === Kind.ant || o.inside < 0.3) &&
      !(o.bot && (o.bot.role === 'idle' || (b.e.id + o.id) % 3 !== 0))
    );
  }
  private look(b: Beast, ok: (o: Ent, d: number) => boolean): Ent | null {
    const p = b.e.body;
    let best: Ent | null = null;
    let bd = b.s.see * b.s.see;
    for (const o of this.g.ents) {
      if (!this.prey(b, o)) continue;
      let d = o.dist2(p);
      if (o.bot) d *= 2.2;
      if (d < bd && ok(o, Math.sqrt(d))) {
        bd = d;
        best = o;
      }
    }
    return best;
  }
  private aim(b: Beast, o: Ent) {
    b.st = 'aim';
    b.t = b.s.aim;
    b.target = o;
    b.e.setAct(Act.guard);
    o.client?.event({ t: 'aim', id: b.e.id, k: b.e.kind, s: b.s.aim });
  }
  /** Uyarı sürerken atılıp uzaklaşan da saldırıyı atlatmış sayılır. */
  private slip(b: Beast) {
    if (b.target && evading(b.target)) {
      dodged(this.g, b.target, b.e);
      b.target = null;
    } else this.lose(b);
  }
  private lose(b: Beast) {
    b.target?.client?.event({ t: 'unaim', id: b.e.id });
    b.target = null;
  }
  /** Vuruşun sonucu: atılışın başında dokunulmaz, değilse vurulan noktaya yakınlığa bakılır. */
  private land(b: Beast, r: number): boolean {
    const g = this.g;
    const o = b.target;
    if (!o?.up || o.gone) return false;
    const d = Math.hypot(o.body.x - b.px, o.body.y - b.py, o.body.z - b.pz);
    if (o.bot && g.rng.chance(0.5)) return false;
    if (evading(o) || d > r) {
      dodged(g, o, b.e);
      return false;
    }
    g.combat.hurt(o, b.s.dmg * (o.bot ? 0.6 : o.rookie ? 0.45 : 1) * (0.9 + 0.2 * g.rng.next()), b.e, b.s.key);
    if (o.up) {
      const x = o.body.x - b.e.body.x;
      const z = o.body.z - b.e.body.z;
      const l = Math.hypot(x, z) || 1;
      if (o.body.mode === Mode.walk && b.s.dmg > 20 && o.canFly) {
        o.body.mode = Mode.fly;
        o.body.nx = 0;
        o.body.ny = 1;
        o.body.nz = 0;
        o.body.air = 0;
      }
      if (o.body.mode === Mode.fly) {
        o.body.vx += (x / l) * 30;
        o.body.vz += (z / l) * 30;
        o.body.vy += 14;
      }
    }
    return true;
  }
  private point(b: Beast, lead: number) {
    const o = b.target!.body;
    b.px = o.x + o.vx * lead;
    b.py = o.y + o.vy * lead;
    b.pz = o.z + o.vz * lead;
  }

  // ---- ilerleme ----
  step(dt: number) {
    const g = this.g;
    if (g.tick % 60 === 7) this.populate();
    if (!g.clients.size) return;
    for (const b of [...this.list]) {
      const e = b.e;
      const p = e.body;
      if (e.gone || !e.alive) continue;
      if (!this.seen(p.x, p.y, p.z, AWAKE)) {
        p.vx = p.vy = p.vz = 0;
        if (b.target) this.lose(b);
        if (b.st !== 'rest' && b.st !== 'go' && b.st !== 'steal') {
          b.st = 'rest';
          e.setAct(Act.none);
        }
        continue;
      }
      b.cool = Math.max(0, b.cool - dt);
      b.t -= dt;
      b.mad = Math.max(0, b.mad - dt);
      if (b.target && (b.target.gone || !this.prey(b, b.target))) {
        this.lose(b);
        if (b.st === 'aim' || b.st === 'chase') {
          b.st = 'rest';
          e.setAct(Act.none);
        }
      }
      switch (e.kind) {
        case Kind.crab:
        case Kind.mantis:
          this.ambush(b, dt);
          break;
        case Kind.dragonfly:
          this.dragonfly(b, dt);
          break;
        case Kind.lizard:
          this.lizard(b, dt);
          break;
        case Kind.ant:
          this.ant(b, dt);
          break;
        case Kind.moth:
          this.moth(b, dt);
          break;
        default:
          this.grub(b, dt);
      }
    }
  }
  /** Çiçekte pusu: kıpırtısız bekler, yaklaşana kollarını açar, yakalar. */
  private ambush(b: Beast, dt: number) {
    const e = b.e;
    const p = e.body;
    const mantis = e.kind === Kind.mantis;
    const o = b.target;
    p.vx = p.vy = p.vz = 0;
    if (b.st === 'go') {
      // başka çiçeğe geçiş: peygamberdevesi kısa bir uçuşla, örümcek görünmeden
      const k = clamp(1 - b.t / Math.max(0.1, b.hot));
      const q = k * k * (3 - 2 * k);
      p.vx = (b.px - b.hx) / b.hot;
      p.vz = (b.pz - b.hz) / b.hot;
      p.x = b.hx + (b.px - b.hx) * q;
      p.z = b.hz + (b.pz - b.hz) * q;
      p.y = b.hy + (b.py - b.hy) * q + Math.sin(Math.PI * q) * 14;
      this.face(e, p.vx, 0, p.vz, 0.2);
      if (b.t <= 0) {
        const f = this.g.world.flowers[b.ref]!;
        Object.assign(p, { mode: Mode.walk, x: b.px, y: b.py, z: b.pz, nx: f.nx, ny: f.ny, nz: f.nz });
        b.hx = b.px;
        b.hy = b.py;
        b.hz = b.pz;
        b.st = 'rest';
        b.t = this.g.rng.range(30, 60);
        b.cool = 2;
        e.setAct(Act.none);
      }
      return;
    }
    if (b.st === 'aim' && o) {
      this.face(e, o.body.x - p.x, o.body.y - p.y, o.body.z - p.z, 1 - Math.exp(-8 * dt));
      if (Math.sqrt(o.dist2(p)) > b.s.reach * 1.7 + 1) {
        this.slip(b);
        b.st = 'rest';
        b.t = 4;
        b.cool = 1;
        e.setAct(Act.none);
        return;
      }
      if (b.t <= 0) {
        this.point(b, 0.05);
        b.st = 'strike';
        b.t = 0.16;
        e.setAct(Act.bite);
      }
      return;
    }
    if (b.st === 'strike') {
      if (b.t <= 0) {
        const near = Math.hypot(b.px - p.x, b.py - p.y - b.s.head, b.pz - p.z) < b.s.reach + 1.4;
        if (near) this.land(b, mantis ? 3.2 : 2);
        else if (b.target) dodged(this.g, b.target, e);
        b.target = null;
        b.st = 'back';
        b.t = 0.5;
        b.cool = b.s.cool * (b.mad > 0 ? 0.7 : 1);
      }
      return;
    }
    if (b.st === 'back') {
      if (b.t <= 0) {
        b.st = 'rest';
        b.t = this.g.rng.range(25, 50);
        e.setAct(Act.none);
      }
      return;
    }
    if (b.cool <= 0) {
      const t = this.look(
        b,
        (q, d) =>
          d < b.s.reach * (b.mad > 0 ? 1.35 : 1) + MOVE[q.kind]!.scale &&
          (mantis || q.body.mode === Mode.walk || Math.hypot(q.body.vx, q.body.vy, q.body.vz) < 26),
      );
      if (t) {
        this.aim(b, t);
        return;
      }
    }
    if (b.t <= 0) {
      b.t = 20;
      if (!this.g.world.open[this.g.world.flowers[b.ref]?.sp ?? 0]) {
        if (!this.seen(p.x, p.y, p.z, 60)) this.remove(b);
        return;
      }
      const L = blooms(this.g.world, b.zone).filter(
        (f) =>
          f.ny > 0.35 &&
          f.id !== b.ref &&
          (f.x - p.x) ** 2 + (f.z - p.z) ** 2 < (mantis ? 110 : 60) ** 2 &&
          (!mantis || f.y - this.g.world.height(f.x, f.z) > 5) &&
          !this.list.some((q) => q.ref === f.id),
      );
      if (!L.length || (!mantis && this.seen(p.x, p.y, p.z, 26))) return;
      const f = this.g.rng.pick(L);
      const st = MOVE[e.kind]!.stand;
      b.ref = f.id;
      b.px = f.x + f.nx * st;
      b.py = f.y + f.ny * st;
      b.pz = f.z + f.nz * st;
      if (mantis) {
        b.st = 'go';
        b.t = b.hot = Math.max(0.6, Math.hypot(b.px - p.x, b.pz - p.z) / 34);
        b.hx = p.x;
        b.hy = p.y;
        b.hz = p.z;
        p.mode = Mode.fly;
        p.nx = 0;
        p.ny = 1;
        p.nz = 0;
      } else {
        Object.assign(p, { x: b.px, y: b.py, z: b.pz, nx: f.nx, ny: f.ny, nz: f.nz });
        b.hx = b.px;
        b.hy = b.py;
        b.hz = b.pz;
        this.dye(b);
      }
    }
  }
  /** Yusufçuk: gölün kıyısını dolaşır, uçanı kovalar, yandan dalar ve uzaklaşır. */
  private dragonfly(b: Beast, dt: number) {
    const g = this.g;
    const e = b.e;
    const p = e.body;
    const W = g.world;
    const r = g.rng;
    const over = (o: Ent) =>
      o.body.mode === Mode.fly && (b.guest || Math.hypot(o.body.x - POND.x, o.body.z - POND.z) < 620);
    const steer = (tx: number, ty: number, tz: number, v: number, k: number) => {
      const x = tx - p.x;
      const y = ty - p.y;
      const z = tz - p.z;
      const l = Math.hypot(x, y, z) || 1;
      const q = 1 - Math.exp(-k * dt);
      p.vx += ((x / l) * v - p.vx) * q;
      p.vy += ((y / l) * v - p.vy) * q;
      p.vz += ((z / l) * v - p.vz) * q;
      return l;
    };
    let D = 0;
    if (b.st === 'strike') {
      if (b.t <= 0 || Math.hypot(b.px - p.x, b.py - p.y, b.pz - p.z) < 3) {
        const o = b.target;
        if (o && Math.sqrt(o.dist2(p)) < 13) {
          b.px = p.x + p.vx * 0.02;
          b.py = p.y;
          b.pz = p.z + p.vz * 0.02;
          this.land(b, b.s.reach);
        } else if (o) dodged(g, o, e);
        b.target = null;
        b.st = 'flee';
        b.t = 2.6;
        b.cool = b.s.cool;
        b.a = Math.atan2(p.vz, p.vx) + r.range(-0.5, 0.5);
        e.setAct(Act.none);
      } else {
        const l = Math.hypot(b.px - p.x, b.py - p.y, b.pz - p.z) || 1;
        const v = 170;
        p.vx = ((b.px - p.x) / l) * v;
        p.vy = ((b.py - p.y) / l) * v;
        p.vz = ((b.pz - p.z) / l) * v;
      }
    } else if ((b.st === 'chase' || b.st === 'aim') && b.target) {
      const o = b.target.body;
      const x = p.x - o.x;
      const z = p.z - o.z;
      const l = Math.hypot(x, z) || 1;
      D = steer(
        o.x + (x / l) * 20 + o.vx * 0.2,
        o.y + 7,
        o.z + (z / l) * 20 + o.vz * 0.2,
        b.st === 'aim' ? 88 : b.s.speed,
        4,
      );
      this.face(e, -x, 0, -z, 0.3);
      const d = Math.sqrt(b.target.dist2(p));
      if (b.st === 'aim') {
        if (d > 75 || !over(b.target)) {
          this.slip(b);
          b.st = 'flee';
          b.t = 2;
          b.cool = 3;
          e.setAct(Act.none);
        } else if (b.t <= 0) {
          this.point(b, 0.14);
          b.st = 'strike';
          b.t = 0.45;
          e.setAct(Act.bite);
        }
      } else if (!over(b.target) || b.t < 0) {
        this.lose(b);
        b.st = 'rest';
        b.cool = 6;
      } else if (d < 32) this.aim(b, b.target);
    } else {
      if (b.st === 'flee') {
        steer(p.x + Math.cos(b.a) * 60, p.y + 6, p.z + Math.sin(b.a) * 60, b.s.speed, 3);
        if (b.t <= 0) b.st = 'rest';
      } else {
        b.a += dt * 0.16;
        const R = 300 + 110 * Math.sin(b.a * 2.3 + e.id);
        const cx = b.guest ? b.hx : POND.x;
        const cz = b.guest ? b.hz : POND.z;
        const q = b.guest ? 0.35 : 1;
        const x = cx + Math.cos(b.a * (e.id & 1 ? 1 : -1)) * R * q;
        const z = cz + Math.sin(b.a * (e.id & 1 ? 1 : -1)) * R * q;
        steer(x, Math.max(W.height(x, z), POND.level) + 26 + 10 * Math.sin(b.a * 5), z, 46, 1.6);
        if (b.cool <= 0) {
          const t = this.look(b, (o) => over(o));
          if (t) {
            b.target = t;
            b.st = 'chase';
            b.t = 14;
            t.client?.event({ t: 'stalk', id: e.id, k: e.kind });
          }
        }
      }
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    W.nearest(p.x, p.y, p.z, hit, Surf.flower);
    if (hit.d < 2.2) {
      const m = 2.2 - hit.d;
      p.x += hit.nx * m;
      p.y += hit.ny * m;
      p.z += hit.nz * m;
    }
    p.y = Math.max(p.y, W.water(p.x, p.z) + 4);
    if (b.st !== 'aim' && b.st !== 'chase') this.face(e, p.vx, 0, p.vz, 1 - Math.exp(-7 * dt));
    void D;
    void FRESH;
  }
  /** Kertenkele: taşında güneşlenir, alçaktan geçene ya da konana atılır, canı yanınca çekilir. */
  private lizard(b: Beast, dt: number) {
    const e = b.e;
    const p = e.body;
    const o = b.target;
    const W = this.g.world;
    if (b.st === 'aim' && o) {
      this.face(e, o.body.x - p.x, 0, o.body.z - p.z, 1 - Math.exp(-7 * dt));
      const d = Math.sqrt(o.dist2(p));
      if (d > b.s.reach) this.crawl(e, o.body.x, p.y, o.body.z, b.s.speed * 0.5, dt);
      else p.vx = p.vy = p.vz = 0;
      if (d > b.s.see * 1.2 || o.body.y > p.y + 24 || (d > b.s.reach && evading(o))) {
        this.slip(b);
        b.st = 'back';
        b.t = 5;
        e.setAct(Act.none);
      } else if (b.t <= 0) {
        if (d > b.s.reach + 3) {
          b.t = 0.35;
          return;
        }
        this.point(b, 0.1);
        b.st = 'strike';
        b.t = 0.24;
        b.a = 0;
        e.setAct(Act.bite);
        b.hot = 0;
      }
      return;
    }
    if (b.st === 'strike') {
      const x = b.px - p.x;
      const y = b.py - p.y;
      const z = b.pz - p.z;
      const l = Math.hypot(x, y, z) || 1;
      const s = Math.min(l, 95 * dt);
      p.x += (x / l) * s;
      p.y += (y / l) * s;
      p.z += (z / l) * s;
      p.vx = (x / l) * 95;
      p.vy = (y / l) * 95;
      p.vz = (z / l) * 95;
      if (b.t <= 0 || l < 2) {
        this.land(b, 3.4);
        b.target = null;
        b.st = 'back';
        b.t = 7;
        b.cool = b.s.cool;
      }
      return;
    }
    if (b.st === 'back') {
      const g = this.ground(p.x, p.z, MOVE[e.kind]!.stand, 3);
      if (p.y > g[1]! + 0.3) {
        p.vy -= 200 * dt;
        p.y = Math.max(g[1]!, p.y + p.vy * dt);
        p.x += p.vx * 0.2 * dt;
        p.z += p.vz * 0.2 * dt;
        return;
      }
      if (e.act === Act.bite) e.setAct(Act.none);
      const d = this.crawl(e, b.hx, b.hy, b.hz, b.s.speed * (b.mad > 0 ? 1 : 0.4), dt);
      if (d < 3 || b.t <= 0) {
        b.st = 'rest';
        b.t = this.g.rng.range(12, 30);
      }
      return;
    }
    p.vx = p.vy = p.vz = 0;
    if (b.cool <= 0) {
      const t = this.look(b, (q, d) => d < 30 && q.body.y < p.y + 17 && q.body.y - W.height(q.body.x, q.body.z) < 26);
      if (t) {
        this.aim(b, t);
        return;
      }
    }
    if (b.t <= 0) {
      b.t = this.g.rng.range(10, 26);
      const a = this.g.rng.range(0, 6.28);
      this.face(e, Math.cos(a), 0, Math.sin(a), 0.7);
    }
  }
  /** Karınca: çam balının başında nöbet tutar; akında kovan ağzına tırmanıp bal taşır. */
  private ant(b: Beast, dt: number) {
    const g = this.g;
    const e = b.e;
    const p = e.body;
    const r = g.rng;
    const raid = b.guest;
    if (b.st === 'aim' && b.target) {
      const o = b.target;
      const d = Math.sqrt(o.dist2(p));
      this.crawl(e, o.body.x, o.body.y, o.body.z, d > 1.2 ? b.s.speed : 0.01, dt);
      if (d > b.s.see * 1.3) {
        this.lose(b);
        b.st = 'rest';
        b.t = 1;
        e.setAct(Act.none);
      } else if (b.t <= 0) {
        if (d < b.s.reach) {
          this.point(b, 0);
          this.land(b, 2.4);
          e.setAct(Act.bite, 0.3);
          b.cool = b.s.cool;
        } else this.lose(b);
        b.target = null;
        b.st = 'rest';
        b.t = r.range(0.4, 1.2);
      }
      return;
    }
    if (b.cool <= 0) {
      const t = this.look(b, (o, d) => o.body.mode === Mode.walk && d < b.s.see);
      if (t) {
        this.aim(b, t);
        return;
      }
    }
    if (raid) {
      const q = g.world.gate(1);
      const d = this.crawl(e, q[0] + Math.sin(e.id * 1.7) * 3.4, q[1] - 3.9, q[2] - 5, b.s.speed * 0.9, dt);
      if (d < 6) {
        if (b.st !== 'steal') {
          b.st = 'steal';
          b.t = 3;
        }
        if (b.t <= 0) {
          b.t = 3;
          b.hot += g.colony.eat(4);
          e.setAct(Act.carry, 1);
          g.events.stolen(4);
        }
      }
      return;
    }
    if (b.t <= 0) {
      b.t = r.range(1.5, 5);
      const D = dewSpots(g.world);
      const n = D.reduce(
        (k, q, i) =>
          Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < Math.hypot(D[k]!.x - p.x, D[k]!.y - p.y, D[k]!.z - p.z) ? i : k,
        0,
      );
      const q = D[n]!;
      b.px = q.x + r.range(-5, 5);
      b.py = q.y + r.range(-7, 7);
      b.pz = q.z + r.range(-5, 5);
    }
    this.crawl(e, b.px, b.py, b.pz, 3, dt);
  }
  /** Mum güvesi: petekte dolaşır, dokunduğu hücreyi ağla kirletir. */
  private moth(b: Beast, dt: number) {
    const g = this.g;
    const e = b.e;
    const p = e.body;
    const C = g.colony;
    b.a += dt;
    if (b.a > 130 || g.sky.night < 0.2) {
      if (!this.seen(p.x, p.y, p.z, 12) || b.a > 170) this.remove(b);
      return;
    }
    const i = b.ref;
    if (i < 0 || b.t <= 0 || b.st === 'rest') {
      const c = g.world.cellAt(
        p.ref >= 0 ? p.ref : Math.round((p.x - HIVE.x) / 21) + 1,
        p.nx,
        p.y + g.rng.range(-11, 11),
        p.z + g.rng.range(-11, 11),
      );
      if (c >= 0) {
        b.ref = c;
        b.st = 'go';
        b.t = 14;
      }
      return;
    }
    const c = g.world.cell(i);
    const d = this.crawl(e, c[0]! + c[3]! * MOVE[e.kind]!.stand, c[1]!, c[2]!, b.s.speed * (b.mad > 0 ? 2.2 : 0.8), dt);
    if (d < 0.7) {
      p.vx = p.vy = p.vz = 0;
      if (e.act !== Act.clean) e.setAct(Act.clean, 3);
      if ((b.hot += dt) > 3) {
        b.hot = 0;
        b.st = 'rest';
        e.setAct(Act.none);
        const t = C.type(i);
        if (t === Cell.clean || t === Cell.pollen || t === Cell.nectar || t === Cell.honey) C.set(i, Cell.dirty, 0);
      }
    }
  }
  /** Tırtıl: ağır ağır gezinir. */
  private grub(b: Beast, dt: number) {
    const e = b.e;
    const p = e.body;
    const r = this.g.rng;
    if (b.t <= 0) {
      b.t = r.range(4, 14);
      if (r.chance(0.4)) {
        b.st = 'rest';
        p.vx = p.vy = p.vz = 0;
      } else {
        b.st = 'go';
        b.px = b.hx + r.range(-3, 3);
        b.pz = b.hz + r.range(-3, 3);
        b.py = p.y;
      }
    }
    if (b.st === 'go' && this.crawl(e, b.px, p.y, b.pz, b.s.speed * (b.mad > 0 ? 2.5 : 1), dt) < 0.4) b.st = 'rest';
  }
  /** Vurulan canlı: öfkelenir ya da kaçar. */
  onHurt(e: Ent, by: Ent | null) {
    const b = this.of(e);
    if (!b) return;
    b.mad = 8;
    if (e.kind === Kind.dragonfly && b.st !== 'strike') {
      this.lose(b);
      b.st = 'flee';
      b.t = 2.2;
      b.a = this.g.rng.range(0, 6.28);
    } else if (e.kind === Kind.lizard && e.hp < b.s.hp * 0.45 && b.st !== 'back') {
      this.lose(b);
      b.st = 'back';
      b.t = 9;
      b.cool = 12;
      e.setAct(Act.none);
    } else if (e.kind === Kind.ant && by) b.cool = Math.min(b.cool, 0.3);
    else if (e.kind === Kind.moth) {
      b.st = 'rest';
      b.hot = 0;
    }
  }
}
/** Atılışın ilk anları: hiçbir saldırı tutmaz. */
export const evading = (o: Ent) => o.body.dash > 0 && o.dash > 0 && o.body.dash > o.dash - DASH.safe;
/** Boşa giden saldırı: kısa bir karşı vuruş fırsatı ve sayaç. */
export function dodged(g: Game, o: Ent, by: Ent) {
  if (o.bot) return;
  o.riposte = g.time + 2.4;
  o.client?.event({ t: 'dodge', id: by.id, k: by.kind });
  g.count(o, 'dodge', 1);
  g.gain(o, 'guard', 1.5);
  g.events.did(o, 'dodge', by.kind, 1);
}
