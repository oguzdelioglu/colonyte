// Bağlama duyarlı "Kullan" (E) eylemleri: sunucu arının önündeki en anlamlı işi seçer, basılı tutuldukça ilerletir.
// Kovan içindeki işler gerçek hücreler üzerinde yapılır.

import { Act, Hint, Mode } from '../shared/actions.ts';
import { Cell, neighbors } from '../shared/comb.ts';
import { BASKET, Btn, CROP, Kind } from '../shared/constants.ts';
import { clamp } from '../shared/rng.ts';
import { GRADE, REST, SIP, WORK, ZONE } from '../shared/rules.ts';
import { nearDew } from '../shared/wild.ts';
import { FLOWERS, HIVE, POND, Surf } from '../shared/world.ts';
import { send, unique } from './duty.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

/** Kursak ve sepetin hücre düzeyi karşılığı. */
export const CROP_LV = 30,
  BASKET_LV = 20;
/** Eylem → animasyon. */
export const HINT_ACT: Record<number, number> = {
  [Hint.nectar]: Act.drink,
  [Hint.pollen]: Act.pollen,
  [Hint.water]: Act.drink,
  [Hint.resin]: Act.build,
  [Hint.eat]: Act.drink,
  [Hint.storeNectar]: Act.nurse,
  [Hint.storePollen]: Act.pack,
  [Hint.clean]: Act.clean,
  [Hint.feedLarva]: Act.nurse,
  [Hint.build]: Act.build,
  [Hint.ripen]: Act.fan,
  [Hint.give]: Act.feed,
  [Hint.ask]: Act.feed,
  [Hint.rescue]: Act.feed,
  [Hint.propolis]: Act.build,
  [Hint.feedQueen]: Act.feed,
  [Hint.feedNest]: Act.nurse,
  [Hint.secretion]: Act.feed,
  [Hint.cool]: Act.nurse,
  [Hint.eatPollen]: Act.drink,
  [Hint.emerge]: Act.emerge,
  [Hint.drinkSap]: Act.drink,
  [Hint.groom]: Act.clean,
  [Hint.rest]: Act.drink,
  [Hint.dew]: Act.drink,
  [Hint.take]: Act.clean,
  [Hint.loot]: Act.drink,
};
/** Etkin görevin işi öne çıkar: aynı yerde birkaç iş varsa oyuncu görevdekini görür. */
const DUTY_HINT: Record<string, number> = {
  ask: Hint.ask,
  clean: Hint.clean,
  feed: Hint.feedLarva,
  queen: Hint.feedQueen,
  build: Hint.build,
  honey: Hint.ripen,
  nectar: Hint.storeNectar,
  pollen: Hint.storePollen,
  water: Hint.cool,
  give: Hint.give,
  groom: Hint.groom,
};
/** Görevdeki arıya E ile erişilen uzaklık; işin sürdüğü uzaklığın karesi. */
const PARTNER = 4.2;
const KEEP2 = 36;
const onFlower = (h: number) => h === Hint.nectar || h === Hint.pollen;
export class Acts {
  g: Game;
  private nb: number[] = [];
  constructor(g: Game) {
    this.g = g;
  }

  /** Arının bulunduğu yerde yapabileceği işi seçer (birkaç tikte bir). */
  resolve(e: Ent) {
    const h = e.hint;
    const r = e.hintRef;
    if (e.energy < 14) e.weak = !e.bot && e.isBee;
    else if (e.energy >= 30) e.weak = false;
    this.look(e);
    if (!e.hint && !e.bot && e.body.mode === Mode.walk && e.energy < (h === Hint.rest ? REST - 0.5 : REST - 5))
      this.set(e, Hint.rest, 0);
    if (e.hint !== h || e.hintRef !== r) e.work = e.sweet = 0;
  }
  private look(e: Ent) {
    const b = e.body;
    const g = this.g;
    const W = g.world;
    if (b.mode === Mode.cell) {
      this.set(e, Hint.emerge, 0);
      return;
    }
    e.hint = Hint.none;
    e.hintRef = 0;
    if (b.mode !== Mode.walk) return;
    if (e.isHornet) {
      this.hornet(e);
      return;
    }
    if (!e.isBee) return;
    if (b.tag === Surf.flower) {
      const s = FLOWERS[W.flowers[b.ref]!.sp]!;
      if (s.nectar && g.flora.nectar[b.ref]! > 0.03 && e.nectar + e.water < 1) this.set(e, Hint.nectar, b.ref);
      else if (s.pollen && g.flora.pollen[b.ref]! > 0.03 && e.pollen < 1 && e.resin <= 0)
        this.set(e, Hint.pollen, b.ref);
      if (e.hint) return;
    }
    if (this.partner(e) || this.social(e)) return;
    if (b.tag === Surf.comb) {
      this.comb(e);
      return;
    }
    if (
      e.resin > 0.08 &&
      g.colony.gate < 0.98 &&
      Math.hypot(b.x - HIVE.x, b.y - W.hiveY - HIVE.mouthY) < 13 &&
      b.z > HIVE.z + 26 &&
      b.z < HIVE.z + 90
    ) {
      this.set(e, Hint.propolis, 0);
      return;
    }
    if (this.atWater(e) && (e.water + e.nectar < 0.98 || (!e.bot && e.energy < REST))) {
      this.set(e, Hint.water, 0);
      return;
    }
    if (
      b.tag === Surf.wood &&
      e.nectar + e.water < 0.98 &&
      !(e.duty?.k === 'resin') &&
      this.g.sky.cal.season < 2.9 &&
      this.g.sky.cal.season > 0.15
    ) {
      const i = nearDew(W, b.x, b.y, b.z);
      if (i >= 0) {
        this.set(e, Hint.dew, i);
        return;
      }
    }
    if (b.tag === Surf.wood && e.resin < 1 && e.pollen < 0.05) {
      const i = W.resins.findIndex((r) => (r.x - b.x) ** 2 + (r.y - b.y) ** 2 + (r.z - b.z) ** 2 < 36);
      if (i >= 0) this.set(e, Hint.resin, i);
    }
  }
  private set(e: Ent, h: number, ref: number) {
    e.hint = h;
    e.hintRef = ref & 65535;
  }
  atWater(e: Ent) {
    const b = e.body;
    const W = this.g.world;
    const d = (b.x - POND.x) ** 2 + (b.z - POND.z) ** 2;
    if (d < 440 * 440 && b.y < POND.level + 1.7) return true;
    const q = W.birdbath;
    return (b.x - q[0]) ** 2 + (b.z - q[2]) ** 2 < (q[3] + 5) ** 2 && Math.abs(b.y - q[1]) < 2.4;
  }

  /** Görev bir arıyla ilgiliyse (kraliçeyi besle, komşunu temizle, besin ver, besin iste) çevredeki hücreler araya girmez:
   *  hedef yakındaysa yüz yüze durmaya gerek olmadan seçilir, seçilen değişmez ve hedef bot oyuncuyu bekler. */
  private partner(e: Ent): boolean {
    const k = e.duty?.k;
    const h =
      k === 'queen'
        ? Hint.feedQueen
        : k === 'groom'
          ? Hint.groom
          : k === 'give'
            ? Hint.give
            : k === 'ask'
              ? Hint.ask
              : 0;
    if (!h || e.bot) return false;
    if (k === 'queen' ? e.jelly <= 0.04 : k === 'give' ? e.nectar <= 0.03 : k === 'ask' && e.energy >= 97) return false;
    const b = e.body;
    const was = e.hint === h ? e.hintRef : -1;
    let best: Ent | null = null;
    let bd = 1e9;
    for (const o of this.g.near(b.x, b.y, b.z, PARTNER * 2)) {
      if (
        o === e ||
        o.kind !== (k === 'queen' ? Kind.queen : Kind.bee) ||
        o.body.mode !== Mode.walk ||
        o.body.tag !== b.tag ||
        o.body.nx * b.nx + o.body.ny * b.ny + o.body.nz * b.nz < 0.3 ||
        (k === 'groom' && e.duty!.seen?.includes(o.id)) ||
        (k !== 'queen' && k !== 'groom' && !o.bot)
      )
        continue;
      const d = Math.sqrt(o.dist2(b)) - (o.id === was ? 1.5 : 0);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    if (!best) return false;
    if (best.bot) best.bot.pause(1, e);
    if (bd > PARTNER) return k === 'queen'; /* kraliçe yakında: ona varana dek hücre işi önerilmez */
    this.set(e, h, best.id);
    return true;
  }
  /** Öndeki arıyla iş: kurtarma, besleme, besin isteme, kraliçe. */
  private social(e: Ent): boolean {
    if (e.bot && !e.bot.social) return false;
    const b = e.body;
    let best: Ent | null = null;
    let bs = 0;
    let h = 0;
    for (const o of this.g.near(b.x, b.y, b.z, 3.2)) {
      if (o === e || o.isHornet || o.body.mode === Mode.dead || o.kind > Kind.queen) continue;
      const x = o.body.x - b.x;
      const y = o.body.y - b.y;
      const z = o.body.z - b.z;
      const d = Math.sqrt(x * x + y * y + z * z);
      const f = d > 0.01 ? (x * b.hx + y * b.hy + z * b.hz) / d : 0;
      let s = 0;
      let k = 0;
      if (o.body.mode === Mode.down) {
        s = 200 - d;
        k = Hint.rescue;
      } else if (d < 2.6 && f > 0.25 && o.body.mode === Mode.walk) {
        if (o.kind === Kind.queen) {
          if (e.jelly > 0.15 && o.energy < 92) {
            s = 120;
            k = Hint.feedQueen;
          }
        } else if (e.nectar > 0.05 && ((o.energy < 55 && !o.bot) || (e.duty?.k === 'give' && !!o.bot))) {
          s = 110 - d;
          k = Hint.give;
        } else if (e.duty?.k === 'groom' ? !e.duty.seen?.includes(o.id) : !e.bot && o.hp < 60 && o.inside > 0.5) {
          s = 112 - d;
          k = Hint.groom;
        } else if (
          e.energy < (e.duty?.k === 'ask' ? 96 : 70) &&
          e.nectar < 0.05 &&
          (o.bot ? o.inside > 0.5 : o.nectar > 0.1)
        ) {
          s = 85 + (e.energy < 40 ? 20 : 0) - d;
          k = Hint.ask;
        }
      }
      if (s > bs) {
        bs = s;
        best = o;
        h = k;
      }
    }
    if (!best) return false;
    if (h === Hint.ask && bs < 100 && e.duty?.k !== 'ask' && e.body.tag === Surf.comb) {
      this.comb(e);
      if (e.hint && e.hint !== Hint.eat && e.hint !== Hint.ripen && e.hint !== Hint.eatPollen) return true;
    }
    this.set(e, h, best.id);
    return true;
  }
  /** Hücrenin bu arı için değeri ve yapılacak iş. */
  private value(e: Ent, i: number): [number, number] {
    const C = this.g.colony;
    const t = C.type(i);
    const l = C.level(i);
    const z = C.zone[i]!;
    let h = 0;
    let s = 0;
    if (e.weak) return t === Cell.honey || t === Cell.nectar ? [Hint.eat, 100] : [0, 0];
    const put = (a: number, v: number) => {
      if (v > s) {
        s = v;
        h = a;
      }
    };
    if (t === Cell.larva && l <= 11 && e.jelly >= 0.1) put(Hint.feedLarva, 60 + (11 - l) * 2);
    if (t === Cell.dirty) {
      if (e.duty?.k === 'trash') {
        if (e.cargo <= 0) put(Hint.take, 120);
      } else put(Hint.clean, 50);
    }
    if (t === Cell.none && e.wax >= 0.05 && C.frontier(i)) put(Hint.build, 40 + l);
    if (e.nectar > 0.034) {
      if (t === Cell.nectar && l < 15) put(Hint.storeNectar, 75);
      else if (t === Cell.honey && l < 15) put(Hint.storeNectar, 76);
      else if (t === Cell.clean) put(Hint.storeNectar, 45 + Math.min(z, 1.5) * 18);
    }
    if (e.pollen > 0.05) {
      if (t === Cell.pollen && l < 15) put(Hint.storePollen, 78);
      else if (t === Cell.clean) put(Hint.storePollen, 56 - Math.abs(z - 0.85) * 20);
    }
    if (e.water > 0.08) put(Hint.cool, C.temp > 35.4 ? 62 : 36);
    if ((t === Cell.honey || t === Cell.nectar) && e.energy < 92) put(Hint.eat, 30 + (e.energy < 50 ? 50 : 0));
    if (t === Cell.pollen && e.jelly < 0.85 && e.pollen <= 0.05) put(Hint.eatPollen, 28 + (e.jelly < 0.2 ? 20 : 0));
    if (t === Cell.nectar && l >= 8) put(Hint.ripen, 22);
    if (h === Hint.eatPollen && (e.duty?.k === 'queen' || e.duty?.k === 'feed') && e.jelly < 0.2) s += 60;
    const f = e.bot?.focus;
    if (f && f.hint === h && (f.cell === i || f.cell < 0)) s += 100;
    return [h, h && e.duty && DUTY_HINT[e.duty.k] === h ? s + 35 : s];
  }
  /** Başın altındaki hücre ve komşuları arasından seçer. */
  private comb(e: Ent) {
    const b = e.body;
    const W = this.g.world;
    const c = W.cellAt(b.ref, b.nx, b.y + b.hy * 0.55, b.z + b.hz * 0.55);
    if (c < 0) return;
    let bh = 0;
    let bs = 0;
    let bi = -1;
    const look = (i: number, k: number) => {
      const [h, s] = this.value(e, i);
      if (h && s + k > bs) {
        bs = s + k;
        bh = h;
        bi = i;
      }
    };
    look(c, 6);
    for (const n of neighbors(c, this.nb)) look(n, 0);
    if (bi >= 0) this.set(e, bh, bi);
  }
  private hornet(e: Ent) {
    const b = e.body;
    const N = this.g.nest;
    if (b.tag === Surf.comb) {
      const c = this.g.world.cellAt(b.ref, b.nx, b.y + b.hy * 0.55, b.z + b.hz * 0.55);
      if (c >= 0)
        for (const i of [c, ...neighbors(c, this.nb)])
          if (this.g.colony.type(i) === Cell.honey && this.g.colony.level(i) >= 3) {
            this.set(e, Hint.loot, i);
            return;
          }
      return;
    }
    if (b.tag === Surf.paper || b.tag === Surf.nest) {
      if (e.prey > 0) this.set(e, Hint.feedNest, 0);
      else if (e.energy < 96 && N.sugar > 2) this.set(e, Hint.secretion, 0);
      return;
    }
    if (b.tag === Surf.flower && this.g.flora.nectar[b.ref]! > 0.03 && e.energy < 96) {
      this.set(e, Hint.drinkSap, b.ref);
      return;
    }
    if (
      b.tag === Surf.wood &&
      e.energy < 96 &&
      this.g.world.resins.some((r) => (r.x - b.x) ** 2 + (r.y - b.y) ** 2 + (r.z - b.z) ** 2 < 36)
    )
      this.set(e, Hint.drinkSap, 65535);
  }

  /** Advances the selected work while the use key is held. A player gets one unit of timed work per press: the ring shows a
   *  bright zone, releasing inside it finishes the unit at once with a bonus, releasing early loses it, and holding on
   *  finishes it slowly for less. Bots just hold the key. */
  run(e: Ent, dt: number) {
    const m = e.body.mode;
    const held = e.held(Btn.use);
    const can = e.hint > Hint.land && (m === Mode.walk || m === Mode.cell);
    const fine =
      !held && can && e.sweet > 0 && e.work >= e.sweet - ZONE.grace && e.work <= e.sweet + e.wide + ZONE.grace;
    e.pace = 0;
    if (!held) {
      e.spent = false;
      e.doing = null;
    } else if (!e.bot && can) {
      const d = e.doing;
      const other = !!d && (onFlower(d[0]) ? e.hintRef !== d[1] || !onFlower(e.hint) : d[0] !== e.hint);
      if (!d || (other && d[2] < 0.25)) e.doing = [e.hint, e.hintRef, 0];
      else if (other) e.spent = true;
      else d[2] += dt;
    }
    if (!can || e.spent || (!held && !fine)) {
      if (e.busy) {
        if (e.act === e.busy) e.setAct(Act.none);
        e.busy = 0;
      }
      const late = !held && can && e.sweet > 0 && e.work > e.sweet;
      if (!held && e.sweet > 0 && !late) {
        if (e.work > 0.12) this.grade(e, 0);
        e.sweet = 0;
      }
      e.prog = m === Mode.cell || late ? e.work : m === Mode.held ? Math.min(1, e.struggle) : 0;
      if (m !== Mode.cell && !late) e.work = 0;
      return;
    }
    const g = this.g;
    const C = g.colony;
    const F = g.flora;
    const a = HINT_ACT[e.hint] ?? Act.clean;
    const ref = e.hintRef;
    if (held) {
      e.setAct(a);
      e.busy = a;
    }
    let q = 1;
    /** Timed work: true once a unit is finished; q is its grade. */ const timed = (
      sec: number,
      job: 'cleaner' | 'nurse' | 'builder' | 'guard' | 'forager',
    ) => {
      const v = e.skill(job) / sec;
      if (e.bot) {
        e.work += dt * v;
        e.prog = Math.min(1, e.work);
        if (e.work < 1) return false;
        e.work = 0;
        return true;
      }
      if (!e.sweet) {
        e.wide = clamp(ZONE.open * v, ZONE.min, ZONE.max);
        e.sweet = g.rng.range(ZONE.from, ZONE.to);
      }
      if (!fine) {
        e.pace = v * (e.work > e.sweet + e.wide ? ZONE.drag : 1);
        e.work += dt * e.pace;
        e.prog = Math.min(1, e.work);
        if (e.work < 1) return false;
        e.spent = true;
      }
      e.work = e.sweet = e.prog = e.pace = 0;
      q = fine ? GRADE.fine : GRADE.plain;
      this.grade(e, fine ? 2 : 1);
      return true;
    };
    switch (e.hint) {
      case Hint.nectar: {
        const f = g.world.flowers[ref]!;
        const got = F.sip(ref, Math.min(0.55 * dt * e.skill('forager'), (1 - e.nectar - e.water) * CROP * e.cap));
        e.nectar += got / (CROP * e.cap);
        e.energy = Math.min(100, e.energy + got * 9);
        this.dust(e, ref, dt * 0.35);
        g.gain(e, 'forager', got * 1.2);
        if (got > 0) {
          this.visit(e, ref);
          e.site = {
            x: f.x,
            z: f.z,
            sp: f.sp,
            q: (e.site && e.site.sp === f.sp && Math.hypot(e.site.x - f.x, e.site.z - f.z) < 260 ? e.site.q : 0) + got,
          };
          g.count(e, 'sip', got);
          g.events.did(e, 'sip', f.zone, got);
        }
        e.prog = F.nectar[ref]!;
        if (got <= 1e-5) this.resolve(e);
        break;
      }
      case Hint.pollen: {
        this.dust(e, ref, dt);
        e.prog = F.pollen[ref]!;
        if (F.pollen[ref]! < 0.03 || e.pollen >= 1) this.resolve(e);
        break;
      }
      case Hint.water:
        e.water = Math.min(1 - e.nectar, e.water + dt * 0.24);
        e.heat -= dt * 0.35;
        if (e.energy < SIP) e.energy = Math.min(SIP, e.energy + dt * 2.6);
        e.prog = Math.max(e.water, e.energy < SIP ? e.energy / SIP : 0);
        if (e.water + e.nectar >= 0.995 && e.energy >= REST) this.resolve(e);
        break;
      // çiy yalayıp dinlenme: başta ağır, sürdükçe hızlanır; 0'dan uçacak güce 6, kovana yetecek güce 25 saniye
      case Hint.rest:
        e.work = Math.min(1, e.work + dt / 5);
        e.energy = Math.min(REST, e.energy + dt * (0.9 + 0.9 * e.work));
        if (e.hp < 40 && g.time - e.lastHurt > 3) e.hp += dt * 0.7;
        e.prog = e.energy / REST;
        if (e.energy >= REST) {
          g.count(e, 'rest', 1);
          this.resolve(e);
        }
        break;
      case Hint.groom: {
        const o = g.byId.get(ref);
        if (!o?.up || o.dist2(e.body) > KEEP2) {
          this.resolve(e);
          break;
        }
        if (o.bot) o.bot.pause(0.8, e);
        if (timed(WORK.groom, 'cleaner')) {
          o.dust = 0;
          o.wet *= 0.3;
          o.hp = Math.min(100, o.hp + 14);
          o.client?.event({ t: 'groomed', by: e.name });
          g.gain(e, 'cleaner', 1.6 * q);
          unique(g, e, 'groom', o.id);
          this.resolve(e);
        }
        break;
      }
      case Hint.resin:
        e.resin = Math.min(1, e.resin + dt * 0.14 * e.skill('forager'));
        e.prog = e.resin;
        g.gain(e, 'forager', dt * 0.12);
        if (e.resin >= 1) this.resolve(e);
        break;
      case Hint.dew: {
        const got = Math.min(dt * 0.15 * e.skill('forager'), 1 - e.nectar - e.water);
        e.nectar += got;
        e.energy = Math.min(100, e.energy + got * 40);
        g.gain(e, 'forager', got * 8);
        g.count(e, 'dew', got);
        e.prog = e.nectar;
        if (got <= 1e-5) this.resolve(e);
        break;
      }
      case Hint.take:
        if (timed(WORK.take, 'cleaner')) {
          if (C.clean(ref)) e.cargo = 1;
          if (e.duty?.k === 'trash') send(g, e);
          this.resolve(e);
        }
        break;
      case Hint.loot:
        if (timed(WORK.loot, 'guard')) {
          const u = C.draw(ref, 6);
          if (u > 0) {
            e.energy = Math.min(100, e.energy + u * 3);
            g.nest.sugar = Math.min(200, g.nest.sugar + u * 1.5);
            g.gain(e, 'guard', 4 * q);
            g.count(e, 'loot', 1);
            g.combat.alarm(e.body.x, e.body.y, e.body.z, null);
          }
          this.resolve(e);
        }
        break;
      case Hint.clean:
        if (timed(WORK.clean, 'cleaner')) {
          if (C.clean(ref)) {
            g.gain(e, 'cleaner', q);
            g.count(e, 'clean', 1);
          }
          this.resolve(e);
        }
        break;
      case Hint.feedLarva:
        if (timed(WORK.feed, 'nurse')) {
          if (C.feed(ref)) {
            e.jelly = Math.max(0, e.jelly - 0.1);
            g.gain(e, 'nurse', 1.1 * q);
            g.count(e, 'feed', 1);
            g.bond(e, ref);
          }
          this.resolve(e);
        }
        break;
      case Hint.build:
        if (!e.bot) {
          if (timed(WORK.build, 'builder')) {
            const k = fine ? 6 : 4;
            e.wax = Math.max(0, e.wax - 0.011 * k);
            if (C.build(ref, k)) {
              g.gain(e, 'builder', 2.6 * q);
              g.count(e, 'build', 1);
            }
            this.resolve(e);
          }
          break;
        }
        e.flow += dt * 3.2 * e.skill('builder');
        if (e.flow >= 1) {
          e.flow -= 1;
          e.wax = Math.max(0, e.wax - 0.011);
          if (C.build(ref, 1)) {
            g.gain(e, 'builder', 2.6);
            g.count(e, 'build', 1);
            this.resolve(e);
          } else if (C.type(ref) !== Cell.none || e.wax < 0.011) this.resolve(e);
        }
        e.prog = C.type(ref) === Cell.none ? C.level(ref) / 15 : 1;
        break;
      case Hint.storeNectar: {
        e.flow += dt * 8 * e.skill('builder');
        const u = Math.floor(e.flow);
        if (u >= 1) {
          e.flow -= u;
          const have = Math.max(1, Math.round(e.nectar * CROP_LV * e.cap));
          const n = C.store(ref, Cell.nectar, Math.min(u, have));
          e.nectar = n >= have ? 0 : Math.max(0, e.nectar - n / (CROP_LV * e.cap));
          if (e.nectar < 0.02) e.nectar = 0;
          g.gain(e, 'forager', n * 0.1);
          g.count(e, 'nectar', n);
          if (!n || C.level(ref) >= 15 || !e.nectar) this.resolve(e);
        }
        e.prog = C.level(ref) / 15;
        break;
      }
      case Hint.storePollen: {
        e.flow += dt * 8 * e.skill('builder');
        const u = Math.floor(e.flow);
        if (u >= 1) {
          e.flow -= u;
          const have = Math.max(1, Math.round(e.pollen * BASKET_LV));
          const n = C.store(ref, Cell.pollen, Math.min(u, have));
          e.pollen = n >= have ? 0 : Math.max(0, e.pollen - n / BASKET_LV);
          if (e.pollen < 0.03) e.pollen = 0;
          g.gain(e, 'forager', n * 0.12);
          g.count(e, 'pollen', n);
          if (!n || C.level(ref) >= 15 || !e.pollen) this.resolve(e);
        }
        e.prog = C.level(ref) / 15;
        break;
      }
      case Hint.eat:
        e.flow += dt * 1.8;
        if (e.flow >= 1) {
          e.flow -= 1;
          if (C.draw(ref, 1)) {
            e.energy = Math.min(100, e.energy + 11);
            g.count(e, 'eat', 1);
          }
          if (e.energy >= 97 || C.level(ref) <= 0) this.resolve(e);
        }
        e.prog = e.energy / 100;
        break;
      case Hint.eatPollen:
        e.flow += dt * 1.6;
        if (e.flow >= 1) {
          e.flow -= 1;
          if (C.draw(ref, 1)) e.jelly = Math.min(1, e.jelly + 0.18);
          if (e.jelly >= 0.98 || C.level(ref) <= 0) this.resolve(e);
        }
        e.prog = e.jelly;
        break;
      case Hint.ripen:
        if (timed(WORK.ripen, 'builder')) {
          if (C.ripen(ref)) {
            g.gain(e, 'builder', 2 * q);
            g.count(e, 'honey', 1);
          }
          this.resolve(e);
        }
        break;
      case Hint.cool: {
        const q = Math.min(e.water, dt * 0.35);
        e.water -= q;
        C.cool = Math.min(4, C.cool + q * 1.6);
        g.gain(e, 'forager', q * 6);
        g.count(e, 'water', q);
        e.prog = 1 - e.water;
        if (e.water <= 0.01) {
          e.water = 0;
          this.resolve(e);
        }
        break;
      }
      case Hint.propolis: {
        const q = Math.min(e.resin, dt * 0.22);
        e.resin -= q;
        C.gate = Math.min(1, C.gate + q * 0.16);
        g.gain(e, 'guard', q * 9);
        g.count(e, 'resin', q);
        e.prog = C.gate;
        if (e.resin <= 0.01) {
          e.resin = 0;
          this.resolve(e);
        }
        break;
      }
      case Hint.give: {
        const o = g.byId.get(ref);
        if (!o?.up || o.dist2(e.body) > KEEP2) {
          this.resolve(e);
          break;
        }
        if (o.bot) o.bot.pause(0.8, e);
        let s = dt;
        if (!e.bot) {
          if (!timed(WORK.give, 'nurse')) break;
          s = fine ? 1.1 : 0.75;
        }
        const u = Math.min(e.nectar, s * 0.11);
        e.nectar -= u;
        o.energy = Math.min(100, o.energy + u * 150);
        o.hp = Math.min(100, o.hp + s * 4);
        g.gain(e, 'nurse', s * 0.8 * q);
        g.count(e, 'give', u);
        o.fedBy(e, s);
        if (e.bot) e.prog = o.energy / 100;
        if ((o.energy > 97 && !(o.bot && e.duty?.k === 'give')) || e.nectar <= 0.02) this.resolve(e);
        break;
      }
      case Hint.ask: {
        const o = g.byId.get(ref);
        if (!o?.up || o.dist2(e.body) > KEEP2) {
          this.resolve(e);
          break;
        }
        if (o.bot) {
          o.bot.pause(1.2, e);
          o.setAct(Act.feed);
          e.flow += dt * 1.9;
          if (e.flow >= 1) {
            e.flow -= 1;
            if (C.eat(1) < 1) {
              this.resolve(e);
              break;
            }
            e.energy = Math.min(100, e.energy + 11);
            e.hp = Math.min(100, e.hp + 2);
            g.count(e, 'ask', 1);
          }
        } else o.client?.notify('ask', e);
        e.prog = e.energy / 100;
        if (e.energy >= 97) this.resolve(e);
        break;
      }
      case Hint.rescue: {
        const o = g.byId.get(ref);
        if (!o || o.body.mode !== Mode.down) {
          this.resolve(e);
          break;
        }
        if (timed(e.has('healer') ? WORK.rescue / 2 : WORK.rescue, 'nurse')) {
          g.revive(o, e);
          this.resolve(e);
        }
        break;
      }
      case Hint.feedQueen: {
        const o = g.byId.get(ref);
        if (!o || o.dist2(e.body) > KEEP2) {
          this.resolve(e);
          break;
        }
        o.bot?.pause(1.2, e);
        let s = dt;
        if (!e.bot) {
          if (!timed(WORK.queen, 'nurse')) break;
          s = fine ? 0.8 : 0.5;
        }
        const u = Math.min(e.jelly, s * 0.16);
        e.jelly -= u;
        o.energy = Math.min(100, o.energy + u * 90);
        g.gain(e, 'nurse', u * 9 * q);
        g.count(e, 'queen', u);
        if (e.bot) e.prog = o.energy / 100;
        if ((o.energy > 98 && e.duty?.k !== 'queen') || e.jelly < 0.02) this.resolve(e);
        break;
      }
      case Hint.emerge:
        e.work += dt / 6.5;
        e.prog = e.work;
        if (e.work >= 1) {
          e.work = 0;
          g.emerge(e);
        }
        break;
      case Hint.feedNest:
        if (timed(WORK.nest, 'nurse')) {
          g.feedNest(e);
          this.resolve(e);
        }
        break;
      case Hint.secretion: {
        const q = Math.min(g.nest.sugar, dt * 9);
        g.nest.sugar -= q;
        e.energy = Math.min(100, e.energy + q * 2);
        e.hp = Math.min(100, e.hp + dt * 5);
        g.count(e, 'sap', q * 2);
        e.prog = e.energy / 100;
        if (e.energy >= 97 || g.nest.sugar < 1) this.resolve(e);
        break;
      }
      case Hint.drinkSap: {
        const got = ref < g.world.flowers.length ? F.sip(ref, dt * 0.5) : dt * 0.28;
        e.energy = Math.min(100, e.energy + got * 9);
        g.count(e, 'sap', got * 9);
        e.prog = e.energy / 100;
        if (got < 1e-5 || e.energy >= 97) this.resolve(e);
        break;
      }
    }
  }
  /** Tells the player how the last press went: 2 well timed, 1 held to the end, 0 released too early. */
  private grade(e: Ent, k: 0 | 1 | 2) {
    e.fine = k === 2 ? e.fine + 1 : 0;
    if (k === 2) e.energy = Math.min(100, e.energy + GRADE.energy);
    e.client?.event({ t: 'work', q: k, n: e.fine });
  }
  /** Yeni bir çiçeğe konuş: tozlaşma sayacı ve tadılan tür. */
  private visit(e: Ent, ref: number) {
    if (e.lastFlower === ref) return;
    e.lastFlower = ref;
    this.g.count(e, 'flowers', 1);
    if (e.duty?.k === 'field' && this.g.world.flowers[ref]!.zone === e.duty.zone) unique(this.g, e, 'field', ref);
    unique(this.g, e, 'taste', this.g.world.flowers[ref]!.sp);
  }
  /** Polen: tüylere tutunur, sepetlere taranır. Sepetin rengi çoğunluktaki türdür. */
  private dust(e: Ent, id: number, dt: number) {
    if (e.pollen >= 1 || e.resin > 0) return;
    const sp = this.g.world.flowers[id]!.sp;
    const got = this.g.flora.gather(id, Math.min(0.6 * dt * e.skill('forager'), (1 - e.pollen) * BASKET));
    if (got <= 0) return;
    this.visit(e, id);
    if (e.pollen < 0.06) e.pollenSp = sp;
    e.pollen += got / BASKET;
    e.dust = Math.min(1, e.dust + got * 0.4);
    this.g.gain(e, 'forager', got * 1.2);
    this.g.count(e, 'gather', got);
  }
}
