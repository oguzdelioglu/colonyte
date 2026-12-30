// Botlar oyuncularla aynı girdi arayüzünü kullanır: düşünür, yalnızca yön ve düğme üretir.
// Roller: tarlacı, bakıcı, temizlikçi, mumcu, bekçi, kraliçe ve eşek arısı.

import { Act, Hint, Mode } from '../shared/actions.ts';
import { Cell, cSide } from '../shared/comb.ts';
import { BALL, Btn } from '../shared/constants.ts';
import { CELLS_PER_SIDE, COMB, COMB_BOTTOM, FLOWERS, HIVE, Hit, NEST, Surf } from '../shared/world.ts';
import type { Ent, Site } from './ent.ts';
import type { Game } from './game.ts';

export type Role =
  'forager' | 'nurse' | 'cleaner' | 'builder' | 'guard' | 'queen' | 'hornet' | 'homing' | /** test: durur */ 'idle';
const ahead = new Hit();
const cc: number[] = [];
const LANE = [-30, -10.5, -10.5, 10.5, 10.5, 30];
export class Brain {
  g: Game;
  e: Ent;
  role: Role;
  state = 'start';
  target = -1;
  timer = 0;
  visits = 0;
  focus: { hint: number; cell: number } | null = null;
  social = false;
  side = 2;
  tip: Site | null = null;
  prey: Ent | null = null; /** yeni doğan oyuncu: yanına gidip besler */
  greet: Ent | null = null; /** kurtarmaya gittiği yaralı oyuncu */
  help: Ent | null = null;
  private helpT = 0;
  private lag = 0; /** eşek arısı: oyuncuyu ısırınca geri açıldığı süre */
  private pass = 0;
  private hold = 0;
  private holdFor: Ent | null = null;
  private stuck = 0;
  private lx = 0;
  private ly = 0;
  private lz = 0;
  private tries = 0;
  private beat = 0; /** konulacak nokta (bir kez seçilir) */
  private spot: [number, number] | null = null;
  private dive = 0; /** eşek arısının avlağı ve orada kalma süresi */
  private lair = [0, 100, -400];
  private until = 0;
  constructor(g: Game, e: Ent, role: Role = 'forager') {
    this.g = g;
    this.e = e;
    this.role = role;
    this.side = role === 'queen' ? 2 : g.rng.pick([1, 2, 2, 2, 3, 3, 3, 4]);
  }

  // ---- hareket ----
  /** Engellerden kaçınarak noktaya uçar; uzaklığı döndürür. */
  fly(tx: number, ty: number, tz: number, top = 1, avoid = true, near = 14): number {
    const b = this.e.body;
    const i = this.e.input;
    const W = this.g.world;
    let dx = tx - b.x;
    let dy = ty - b.y;
    let dz = tz - b.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    const h = Math.hypot(dx, dz);
    if (avoid && h > 70) {
      const want = Math.max(W.height(b.x + (dx / h) * 40, b.z + (dz / h) * 40) + 48, ty);
      dy = (want - b.y) * 2;
    }
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const k = Math.min(1, Math.max(0.12, d / near)) * top;
    dx = (dx / l) * k;
    dy = (dy / l) * k;
    dz = (dz / l) * k;
    if (avoid) {
      const v = Math.hypot(b.vx, b.vy, b.vz);
      const L = Math.min(26, Math.max(4, v * 0.5));
      const q = v > 1 ? L / v : 0;
      W.nearest(b.x + b.vx * q, b.y + b.vy * q, b.z + b.vz * q, ahead);
      const R = 9;
      if (ahead.d < R && d > 12) {
        const s = ((R - ahead.d) / R) * 1.7;
        const vn = dx * ahead.nx + dy * ahead.ny + dz * ahead.nz;
        dx += ahead.nx * (s - Math.min(0, vn));
        dy += ahead.ny * (s - Math.min(0, vn)) + 0.25 * s;
        dz += ahead.nz * (s - Math.min(0, vn));
      }
    }
    i.wx = dx;
    i.wy = dy;
    i.wz = dz;
    if (h > 0.5) i.yaw = Math.atan2(-dx, -dz);
    i.pitch = 0;
    i.btn = 0;
    return d;
  }
  stop() {
    const i = this.e.input;
    i.wx = i.wy = i.wz = 0;
    i.btn = 0;
  }
  private rise() {
    this.stop();
    this.e.input.btn = Btn.up;
    this.e.input.wy = 0.5;
  }
  private get home() {
    const b = this.e.body;
    if (
      this.e.isHornet ||
      Math.abs(b.x - HIVE.x) > 45 ||
      Math.abs(b.z - HIVE.z) > 72 ||
      Math.abs(b.y - this.g.world.hiveY) > 45
    )
      return false;
    return this.e.inside > 0.3 || (Math.abs(b.x - HIVE.x) < 6 && Math.abs(b.y - this.g.world.hiveY - HIVE.mouthY) < 6);
  }
  /** Peteğin istenen yüzüne iner. İnince true. */
  private toComb(side: number, y0: number, z0: number, wide = 10): boolean {
    this.spot ??= [y0 + this.g.rng.range(-wide, wide) * 0.8, z0 + this.g.rng.range(-wide, wide)];
    const [y, z] = this.spot;
    const b = this.e.body;
    const i = this.e.input;
    const W = this.g.world;
    const k = side >> 1;
    const sg = side & 1 ? 1 : -1;
    const lane = HIVE.x + LANE[side]!;
    const dz = b.z - HIVE.z;
    const gy = W.hiveY + HIVE.mouthY;
    if (b.mode === Mode.walk) {
      if (b.tag === Surf.comb && b.ref === k && b.nx * sg > 0.5) {
        this.spot = null;
        this.dive = 0;
        return true;
      }
      this.dive = 0;
      this.rise();
      return false;
    }
    if (this.dive > 0) {
      this.dive -= 0.133;
      i.wx = -sg;
      i.wy = i.wz = 0;
      i.btn = Btn.use;
      return false;
    } // yüze dalış başladıysa bitir
    if (dz > 31 || this.e.inside < 0.3) {
      const off = Math.hypot(b.x - HIVE.x, b.y - gy);
      const wall = off > 4 && this.e.inside < 0.6;
      if (wall || (dz > 68 && (off > 2.6 || dz > 90))) {
        const far = Math.hypot(b.x - HIVE.x, dz - 80) > 40;
        this.fly(HIVE.x, gy, HIVE.z + (off > 2.6 ? 84 : 60), 1, far, far ? 14 : 4);
        if (wall && !far && Math.hypot(b.x - HIVE.x, dz) < 76) {
          this.e.input.wx = (b.x - HIVE.x) * 0.004;
          this.e.input.wy = 0;
          this.e.input.wz = 1;
        }
      } else this.fly(HIVE.x, gy, HIVE.z + 24, 1, false, 4);
    } else if (Math.abs(b.x - lane) > 2.6) {
      if (dz < 20.5) this.fly(b.x, b.y, HIVE.z + 26, 1, false, 3);
      else this.fly(lane, Math.min(W.hiveY + 28, Math.max(W.hiveY - 20, y)), HIVE.z + 25, 1, false, 3);
    } else if (this.fly(lane, y, z, 1, false, 4) < 4 || Math.abs(b.y - y) + Math.abs(b.z - z) < 4) {
      i.wx = -sg;
      i.wy = i.wz = 0;
      i.btn = Btn.use;
      this.dive = 2.2;
    }
    return false;
  }
  /** Kovandan çıkar; dışarıdaysa true. */
  private outside(): boolean {
    const b = this.e.body;
    const dz = b.z - HIVE.z;
    const gy = this.g.world.hiveY + HIVE.mouthY;
    if (!this.home || dz > 88) return true;
    if (b.mode === Mode.walk) {
      this.rise();
      return false;
    }
    if (dz < 31 && Math.hypot(b.x - HIVE.x, b.y - gy) > 2.2) {
      if (dz < 20.5) this.fly(b.x, b.y, HIVE.z + 26, 1, false, 3);
      else this.fly(HIVE.x, gy, HIVE.z + 26, 1, false, 3);
    } else this.fly(HIVE.x, gy, HIVE.z + 130, 1, false, 4);
    return false;
  }
  /** Petek üzerinde hücreye yürür; uzaklığı döndürür. */
  private crawl(cell: number): number {
    const c = this.g.world.cell(cell, cc);
    const b = this.e.body;
    const i = this.e.input;
    const y = c[1]! - b.y - b.hy * 0.5;
    const z = c[2]! - b.z - b.hz * 0.5;
    const d = Math.hypot(y, z) || 1e-6;
    const k = d > 2.5 ? 1 : 0.55;
    i.btn = 0;
    i.wx = 0;
    i.wy = (y / d) * k;
    i.wz = (z / d) * k;
    if (d < 0.25) i.wy = i.wz = 0;
    return d;
  }
  /** Aynı yüzde türün uygun hücresi. */
  private find(t: number, score: (i: number) => number = () => 0, tries = 60): number {
    const b = this.e.body;
    const W = this.g.world;
    const lo = this.side * CELLS_PER_SIDE;
    return this.g.colony.pick(t, tries, (i) => {
      if (i < lo || i >= lo + CELLS_PER_SIDE) return -1e9;
      const c = W.cell(i, cc);
      return score(i) - Math.hypot(c[1]! - b.y, c[2]! - b.z) * 0.35;
    });
  }
  /** İstenen işi sürdürür: hücreyi bul, yürü, E'ye basılı tut. İş kalmadıysa false. */
  private job(hint: number, type: number, score?: (i: number) => number): boolean {
    const C = this.g.colony;
    const e = this.e;
    if (!this.focus || this.focus.hint !== hint) {
      this.focus = { hint, cell: -1 };
      this.target = -1;
    }
    if (this.target < 0 || C.type(this.target) !== type || cSide(this.target) !== this.side) {
      this.target = this.find(type, score);
      this.tries = 0;
      if (this.target < 0) return false;
      this.focus.cell = this.target;
    }
    const d = this.crawl(this.target);
    if (e.hint === hint && d < 1.5) {
      this.stop();
      e.input.btn = Btn.use;
    } else if (d < 0.5 && ++this.tries > 6) {
      this.target = -1;
      this.tries = 0;
    }
    return true;
  }
  /** Konuşan arıya döner ve bekler (besin verirken). */
  pause(sec: number, o: Ent) {
    this.hold = sec;
    this.holdFor = o;
  }
  /** Dans izleme görevindeki oyuncu için: bildiği ya da seçtiği iyi bir çiçek yerini anlatır. */
  perform() {
    const { g, e } = this;
    if (!e.site) {
      const L = g.world.flowers.filter(
        (f) => g.world.open[f.sp] && FLOWERS[f.sp]!.nectar > 0 && g.flora.nectar[f.id]! > 0.5,
      );
      if (!L.length) return;
      const f = g.rng.pick(L);
      e.site = { x: f.x, z: f.z, sp: f.sp, q: 5 };
    }
    this.state = 'dance';
    this.timer = 24;
    this.focus = null;
  }
  /** Yaralı oyuncunun çağrısına gider. Hemen değil: önce yakındaki gerçek oyunculara fırsat kalır. */
  rescue(o: Ent) {
    this.help = o;
    this.helpT = 52;
    this.lag = this.g.rng.range(3, 8);
  }
  onHurt(by: Ent | null) {
    if (by?.isHornet && this.role !== 'queen' && this.role !== 'hornet') {
      if (this.role === 'guard' || this.g.rng.chance(0.25)) {
        this.prey = by;
        this.state = 'defend';
      } else if (this.e.inside < 0.4) this.state = 'flee';
      this.timer = 9;
    }
  }

  think(dt: number) {
    const { g, e } = this;
    const b = e.body;
    const r = g.rng;
    this.timer -= dt;
    this.beat++;
    if (
      b.mode === Mode.dead ||
      b.mode === Mode.down ||
      b.mode === Mode.cling ||
      b.mode === Mode.held ||
      b.mode === Mode.cell
    ) {
      this.stop();
      const h = e.cling;
      if (
        b.mode === Mode.cling &&
        h &&
        (!h.up || h.gone || e.energy < 14 || h.dist2({ x: HIVE.x, y: b.y, z: HIVE.z }) > 640 * 640)
      )
        e.input.btn = Btn.up;
      if (b.mode === Mode.cell) e.input.btn = Btn.use;
      return;
    }
    if (this.hold > 0) {
      this.hold -= dt;
      this.stop();
      const o = this.holdFor;
      if (o && b.mode === Mode.walk) {
        const x = o.body.x - b.x;
        const y = o.body.y - b.y;
        const z = o.body.z - b.z;
        const l = Math.hypot(x, y, z) || 1;
        if (l > 1.3) {
          e.input.wx = (x / l) * 0.16;
          e.input.wy = (y / l) * 0.16;
          e.input.wz = (z / l) * 0.16;
        } else if (l > 0.2) {
          const q = Math.min(1, dt * 9);
          b.hx += (x / l - b.hx) * q;
          b.hy += (y / l - b.hy) * q;
          b.hz += (z / l - b.hz) * q;
        } /* iç içe geçmeden yüzünü döner */
      }
      if (this.hold <= 0 && e.act === Act.feed) e.setAct(Act.none);
      return;
    }
    const mv = Math.abs(b.x - this.lx) + Math.abs(b.y - this.ly) + Math.abs(b.z - this.lz);
    this.stuck = mv > 0.25 || e.hint || e.act ? 0 : this.stuck + dt;
    if (mv > 0.25) {
      this.lx = b.x;
      this.ly = b.y;
      this.lz = b.z;
    }
    if (this.stuck > 9 && this.role !== 'queen') {
      this.stuck = 0;
      this.target = -1;
      this.focus = null;
      if (b.mode === Mode.walk) {
        this.rise();
        return;
      }
      if (this.home) {
        b.x = HIVE.x + LANE[this.side]!;
        b.y = g.world.hiveY;
        b.z = HIVE.z + 25;
        b.vx = b.vy = b.vz = 0;
      } else this.state = 'start';
    }
    if (this.role === 'idle') {
      this.stop();
      return;
    }
    if (this.role === 'homing' && e.isHornet) {
      if (this.state !== 'nest') this.state = 'home';
      this.hornet(dt);
      return;
    }
    if (this.role === 'hornet') {
      this.hornet(dt);
      return;
    }
    if (this.role === 'queen') {
      this.queen(dt);
      return;
    }
    if (this.greet) {
      if (this.welcome(this.greet)) return;
      this.greet = null;
    }
    // tehlike
    if (this.state !== 'defend' && this.state !== 'flee' && this.beat % 4 === 0) {
      const a = g.combat.nearestAlarm(b.x, b.y, b.z, this.role === 'guard' ? 420 : 130);
      if (
        a &&
        (this.role === 'guard' || ((e.id * 7 + Math.floor(a.t)) % 10 < 5 && e.energy > 40)) &&
        e.hp > 45 &&
        e.inside < 0.9 + (this.role === 'guard' ? 1 : 0)
      ) {
        const h = this.hornetNear(a.x, a.y, a.z, 160);
        if (h) {
          this.prey = h;
          this.state = 'defend';
          this.timer = 24;
        }
      } else if (e.inside < 0.3 && this.role !== 'guard') {
        const h = this.hornetNear(b.x, b.y, b.z, 26);
        if (h && h.clingers.size < 3) {
          this.state = 'flee';
          this.timer = 6;
        }
      }
    }
    if (this.state === 'defend') {
      this.defend();
      return;
    }
    if (this.state === 'flee') {
      this.flee();
      return;
    }
    if (this.help && (this.lag -= dt) <= 0) {
      this.helpT -= dt;
      if (!this.social) {
        this.social = true;
        this.focus = null;
        if (e.act === Act.sleep || e.act === Act.fan) e.setAct(Act.none);
      }
      if (this.helpT > 0 && this.aid(this.help)) return;
      this.help = null;
      this.social = false;
      this.state = 'start';
      this.focus = null;
      this.target = -1;
    }
    if (this.role === 'homing') {
      if (this.toComb(this.side, g.world.hiveY + 4, HIVE.z)) this.stop();
      return;
    }
    const S = g.sky;
    const winter = S.cal.season >= 2.96 || S.cal.season < 0.03;
    const bad = S.night > 0.7 || S.rain > 0.3 || S.temp < 11 || winter;
    if (e.energy < 34 && this.state !== 'eat' && this.home && b.mode === Mode.walk && b.tag === Surf.comb) {
      this.state = 'eat';
      this.timer = 25;
      this.focus = null;
    }
    if (this.state === 'eat') {
      if (!this.job(Hint.eat, Cell.honey) && !this.job(Hint.eat, Cell.nectar)) this.wander();
      if (e.energy > 92 || this.timer < 0 || b.tag !== Surf.comb) {
        this.state = 'start';
        this.focus = null;
      }
      return;
    }
    if (this.role === 'forager') this.forager(dt, bad);
    else if (this.role === 'guard') this.guard(bad);
    else this.indoor(dt, winter);
    void r;
  }
  /** Yeni doğan oyuncuya yürür, yanında durur; karnı doyunca işine döner. */
  private welcome(o: Ent): boolean {
    const b = this.e.body;
    if (
      o.gone ||
      !o.client ||
      !o.up ||
      o.energy > 88 ||
      b.tag !== Surf.comb ||
      b.mode !== Mode.walk ||
      o.inside < 0.5 ||
      (o.body.mode !== Mode.cell && (o.body.tag !== Surf.comb || o.body.nx * b.nx < 0.5))
    )
      return false;
    const cradle = o.body.mode === Mode.cell;
    const i = this.e.input;
    let y = o.body.y - b.y;
    let z = o.body.z - b.z;
    let d = Math.hypot(y, z) || 1;
    let k = d > 2.1 ? Math.min(1, (d - 1.6) * 0.5) : 0.12;
    i.btn = 0;
    i.wx = 0;
    if (cradle) {
      const face = (b.hy * y + b.hz * z) / d;
      const ty = y - 3.1;
      const tz = z + 1.1;
      const e = Math.hypot(ty, tz);
      if (e > 0.9) {
        y = ty;
        z = tz;
        d = e;
        k = Math.min(1, e * 0.4);
      } else k = face > 0.93 ? 0 : 0.1;
    } // yavru çıkana dek yüzünü kapatmadan bekler
    i.wy = (y / d) * k;
    i.wz = (z / d) * k;
    return true;
  }
  /** Yaralının yanına iner, ağızdan besleyip hayata döndürür. İş bittiyse ya da yetişemezse false. */
  private aid(o: Ent): boolean {
    const e = this.e;
    const b = e.body;
    const i = e.input;
    const t = o.body;
    if (o.gone || !o.alive || o.hp > 0 || o.holder || e.hp < 25 || e.energy < 8) return false;
    const x = t.x - b.x;
    const y = t.y - b.y;
    const z = t.z - b.z;
    const d = Math.hypot(x, y, z) || 1;
    const comb = b.tag === Surf.comb && t.tag === Surf.comb && b.ref === t.ref && b.nx * t.nx > 0.5;
    if (b.mode === Mode.walk) {
      this.stop();
      if (e.hint === Hint.rescue && e.hintRef === o.id) {
        i.btn = Btn.use;
        return true;
      }
      if (comb || (o.inside < 0.5 && d < 7 && this.stuck < 1.2)) {
        i.wx = x / d;
        i.wy = y / d;
        i.wz = z / d;
        return true;
      }
      if (o.inside > 0.5) return false;
      this.rise();
      return true;
    }
    if (o.inside > 0.5) return false;
    if (!this.outside()) return true;
    const D = this.fly(t.x, t.y + (d > 9 ? 5 : 1), t.z, 1, d > 40, 9);
    i.btn = D > 45 && e.energy > 30 ? Btn.sprint : d < 4.5 ? Btn.use : 0;
    return true;
  }
  private hornetNear(x: number, y: number, z: number, R: number): Ent | null {
    let best: Ent | null = null;
    let bd = R * R;
    for (const o of this.g.ents)
      if (o.isHornet && o.up && o.inside < 0.5 + (this.home ? 1 : 0)) {
        const d = o.dist2({ x, y, z });
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
    return best;
  }
  private wander() {
    const r = this.g.rng;
    const i = this.e.input;
    if (r.chance(0.12)) {
      const a = r.range(0, 6.28);
      i.wy = Math.cos(a) * 0.35;
      i.wz = Math.sin(a) * 0.35;
      i.wx = 0;
    } else if (r.chance(0.2)) this.stop();
    i.btn = 0;
    const b = this.e.body;
    const y = b.y - this.g.world.hiveY;
    if (y > 33) i.wy = -0.4;
    if (y < COMB_BOTTOM + 3) i.wy = 0.4;
    if (Math.abs(b.z - HIVE.z) > 15) i.wz = -Math.sign(b.z - HIVE.z) * 0.4;
  }
  private flee() {
    const e = this.e;
    const h = this.hornetNear(e.body.x, e.body.y, e.body.z, 60);
    if (this.timer < 0 || e.inside > 0.6 || !h) {
      this.state = 'start';
      return;
    }
    if (e.body.mode === Mode.walk) {
      this.rise();
      return;
    }
    const p = this.g.world.gate(20);
    this.fly(p[0], p[1], p[2], 1);
    e.input.btn |= Btn.sprint;
  }
  /** Topa katıl: eşek arısına yapış ve titre. */
  private defend() {
    const { e, prey: h, g } = this;
    const b = e.body;
    if (
      !h ||
      h.gone ||
      !h.up ||
      this.timer < 0 ||
      e.hp < 22 ||
      h.clingers.size >= BALL.max ||
      h.dist2({ x: HIVE.x, y: g.world.hiveY, z: HIVE.z + 60 }) > 620 * 620
    ) {
      this.state = 'start';
      this.prey = null;
      this.timer = 0;
      return;
    }
    if (b.mode === Mode.walk) {
      if (h.dist2(b) < 9) {
        e.input.btn = Btn.guard;
        return;
      }
      if (this.home && b.tag === Surf.comb) {
        this.outside();
        return;
      }
      this.rise();
      return;
    }
    if (this.home && b.z < HIVE.z + 62) {
      this.outside();
      return;
    }
    const t = h.body;
    const d = this.fly(t.x + t.vx * 0.12, t.y + t.vy * 0.12, t.z + t.vz * 0.12, 1, h.dist2(b) > 900);
    e.input.btn = (d > 9 ? Btn.sprint : 0) | (d < 3.4 ? Btn.guard : 0);
    if (d < 3.4) {
      const x = t.x - b.x;
      const y = t.y - b.y;
      const z = t.z - b.z;
      e.input.wx = x / d;
      e.input.wy = y / d;
      e.input.wz = z / d;
    }
  }

  // ---- tarlacı ----
  private forager(dt: number, bad: boolean) {
    const { g, e } = this;
    const b = e.body;
    const W = g.world;
    const r = g.rng;
    const S = g.sky;
    switch (this.state) {
      case 'start':
        this.focus = null;
        this.state =
          this.home && b.z < HIVE.z + 60
            ? bad
              ? 'rest'
              : e.nectar > 0.1 || e.pollen > 0.1
                ? 'store'
                : 'leave'
            : e.nectar > 0.8 || bad
              ? 'home'
              : 'seek';
        this.timer = 20;
        break;
      case 'seek': {
        const s = S.cal.season;
        const C = g.colony;
        if (bad) {
          this.state = 'home';
          break;
        }
        let best = -1;
        let bd = 1e9;
        const tp = this.tip;
        for (let k = 0; k < 26; k++) {
          const f = W.flowers[r.int(W.flowers.length)]!;
          if (!W.open[f.sp] || g.flora.nectar[f.id]! + g.flora.pollen[f.id]! * (C.pollen < 3000 ? 1 : 0.4) < 0.5)
            continue;
          let d = Math.hypot(f.x - b.x, f.z - b.z) * r.range(0.6, 1.4) + Math.hypot(f.x - HIVE.x, f.z - HIVE.z) * 0.3;
          if (tp) d = Math.hypot(f.x - tp.x, f.z - tp.z) * r.range(0.7, 1.3) + (f.sp === tp.sp ? 0 : 200);
          if (d < bd) {
            bd = d;
            best = f.id;
          }
        }
        this.target = best;
        if (tp && this.visits > 6) this.tip = null;
        this.state = best < 0 ? 'home' : 'go';
        this.timer = 40;
        void s;
        break;
      }
      case 'go': {
        const f = W.flowers[this.target];
        if (!f) {
          this.state = 'seek';
          break;
        }
        if (e.energy < 32 && e.nectar < 0.1) {
          this.state = 'home';
          break;
        }
        if (b.mode === Mode.walk) {
          if (b.tag === Surf.flower) {
            this.state = 'sip';
            this.timer = r.range(6, 12);
            this.stop();
            break;
          }
          this.rise();
          break;
        }
        const d = this.fly(f.x + f.nx * 3, f.y + f.ny * 3 + 1, f.z + f.nz * 3);
        if (d < 6) e.input.btn = Btn.use;
        if (this.timer < 0) this.state = 'seek';
        break;
      }
      case 'sip': {
        this.stop();
        e.input.btn = Btn.use;
        if (e.hint === 0) this.timer -= dt * 4;
        if (r.chance(0.08)) {
          const a = r.range(0, 6.28);
          e.input.wx = Math.cos(a) * 0.5;
          e.input.wz = Math.sin(a) * 0.5;
        }
        if (this.timer < 0) {
          this.visits++;
          this.state = (e.nectar > 0.85 && e.pollen > 0.3) || this.visits % 14 === 0 || bad ? 'home' : 'seek';
          e.input.btn = Btn.up;
          e.input.wy = 1;
        }
        break;
      }
      case 'home':
        if (this.toComb(this.side, W.hiveY + 13, HIVE.z + 2)) {
          this.state = 'store';
          this.timer = 45;
          this.focus = null;
        }
        break;
      case 'store': {
        if (b.tag !== Surf.comb) {
          this.state = this.home ? 'home' : 'start';
          break;
        }
        const C = g.colony;
        const near = (i: number) => (C.level(i) < 15 ? 3 : -1e9);
        let ok = false;
        if (e.nectar > 0.03)
          ok =
            this.job(Hint.storeNectar, Cell.nectar, near) ||
            this.job(Hint.storeNectar, Cell.clean, (i) => C.zone[i]! * 4);
        else if (e.pollen > 0.05)
          ok =
            this.job(Hint.storePollen, Cell.pollen, near) ||
            this.job(Hint.storePollen, Cell.clean, (i) => -Math.abs(C.zone[i]! - 0.85) * 6);
        if (!ok || this.timer < 0) {
          this.focus = null;
          if (e.energy < 85) {
            this.state = 'eat';
            this.timer = 20;
            break;
          }
          this.state = e.site && e.site.q > 2.5 && !bad && r.chance(0.4) ? 'dance' : bad ? 'rest' : 'leave';
          this.timer = 24;
        }
        break;
      }
      case 'dance': {
        if (b.mode === Mode.dance) {
          this.stop();
          if (this.timer < 0) e.input.btn = Btn.dance;
          break;
        }
        if (this.timer < 0 || b.tag !== Surf.comb) {
          this.state = 'leave';
          e.site = null;
          break;
        }
        const y = W.hiveY + 6 + (e.id % 5) * 2 - b.y;
        const z = HIVE.z + 5 - (e.id % 3) * 4 - b.z;
        const d = Math.hypot(y, z) || 1;
        if (d > 1.2) {
          e.input.btn = 0;
          e.input.wx = 0;
          e.input.wy = y / d;
          e.input.wz = z / d;
        } else {
          this.stop();
          if (this.beat % 2) e.input.btn = Btn.dance;
          this.timer = Math.min(this.timer, 16);
        }
        break;
      }
      case 'rest': {
        if (b.tag !== Surf.comb || b.mode !== Mode.walk) {
          this.toComb(this.side, W.hiveY + 8, HIVE.z + (e.id % 9) - 4);
          break;
        }
        this.sleepOrShiver(dt);
        if (this.timer < 0) {
          this.timer = r.range(8, 20);
          if (!bad) {
            this.state = e.nectar > 0.1 ? 'store' : 'leave';
            if (e.act === Act.sleep) e.setAct(Act.none);
          }
        }
        break;
      }
      case 'leave':
        this.focus = null;
        if (this.outside()) {
          this.state = 'seek';
          this.visits = 0;
        } else if (this.timer < -20) {
          this.timer = 0;
          b.x = HIVE.x;
          b.y = W.hiveY + HIVE.mouthY;
          b.z = HIVE.z + 90;
          b.mode = Mode.fly;
        }
        break;
      default:
        this.state = 'start';
    }
  }
  /** Gece uyur, kışın salkımda titrer. */
  private sleepOrShiver(dt: number) {
    const { g, e } = this;
    const b = e.body;
    const winter = g.sky.temp < 12;
    if (winter) {
      const y = g.world.hiveY + 8 - b.y;
      const z = HIVE.z - b.z;
      const d = Math.hypot(y, z);
      const R = 3.5 + (e.id % 7) * 1.2;
      if (d > R) {
        e.input.btn = 0;
        e.input.wx = 0;
        e.input.wy = (y / d) * 0.5;
        e.input.wz = (z / d) * 0.5;
      } else {
        this.stop();
        if (e.heat < 35) e.input.btn = Btn.warm;
      }
    } else {
      this.stop();
      if (e.act === Act.none) e.setAct(Act.sleep);
    }
  }
  // ---- kovan içi işler ----
  private indoor(dt: number, winter: boolean) {
    const { g, e } = this;
    const b = e.body;
    const W = g.world;
    const r = g.rng;
    const C = g.colony;
    if (b.mode !== Mode.walk || b.tag !== Surf.comb) {
      this.toComb(this.side, W.hiveY + 10, HIVE.z);
      return;
    }
    if (winter) {
      this.sleepOrShiver(dt);
      return;
    }
    if (this.timer < 0) {
      this.timer = r.range(25, 60);
      if (r.chance(0.18)) {
        this.side = r.pick([1, 2, 3, 4]);
        this.rise();
        return;
      }
      if (r.chance(0.15)) {
        this.state = 'idle';
        this.timer = r.range(3, 8);
      } else this.state = 'work';
      this.focus = null;
    }
    if (this.state === 'idle') {
      this.wander();
      return;
    }
    let ok = false;
    if (this.role === 'nurse') {
      ok =
        e.jelly < 0.12
          ? this.job(Hint.eatPollen, Cell.pollen)
          : this.job(Hint.feedLarva, Cell.larva, (i) => (C.level(i) <= 11 ? (11 - C.level(i)) * 0.8 : -1e9));
    } else if (this.role === 'builder')
      ok =
        (e.wax > 0.08 && C.honey > 12000 && this.job(Hint.build, Cell.none, (i) => (C.frontier(i) ? 5 : -1e9))) ||
        this.job(Hint.ripen, Cell.nectar, (i) => (C.level(i) >= 8 ? 4 : -1e9));
    if (!ok) ok = this.job(Hint.clean, Cell.dirty);
    if (!ok) this.wander();
  }
  // ---- bekçi ----
  private guard(bad: boolean) {
    const { g, e } = this;
    const b = e.body;
    const W = g.world;
    const gy = W.hiveY + HIVE.mouthY;
    if (bad || e.energy < 45) {
      if (b.mode === Mode.walk && b.tag === Surf.comb) {
        if (e.energy < 80) {
          this.state = 'eat';
          this.timer = 25;
          return;
        }
        this.sleepOrShiver(0.13);
      } else this.toComb(this.side, W.hiveY - 2, HIVE.z + 12);
      return;
    }
    if (e.act === Act.sleep) e.setAct(Act.none);
    if (this.home && b.z < HIVE.z + 58 && b.tag !== Surf.fungus) {
      this.outside();
      return;
    }
    const a = (e.id * 2.4) % 6.28;
    const px = HIVE.x + Math.cos(a) * (7 + (e.id % 4));
    const pz = HIVE.z + 66 + Math.abs(Math.sin(a)) * 5;
    if (b.mode === Mode.fly) {
      this.fly(px, gy + 1.5, pz, 1, Math.abs(b.z - pz) > 40, 5);
      if (Math.hypot(b.x - px, b.y - gy, b.z - pz) < 5) e.input.btn = Btn.use;
      return;
    }
    this.stop();
    if (this.g.rng.chance(0.02)) {
      const t = this.g.rng.range(0, 6.28);
      e.input.wx = Math.cos(t) * 0.4;
      e.input.wz = Math.sin(t) * 0.4;
    }
    if (g.colony.temp > 35.6 && e.id % 2) {
      e.setAct(Act.fan);
      g.colony.cool = Math.min(4, g.colony.cool + 0.004);
    } else if (e.act === Act.none && this.g.rng.chance(0.06)) e.setAct(this.g.rng.chance(0.6) ? Act.guard : Act.sniff);
    else if (this.g.rng.chance(0.05)) e.setAct(Act.none);
  }
  // ---- kraliçe ----
  private queen(dt: number) {
    const { g, e } = this;
    const b = e.body;
    const C = g.colony;
    if (b.tag !== Surf.comb || b.mode !== Mode.walk) {
      b.mode = Mode.walk;
      const o = g.world.cell(
        C.pick(Cell.clean, 60, (i) => (cSide(i) === 2 ? -C.zone[i]! : -1e9)),
        cc,
      );
      g.stand(e, o);
      return;
    }
    e.energy = Math.max(12, e.energy - dt * 0.12);
    if (this.state === 'lay') {
      this.stop();
      if (this.timer < 0) {
        if (C.type(this.target) === Cell.clean) C.set(this.target, Cell.egg, 0);
        e.setAct(Act.none);
        this.state = 'roam';
        this.target = -1;
      }
      return;
    }
    if (this.target < 0 || C.type(this.target) !== Cell.clean) {
      this.side = b.nx > 0 ? 3 : 2;
      this.target = this.find(Cell.clean, (i) => (C.zone[i]! < 0.95 ? -C.zone[i]! * 3 : -1e9), 80);
      if (this.target < 0) {
        this.wander();
        return;
      }
    }
    const d = this.crawl(this.target);
    e.input.wy *= 0.8;
    e.input.wz *= 0.8;
    if (d < 0.4 && C.queenless <= 0 && g.sky.cal.season < 2.8) {
      this.state = 'lay';
      this.timer = 3.4;
      e.setAct(Act.lay);
    } else if (d < 0.4) this.target = -1;
  }

  // ---- eşek arısı ----
  /** Bot avcı oyuncuya aralıklı saldırır; yeni oyuncuya hiç. Arı yaşlandıkça ara kısalır. */
  private fair(o: Ent) {
    return !o.owner || (!o.rookie && this.g.time - o.hunted > Math.max(150, 330 - 6 * o.age));
  }
  /** Bu arının peşine düşer; oyuncuysa haberi olur. */
  hunt(o: Ent, sec: number) {
    const { e, g } = this;
    this.prey = o;
    this.state = 'chase';
    this.timer = sec;
    this.pass = 0;
    e.setAct(Act.none);
    if (o.owner) {
      o.hunted = g.time;
      o.client?.event({ t: 'hunt', id: e.id });
    }
  }
  private hornet(dt: number) {
    const { g, e } = this;
    const b = e.body;
    const r = g.rng;
    const W = g.world;
    const N = NEST;
    const at = (a: number, y = 0): [number, number, number] => [N.x + N.ax * a, W.nestY + N.ay * a + y, N.z + N.az * a];
    const along = (b.x - N.x) * N.ax + (b.z - N.z) * N.az;
    const inNest = Math.hypot(b.x - N.x, b.y - W.nestY, b.z - N.z) < 85 && along < N.half + 4;
    if (e.clingers.size > 2) {
      this.state = 'escape';
      this.timer = 5;
    }
    if (e.hp < 34 && this.state !== 'home' && this.state !== 'nest') {
      this.state = 'home';
      this.timer = 60;
    }
    if (e.holding || e.prey > 0) {
      if (this.state !== 'nest') this.state = 'home';
    }
    const S = g.sky;
    const calm = S.night > 0.5 || S.rain > 0.3 || S.temp < 12;
    switch (this.state) {
      case 'escape': {
        const a = r.range(0, 6.28);
        e.input.wx = Math.cos(a);
        e.input.wz = Math.sin(a);
        e.input.wy = 0.6;
        e.input.btn = Btn.sprint | (this.beat % 2 ? Btn.attack : 0);
        if (!e.clingers.size || this.timer < 0) this.state = 'home';
        break;
      }
      case 'nest': {
        if (b.mode === Mode.walk) {
          if (e.hint === Hint.feedNest || e.hint === Hint.secretion) {
            this.stop();
            e.input.btn = Btn.use;
            break;
          }
          this.stop();
          if ((e.energy > 85 && e.hp > 70 && !calm && this.timer < 0) || e.prey > 0) {
            this.state = e.prey > 0 ? 'home' : 'hunt';
            this.timer = r.range(50, 90);
            this.rise();
          } else if (e.act === Act.none && r.chance(0.02)) e.setAct(Act.groom);
          break;
        }
        if (inNest) {
          const p = at(-14, 11.5);
          const d = this.fly(p[0], p[1], p[2], 0.8, false);
          if (d < 5) {
            e.input.wy = -1;
            e.input.wx = e.input.wz = 0;
            e.input.btn = Btn.use;
          }
        } else this.state = 'home';
        break;
      }
      case 'home': {
        if (b.mode === Mode.walk) {
          this.rise();
          break;
        }
        const o = at(118, 4);
        const d = Math.hypot(b.x - o[0], b.z - o[2]);
        if (inNest || (along > 40 && Math.hypot(b.x - at(along)[0], b.y - at(along)[1], b.z - at(along)[2]) < 8)) {
          const p = at(Math.max(-14, along - 30), 6);
          this.fly(p[0], p[1], p[2], 0.9, false);
          if (along < 10) {
            this.state = 'nest';
            this.timer = r.range(10, 25);
          }
        } else {
          if (d > 26) this.fly(o[0], o[1], o[2]);
          else {
            const p = at(60, 2);
            this.fly(p[0], p[1], p[2], 0.8, false);
          }
          if (d > 80 && !e.holding) e.input.btn |= Btn.sprint;
        }
        break;
      }
      case 'hunt': {
        if (b.mode === Mode.walk) {
          this.rise();
          break;
        }
        if (inNest || (along > 0 && Math.hypot(b.x - N.x, b.z - N.z) < 100)) {
          const p = at(150, 20);
          this.fly(p[0], p[1], p[2], 1, false);
          break;
        }
        if (this.timer < 0 || calm || e.energy < 35) {
          this.state = 'home';
          break;
        }
        if (this.target < 0 || g.time > this.until) {
          this.target = r.chance(0.45) ? 0 : 1;
          this.until = g.time + r.range(14, 24);
          const o = this.target ? r.pick(g.ents) : null;
          if (o?.isBee && o.inside < 0.1 && o.up && !o.rookie)
            this.lair = [o.body.x, Math.max(o.body.y, W.height(o.body.x, o.body.z)) + 28, o.body.z];
          else this.target = 0;
        }
        const spot =
          this.target === 0 ? [HIVE.x + Math.sin(g.time * 0.35 + e.id) * 34, W.hiveY + 14, HIVE.z + 122] : this.lair;
        const d = this.fly(spot[0]!, spot[1]!, spot[2]!);
        if (d < 70) {
          e.setAct(Act.hawk);
          if (d < 14) this.stop();
          let best: Ent | null = null;
          let bd = 95 * 95;
          for (const o of g.ents)
            if (
              o.isBee &&
              o.up &&
              o.inside < 0.2 &&
              !o.holder &&
              o.body.mode !== Mode.cling &&
              o.age > 0.2 &&
              this.fair(o)
            ) {
              const q = o.dist2(b) * (o.client ? 0.6 : 1);
              if (q < bd) {
                bd = q;
                best = o;
              }
            }
          if (best && this.beat % 6 === 0) this.hunt(best, r.range(5, 9));
        }
        break;
      }
      case 'chase': {
        const o = this.prey;
        if (
          !o ||
          o.gone ||
          !o.alive ||
          o.inside > 0.4 ||
          this.timer < 0 ||
          (o.holder && o.holder !== e) ||
          (o.owner && o.hp <= 0)
        ) {
          this.state = 'hunt';
          this.timer = Math.max(this.timer, 25);
          this.until = 0;
          break;
        } // oyuncuyu ısırınca açılıp yeniden dalar: kaçacak an bırakır
        if (o.owner && o.lastBy === e && g.time - o.lastHurt < 0.3) this.pass = r.range(1.5, 2.4);
        if (o.client && this.beat % 10 === 0) o.client.event({ t: 'chase', id: e.id });
        if (this.pass > 0) {
          this.pass -= dt;
          this.fly(b.x + b.hx * 40, b.y + 14, b.z + b.hz * 40, 0.9);
          break;
        }
        const t = o.body;
        const d = this.fly(t.x + t.vx * 0.1, t.y + t.vy * 0.1, t.z + t.vz * 0.1, 1, o.dist2(b) > 500);
        if (d < 6) {
          const x = t.x - b.x;
          const y = t.y - b.y;
          const z = t.z - b.z;
          const q = Math.hypot(x, y, z) || 1;
          e.input.yaw = Math.atan2(-x, -z);
          e.input.pitch = Math.asin(y / q);
          e.input.wx = x / q;
          e.input.wy = y / q;
          e.input.wz = z / q;
        }
        e.input.btn = d > 16 && e.energy > 50 ? Btn.sprint : 0;
        if (d < 2.9 && this.beat % 2) e.input.btn = o.hp < 60 || !o.up ? Btn.guard : Btn.attack;
        break;
      }
      default:
        this.state = inNest ? 'nest' : 'hunt';
        this.timer = r.range(8, 30);
    }
  }
}
void FLOWERS;
void COMB;
