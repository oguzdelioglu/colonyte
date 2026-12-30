// Dövüş: arı iğnesi, eşek arısı çenesi, yakalama ve kurtulma, ısı topu, alarm feromonu.

import { Act, Mode } from '../shared/actions.ts';
import { BALL, Btn, Kind, MOVE } from '../shared/constants.ts';
import { takeoff } from '../shared/move.ts';
import { WILD } from '../shared/wild.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';
import { dodged, evading } from './wild.ts';

const dot3 = (e: Ent, x: number, y: number, z: number) => {
  const b = e.body;
  if (b.mode === Mode.fly) {
    const c = Math.cos(e.input.pitch);
    const fx = -Math.sin(e.input.yaw) * c;
    const fy = Math.sin(e.input.pitch);
    const fz = -Math.cos(e.input.yaw) * c;
    return x * fx + y * fy + z * fz;
  }
  return x * b.hx + y * b.hy + z * b.hz;
};
/** Oyuncu vuruşlarına tanınan ek menzil: parmak ve ağ gecikmesi payı. */
export const HAND = 0.9;
/** Arının iğnesiyle vurabildikleri; eşek arısı yabanın hepsine saldırır. Tırtıl arının işi değildir. */
const PREY = new Set<number>([
  Kind.hornet,
  Kind.spider,
  Kind.crab,
  Kind.mantis,
  Kind.dragonfly,
  Kind.lizard,
  Kind.moth,
  Kind.ant,
]);
const game = (o: Ent) => o.up && o.kind > Kind.bird;
export class Combat {
  g: Game;
  private lastAlarm = -99;
  alarms: { x: number; y: number; z: number; t: number }[] = [];
  constructor(g: Game) {
    this.g = g;
  }

  step(e: Ent, dt: number) {
    const b = e.body;
    e.cool = Math.max(0, e.cool - dt);
    e.stun = Math.max(0, e.stun - dt);
    e.alarm = Math.max(0, e.alarm - dt);
    e.venom = Math.max(0, e.venom - dt * 0.35);
    if (b.mode === Mode.held) {
      this.held(e, dt);
      return;
    }
    if (b.mode === Mode.cling) {
      this.clinging(e, dt);
      return;
    }
    if (e.isHornet) this.ball(e, dt);
    if (!e.up || b.mode === Mode.cell || b.mode === Mode.dance) return;
    const atk =
      e.pressed(Btn.attack) || (e.client !== null && e.cool <= 0 && e.held(Btn.attack) && this.foe(e) !== null);
    const grab = e.held(Btn.guard); // oyuncu tuşu basılı tutunca hedef menzildeyken vuruş kendiliğinden sürer
    if (e.isHornet) {
      if (atk && e.cool <= 0) this.bite(e);
      if (e.pressed(Btn.guard) && !e.holding && e.prey <= 0) this.grab(e);
      else if (e.pressed(Btn.guard) && e.holding) this.drop(e, true);
      if (e.holding) this.carry(e, dt);
    } else if (e.isBee) {
      if (atk && e.cool <= 0) this.sting(e);
      if (e.holding) {
        this.haul(e);
        return;
      }
      if (e.pressed(Btn.guard) && !e.bot) {
        const o = this.target(e, 2.6, (q) => q.isBee && q.hp <= 0 && q.body.mode === Mode.down && !q.holder);
        if (o) {
          o.holder = e;
          e.holding = o;
          o.body.mode = Mode.held;
          e.setAct(Act.carry);
          return;
        }
      }
      if (grab) {
        const h = this.target(e, 3.2, (o) => o.isHornet && o.up);
        if (h && h.clingers.size < BALL.max) {
          this.cling(e, h);
          return;
        }
        if (b.mode === Mode.walk && (e.act === Act.none || e.act === Act.guard)) {
          e.setAct(Act.guard);
          this.g.count(e, 'guard', dt);
          if ((this.g.tick & 31) === 0) this.g.gain(e, 'guard', 0.12);
        }
      } else if (e.act === Act.guard && !e.bot) e.setAct(Act.none);
    }
  }
  /** Oyuncunun önünde, vurabileceği uzaklıkta düşman. */
  private foe(e: Ent) {
    return e.isHornet
      ? e.clingers.size
        ? e
        : this.target(e, 3, (q) => (q.isBee || q.kind === Kind.queen || game(q)) && q.up)
      : this.target(e, 2.9, (o) => PREY.has(o.kind) && o.up);
  }
  /** Öndeki en yakın uygun hedef; vuruş anı istemcinin gördüğü ana geri sarılır. Oyuncunun menzili ve açısı bottan geniştir. */
  private target(e: Ent, reach: number, ok: (o: Ent) => boolean): Ent | null {
    const g = this.g;
    const cone = e.client ? -0.4 : -0.1;
    if (e.client) reach += HAND;
    const back = e.client ? Math.min(8, Math.round((e.client.rtt / 2 + 105) / 33.3)) : 0;
    const b = e.body;
    let best: Ent | null = null;
    let bs = 1e9;
    for (const o of g.ents) {
      if (o === e || !ok(o)) continue;
      const near = o.kind > Kind.bird ? reach + MOVE[o.kind]!.stand * 1.3 : reach;
      const p = back ? o.at(g.tick - back, g.tick) : ([o.body.x, o.body.y, o.body.z] as const);
      const x = p[0] - b.x;
      const y = p[1] - b.y;
      const z = p[2] - b.z;
      const d = Math.sqrt(x * x + y * y + z * z);
      if (d > near || (d > 1.2 && dot3(e, x, y, z) / d < cone)) continue;
      if (d < bs) {
        bs = d;
        best = o;
      }
    }
    return best;
  }
  private sting(e: Ent) {
    const h = this.target(e, 2.9, (o) => PREY.has(o.kind) && o.up);
    const sharp = e.riposte > this.g.time;
    e.setAct(Act.sting, 0.62);
    e.cool = h ? 1.05 : 0.7;
    e.energy = Math.max(0, e.energy - 0.8);
    if (!h) return;
    this.hurt(
      h,
      (h.isHornet ? 5.5 : 20) *
        (0.9 + 0.12 * e.level('guard')) *
        (e.has('sting') ? 1.3 : 1) *
        (sharp ? 1.6 : 1) *
        (e.age >= 15 && e.age <= 24 ? 1.15 : 1),
      e,
      'sting',
      sharp,
    );
    if (sharp) {
      e.riposte = -1;
      this.g.count(e, 'riposte', 1);
    }
    h.venom = Math.min(1, h.venom + 0.3);
    this.g.gain(e, 'guard', 3);
    this.g.count(e, 'sting', 1);
    if (!h.isHornet) return;
    this.alarm(e.body.x, e.body.y, e.body.z, e);
  }
  private bite(e: Ent) {
    e.setAct(Act.bite, 0.34);
    const n = e.clingers.size;
    e.cool = n >= BALL.ground ? 1.5 : 0.75;
    if (n) {
      const o = [...e.clingers][this.g.rng.int(n)]!;
      this.hurt(o, n >= BALL.ground ? 17 : 30, e, 'hornet');
      if (o.body.mode === Mode.cling) {
        if (this.g.rng.chance(n >= BALL.ground ? 0.25 : 0.6)) this.release(o);
      }
      return;
    }
    const o = this.target(e, 3, (q) => (q.isBee || q.kind === Kind.queen || game(q)) && q.up);
    if (!o) return;
    if (o.isBee && evading(o)) {
      dodged(this.g, o, e);
      return;
    }
    const guard = o.act === Act.guard ? 0.6 : 1;
    this.hurt(o, 34 * guard * (0.95 + 0.08 * e.level('guard')), e, 'hornet');
    o.body.vx += (o.body.x - e.body.x) * 9;
    o.body.vz += (o.body.z - e.body.z) * 9;
    this.g.gain(e, 'guard', 1.5);
    if (!o.isBee && o.kind !== Kind.queen) return;
    this.g.count(e, 'bite', 1);
    this.alarm(o.body.x, o.body.y, o.body.z, o);
  }
  hurt(o: Ent, dmg: number, by: Ent | null, cause: string, crit = false) {
    if (!o.alive) return;
    if (o.has('armor')) dmg *= 0.85;
    if (by && o.kind > Kind.bird) {
      o.hitters.set(by, this.g.time);
      this.g.count(by, `hit:${WILD[o.kind]!.key}`, 1);
    }
    o.hp -= dmg;
    o.lastHurt = this.g.time;
    o.cause = cause;
    o.lastBy = by;
    const B = by?.body ?? o.body;
    const r1 = (v: number) => Math.round(v * 10) / 10;
    o.client?.event({ t: 'hurt', d: Math.round(dmg), c: cause, x: r1(B.x), y: r1(B.y), z: r1(B.z), id: by?.id ?? 0 });
    by?.client?.event({
      t: 'hit',
      id: o.id,
      d: Math.round(dmg),
      hp: Math.max(0, Math.round((o.hp / o.maxHp) * 100)),
      end: o.hp <= 0 ? 1 : undefined,
      k: o.kind || undefined,
      crit: crit ? 1 : undefined,
    });
    if (o.kind > Kind.bird) this.g.wild.onHurt(o, by);
    if (o.bot) o.bot.onHurt(by);
    if (o.hp <= 0) this.g.fall(o, by);
  }

  // ---- yakalama ----
  private grab(e: Ent) {
    const o = this.target(
      e,
      2.9,
      (q) => q.isBee && q.alive && !q.holder && q.body.mode !== Mode.cell && q.body.mode !== Mode.cling,
    );
    if (!o) return;
    if (evading(o)) {
      dodged(this.g, o, e);
      return;
    }
    e.setAct(Act.bite, 0.34);
    const easy = o.body.mode === Mode.down || o.hp < 50;
    if (!easy && this.g.rng.chance(0.45)) {
      this.hurt(o, 12, e, 'hornet');
      return;
    }
    o.holder = e;
    e.holding = o;
    o.struggle = 0;
    o.heldT = 0;
    o.body.mode = Mode.held;
    o.body.vx = o.body.vy = o.body.vz = 0;
    o.setAct(Act.struggle);
    this.alarm(o.body.x, o.body.y, o.body.z, o);
    o.client?.event({ t: 'grabbed' });
  }
  private carry(e: Ent, dt: number) {
    const o = e.holding!;
    if (!o.alive || o.gone) {
      e.holding = null;
      return;
    }
    if (e.act === Act.none) e.setAct(Act.carry);
    o.heldT += dt;
    if (o.heldT > (o.hp <= 0 ? 3 : 10)) {
      e.holding = null;
      o.holder = null;
      o.cause = 'hornet';
      this.g.die(o, e);
      e.prey = 1;
      e.preyId = o.id;
      this.g.gain(e, 'guard', 5);
      this.g.count(e, 'prey', 1);
    }
  }
  /** Yaralı arıyı taşıma: kovanda bırakılınca iyileşir. */
  private haul(e: Ent) {
    const o = e.holding!;
    if (!o.alive || o.gone) {
      this.drop(e, false);
      return;
    }
    if (e.act === Act.none) e.setAct(Act.carry);
    if (e.inside > 0.6 && e.body.mode === Mode.walk) {
      this.drop(e, true);
      this.g.revive(o, e);
    } else if (e.pressed(Btn.guard)) this.drop(e, true);
  }
  drop(e: Ent, free: boolean) {
    const o = e.holding;
    if (!o) return;
    e.holding = null;
    o.holder = null;
    if (e.act === Act.carry) e.setAct(Act.none);
    if (free && o.alive) {
      o.setAct(Act.none);
      o.struggle = 0;
      if (o.hp <= 0) {
        o.body.mode = Mode.down;
      } else {
        o.body.nx = 0;
        o.body.ny = 1;
        o.body.nz = 0;
        takeoff(o.body, 0.8);
        o.stun = 0;
      }
    }
  }
  /** Tutulan arı: tuşlara art arda basarak kurtulur (ağ ya da eşek arısı). */
  private held(o: Ent, dt: number) {
    const h = o.holder;
    const W = this.g.world;
    if (h) {
      const b = h.body;
      const s = 1.15;
      const k = b.mode === Mode.fly ? -0.75 : 0.2;
      o.body.x = b.x + b.hx * s + b.nx * k;
      o.body.y = b.y + b.hy * s + b.ny * k;
      o.body.z = b.z + b.hz * s + b.nz * k;
      o.body.hx = -b.hx;
      o.body.hy = -b.hy;
      o.body.hz = -b.hz;
      o.body.nx = b.nx;
      o.body.ny = b.ny;
      o.body.nz = b.nz;
      if (h.gone || !h.up) {
        this.drop(h, true);
        return;
      }
    }
    if (o.hp <= 0) {
      if (o.act) o.setAct(Act.none);
      return;
    }
    if (o.act !== Act.struggle) o.setAct(Act.struggle);
    const press = o.pressed(Btn.up) || o.pressed(Btn.attack) || o.pressed(Btn.use);
    o.struggle = Math.max(
      0,
      o.struggle +
        (press ? (h ? 0.085 : 0.075) : 0) +
        (o.bot ? dt * (h ? 0.055 : 0.05) * this.g.rng.range(0, 2) : 0) -
        dt * 0.06,
    );
    o.prog = Math.min(1, o.struggle);
    if (o.struggle < 1) return;
    o.struggle = 0;
    o.prog = 0;
    if (h) {
      h.stun = 1;
      this.hurt(h, 4, o, 'sting');
      this.drop(h, true);
      this.g.count(o, 'escape', 1);
    } else if (o.web >= 0) {
      this.g.hazards.tear(o.web);
      o.web = -1;
      o.setAct(Act.none);
      o.body.nx = 0;
      o.body.ny = 1;
      o.body.nz = 0;
      takeoff(o.body, 0.6);
      this.g.count(o, 'escape', 1);
    }
    void W;
  }

  // ---- ısı topu ----
  cling(e: Ent, h: Ent) {
    const x = e.body.x - h.body.x;
    const y = e.body.y - h.body.y;
    const z = e.body.z - h.body.z;
    const l = Math.sqrt(x * x + y * y + z * z) || 1;
    const k = 1.02;
    const a = h.clingers.size * 2.399;
    let ox = x / l;
    let oy = y / l;
    let oz = z / l;
    for (const o of h.clingers) {
      const d = o.off[0]! * ox + o.off[1]! * oy + o.off[2]! * oz;
      if (d > 0.55 * k) {
        ox = Math.cos(a) * 0.8;
        oz = Math.sin(a) * 0.8;
        oy = Math.sin(h.clingers.size * 1.7) * 0.6;
        const q = Math.hypot(ox, oy, oz);
        ox /= q;
        oy /= q;
        oz /= q;
        break;
      }
    }
    e.off = [ox * k, oy * k, oz * k];
    e.cling = h;
    h.clingers.add(e);
    e.body.mode = Mode.cling;
    e.body.vx = e.body.vy = e.body.vz = 0;
    e.setAct(Act.shiver);
    e.clingT = 0;
    h.client?.event({ t: 'cling', n: h.clingers.size });
    this.alarm(h.body.x, h.body.y, h.body.z, e);
  }
  release(e: Ent) {
    const h = e.cling;
    if (!h) return;
    h.clingers.delete(e);
    e.cling = null;
    if (e.body.mode === Mode.cling) {
      e.body.nx = 0;
      e.body.ny = 1;
      e.body.nz = 0;
      e.body.vx = e.off[0]! * 25;
      e.body.vy = 12;
      e.body.vz = e.off[2]! * 25;
      e.body.mode = Mode.fly;
      e.body.air = 0;
      if (e.act === Act.shiver) e.setAct(Act.none);
    }
  }
  private clinging(e: Ent, dt: number) {
    const h = e.cling;
    e.clingT += dt;
    if (!h || h.gone || !h.alive || e.energy <= 1 || (e.pressed(Btn.up) && e.clingT > 0.5)) {
      this.release(e);
      return;
    }
    const b = e.body;
    const t = h.body;
    b.x = t.x + e.off[0]!;
    b.y = t.y + e.off[1]!;
    b.z = t.z + e.off[2]!;
    const l = Math.hypot(...(e.off as [number, number, number])) || 1;
    b.nx = e.off[0]! / l;
    b.ny = e.off[1]! / l;
    b.nz = e.off[2]! / l;
    let hx = t.hx;
    let hy = t.hy;
    let hz = t.hz;
    const d = hx * b.nx + hy * b.ny + hz * b.nz;
    hx -= b.nx * d;
    hy -= b.ny * d;
    hz -= b.nz * d;
    const q = Math.hypot(hx, hy, hz);
    if (q > 0.1) {
      b.hx = hx / q;
      b.hy = hy / q;
      b.hz = hz / q;
    }
    const hard = e.client !== null && e.held(Btn.warm);
    e.energy = Math.max(0, e.energy - dt * (hard ? 1.5 : 0.55));
    e.heat += (Math.min(h.core, 43.4) - e.heat) * dt * 0.1;
    e.meter = Math.max(0, Math.min(1, (h.core - 33) / 13));
    this.g.gain(e, 'guard', dt * (hard ? 0.8 : 0.35));
    if (e.client) this.g.count(e, 'cling', dt * 0.4);
  }
  /** Topun içindeki eşek arısı ısınır. Yeterli arı yoksa ölümcül sıcaklığa ulaşamaz; titreyen oyuncular (R) yalnız ısınmayı hızlandırır. */
  private ball(h: Ent, dt: number) {
    let n = 0;
    let hard = 0;
    for (const c of h.clingers) {
      if (c.gone || c.cling !== h || c.body.mode !== Mode.cling) {
        h.clingers.delete(c);
        continue;
      }
      n += c.act === Act.shiver ? 1 : 0.5;
      if (c.client && c.held(Btn.warm)) hard++;
    }
    const eq = BALL.base + BALL.per * n;
    h.core += (eq - h.core) * (1 - Math.exp(-dt / (n ? BALL.tau / (1 + 0.35 * Math.min(4, hard)) : 9)));
    h.meter = Math.max(0, Math.min(1, (h.core - 33) / 13));
    if (h.core > BALL.lethal) {
      h.cause = 'ball';
      const by = [...h.clingers];
      h.hp -= dt * (h.core - BALL.lethal) * 9;
      h.lastHurt = this.g.time;
      if (h.hp <= 0) {
        for (const c of by) {
          this.g.gain(c, 'guard', 14);
          this.g.count(c, 'ball', 1);
          c.client?.event({ t: 'ballkill' });
        }
        this.g.fall(h, by[0] ?? null);
      }
    }
  }

  /** Alarm feromonu: çevredeki bekçileri ve oyuncuları uyarır. */
  alarm(x: number, y: number, z: number, by: Ent | null) {
    if (by) by.alarm = 6;
    if (this.g.time - this.lastAlarm < 3) return;
    this.lastAlarm = this.g.time;
    this.alarms.push({ x, y, z, t: this.g.time });
    if (this.alarms.length > 12) this.alarms.shift();
    for (const c of this.g.clients)
      if (c.ent && !c.ent.isHornet && c.ent.dist2({ x, y, z }) < 700 * 700)
        c.event({ t: 'alarm', x: Math.round(x), y: Math.round(y), z: Math.round(z) });
  }
  /** Son 12 saniyedeki en yakın alarm. */
  nearestAlarm(x: number, y: number, z: number, r: number) {
    let best: { x: number; y: number; z: number; t: number } | null = null;
    let bd = r * r;
    for (const a of this.alarms) {
      if (this.g.time - a.t > 12) continue;
      const d = (a.x - x) ** 2 + (a.y - y) ** 2 + (a.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    return best;
  }
}
