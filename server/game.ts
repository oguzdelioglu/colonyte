// Oyunun yetkili dünyası: 30 Hz tik, girdiler, varlıklar, doğum, ölüm, kota, kayıt ve anlık görüntüler.

import { Act, Mode } from '../shared/actions.ts';
import { Cell, cSide } from '../shared/comb.ts';
import {
  Btn,
  DASH,
  DOWN_BOT_S,
  DOWN_S,
  DT,
  HORNET_RATIO,
  hornetCap,
  JOBS,
  type Job,
  Kind,
  LIFE_DAYS,
  MAX_PLAYERS,
  MIN_BEES,
  MOVE,
  PERKS,
  SIGNALS,
  SNAP_EVERY,
  TICK,
  TRAITS,
} from '../shared/constants.ts';
import { DANCE, type MoveEnv, stepMove } from '../shared/move.ts';
import { Flag, type NetInput, PROTOCOL, type SelfState } from '../shared/protocol.ts';
import { clamp, lerp, Rng } from '../shared/rng.ts';
import { bearing, calendar, sunDir } from '../shared/seasons.ts';
import { WILD } from '../shared/wild.ts';
import { CELLS_PER_SIDE, COMB, COMB_BOTTOM, FLOWERS, HIVE, Hit, NEST, Surf, World } from '../shared/world.ts';
import { Acts } from './acts.ts';
import { Brain, type Role } from './bots.ts';
import type { Client } from './client.ts';
import { Colony } from './colony.ts';
import { Combat } from './combat.ts';
import { call, firstDuty, force, nextDuty, offer, progress, reach, review, send, skip, take } from './duty.ts';
import { Ent } from './ent.ts';
import { type EventKind, Events } from './events.ts';
import { Flora } from './flora.ts';
import { Hazards } from './hazards.ts';
import { live } from './life.ts';
import { cleanName } from './names.ts';
import { earn, pick, propose } from './perks.ts';
import { type Profile, Store } from './persist.ts';
import { Sky } from './weather.ts';
import { Wild } from './wild.ts';

export interface GameOptions {
  store?: Store;
  seed?: number /** başlangıç epoch saniyesi */;
  epoch?: number;
  bees?: number;
  hornets?: boolean /** yaban canlıları; yazılmazsa hornets ile aynı */;
  wild?: boolean;
}
/** Doğmamış arının hücre içindeki yeri: yüzü kapağa dayalı. */
const CRADLE = -0.56;
const SHARE: [Role, number][] = [
  ['forager', 0.46],
  ['nurse', 0.18],
  ['guard', 0.16],
  ['builder', 0.11],
  ['cleaner', 0.09],
];
const hit = new Hit();
/** Sunucu yenilenince oyuncunun yerinin saklandığı süre, sn. */
const STAY = 120;
export class Game {
  world = new World();
  tick = 0;
  ents: Ent[] = [];
  byId = new Map<number, Ent>();
  clients = new Set<Client>();
  rng: Rng;
  private nextId = 1;
  private env: MoveEnv = { world: this.world, speed: 1, windX: 0, windZ: 0, canFly: true, dash: 0 };
  tickMs = new Float32Array(600);
  private timer: NodeJS.Timeout | null = null;
  /** Oyunun saati: başlangıç epoch'u + işleyen süre. Gerçek döngü duvar saatine eşler, testler hızlı ilerletir. */
  time = 0;
  private epoch: number;
  offset = Number(process.env.TIME_OFFSET ?? 0);
  now() {
    return this.epoch + this.time + this.offset;
  }
  flora: Flora;
  sky: Sky;
  acts: Acts;
  colony: Colony;
  combat: Combat;
  hazards: Hazards;
  store: Store;
  nest = { sugar: 60, larvae: 12, fed: 0 };
  minBees: number;
  wild: Wild;
  events: Events;
  private hornets: boolean;
  private bonds = new Map<number, { e: Ent; n: number }>(); /** anahtar → dünyadaki arısı */
  owned = new Map<string, Ent>();
  constructor(o: GameOptions = {}) {
    this.rng = new Rng(o.seed ?? Date.now());
    this.epoch = o.epoch ?? Date.now() / 1000;
    this.minBees = o.bees ?? MIN_BEES;
    this.hornets = o.hornets ?? true;
    this.store = o.store ?? new Store(':memory:');
    this.flora = new Flora(this.world);
    this.sky = new Sky(this.rng, this.now());
    this.world.setSeason(this.sky.cal.season);
    this.acts = new Acts(this);
    this.colony = new Colony(this.rng);
    this.combat = new Combat(this);
    this.hazards = new Hazards(this);
    this.wild = new Wild(this, o.wild ?? o.hornets ?? true);
    this.events = new Events(this);
    const w = this.store.world('colony');
    if (w) {
      try {
        this.colony.load(w.colony);
        this.nest = w.nest;
      } catch (e) {
        console.error('koloni kaydı okunamadı, yeni koloni kuruldu', e);
        this.colony = new Colony(this.rng);
      }
    }
    this.colony.onEvent = (e) => {
      this.broadcast({ t: 'colony', e });
      if (e === 'collapse') for (const q of this.ents) if (q.kind === Kind.queen) this.remove(q);
      this.fill(true);
    };
    this.fill(true);
  }

  start() {
    let next = performance.now();
    const loop = () => {
      const t = performance.now();
      let n = 0;
      while (next <= t && n++ < 5) {
        const a = performance.now();
        this.step();
        this.tickMs[this.tick % 600] = performance.now() - a;
        next += 1000 / TICK;
      }
      if (next < t - 500) next = t;
      const d = Date.now() / 1000 - this.epoch - this.time;
      this.epoch += Math.abs(d) > 5 ? d : d * 0.02;
      this.timer = setTimeout(loop, Math.max(0, next - performance.now()));
    };
    loop();
  }
  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  // ---- varlıklar ----
  spawn(kind: number): Ent {
    let id = this.nextId;
    while (this.byId.has(id) || id === 0) id = (id + 1) & 65535;
    this.nextId = (id + 1) & 65535;
    const e = new Ent(id, kind);
    this.ents.push(e);
    this.byId.set(id, e);
    return e;
  }
  remove(e: Ent) {
    if (e.gone) return;
    this.combat.drop(e, true);
    if (e.holder) this.combat.drop(e.holder, false);
    this.combat.release(e);
    for (const c of [...e.clingers]) this.combat.release(c);
    e.gone = true;
    this.byId.delete(e.id);
    const i = this.ents.indexOf(e);
    if (i >= 0) this.ents.splice(i, 1);
    if (e.owner && this.owned.get(e.owner.token) === e) this.owned.delete(e.owner.token);
  }
  near(x: number, y: number, z: number, r: number): Ent[] {
    const o: Ent[] = [];
    const r2 = r * r;
    for (const e of this.ents) {
      const b = e.body;
      const dx = b.x - x;
      const dy = b.y - y;
      const dz = b.z - z;
      if (dx * dx + dy * dy + dz * dz < r2) o.push(e);
    }
    return o;
  }
  /** Hücrenin üstüne, petek yüzeyine yerleştirir. o: world.cell çıktısı */
  stand(e: Ent, o: number[]) {
    const b = e.body;
    const s = MOVE[e.kind]!;
    Object.assign(b, {
      mode: Mode.walk,
      x: o[0]! + o[3]! * s.stand,
      y: o[1],
      z: o[2],
      vx: 0,
      vy: 0,
      vz: 0,
      nx: o[3],
      ny: 0,
      nz: 0,
      hx: 0,
      hy: 1,
      hz: 0,
      tag: Surf.comb,
      ref: Math.round((o[0]! - o[3]! * COMB.halfT - HIVE.x) / COMB.gap) + 1,
      air: 0,
      swim: 0,
    });
    e.inside = 1;
  }
  private onComb(e: Ent, side?: number) {
    const s = side ?? this.rng.pick([1, 2, 2, 3, 3, 4]);
    const i = s * CELLS_PER_SIDE + (24 + this.rng.int(48)) * COMB.cols + 8 + this.rng.int(44);
    this.stand(e, this.world.cell(i));
    return i;
  }
  private inNest(e: Ent) {
    const N = NEST;
    const b = e.body;
    const r = this.rng;
    Object.assign(b, {
      mode: Mode.walk,
      x: N.x + N.ax * -14 + r.range(-5, 5),
      z: N.z + N.az * -14 + r.range(-4, 4),
      y: this.world.nestY + 11,
      vx: 0,
      vy: 0,
      vz: 0,
      nx: 0,
      ny: 1,
      nz: 0,
      hx: N.ax,
      hy: 0,
      hz: N.az,
      air: 0,
    });
    this.world.nearest(b.x, b.y, b.z, hit);
    b.y += MOVE[Kind.hornet]!.stand - hit.d;
    e.inside = 1;
  }

  // ---- nüfus: botlar eksikleri tamamlar ----
  count2(kind: number, pred: (e: Ent) => boolean = () => true) {
    let n = 0;
    for (const e of this.ents) if (e.kind === kind && e.alive && pred(e)) n++;
    return n;
  }
  get hornetPlayers() {
    return this.count2(Kind.hornet, (e) => !!e.owner);
  }
  /** Oyuncu eşek arısı sayısı, bot arılarla birlikte toplam arının yedide birini aşamaz. */
  quota() {
    const bees = Math.max(this.count2(Kind.bee), this.minBees);
    return { cap: hornetCap(bees), have: this.hornetPlayers };
  }
  private role(): Role {
    const n: Partial<Record<Role, number>> = {};
    let all = 0;
    for (const e of this.ents)
      if (e.bot && e.isBee && e.alive) {
        n[e.bot.role] = (n[e.bot.role] ?? 0) + 1;
        all++;
      }
    let best: Role = 'forager';
    let bd = -1e9;
    for (const [r, k] of SHARE) {
      const d = k * (all + 1) - (n[r] ?? 0);
      if (d > bd) {
        bd = d;
        best = r;
      }
    }
    return best;
  }
  spawnBot(kind: number, role?: Role, far = false): Ent {
    const e = this.spawn(kind);
    const r = this.rng;
    if (kind === Kind.queen) {
      e.hp = 260;
      e.bot = new Brain(this, e, 'queen');
      this.onComb(e, 2);
      return e;
    }
    if (kind === Kind.hornet) {
      e.bot = new Brain(this, e, 'hornet');
      e.age = r.range(6, 28);
      this.inNest(e);
      e.bot.state = 'nest';
      e.bot.timer = r.range(4, 26);
      return e;
    }
    const R = role ?? this.role();
    e.bot = new Brain(this, e, R);
    e.age =
      R === 'cleaner'
        ? r.range(1, 3)
        : R === 'nurse'
          ? r.range(3, 11)
          : R === 'builder'
            ? r.range(12, 17)
            : R === 'guard'
              ? r.range(18, 21)
              : r.range(21, 36);
    e.energy = r.range(60, 95);
    e.jelly = r.range(0.3, 0.9);
    e.wax = r.range(0.2, 0.7);
    e.wear = clamp((e.age - 18) / 46) * r.range(0.5, 1);
    const out = R === 'forager' && far && this.sky.night < 0.4 && this.sky.cal.season < 2.9 && this.sky.rain < 0.2;
    if (out) {
      const a = r.range(0, 6.28);
      const d = r.range(90, 420);
      e.body.x = Math.cos(a) * d;
      e.body.z = HIVE.z + Math.abs(Math.sin(a)) * d + 90;
      e.body.y = this.world.height(e.body.x, e.body.z) + r.range(24, 50);
    } else this.onComb(e, e.bot.side);
    return e;
  }
  /** Saniyede bir: eksik arı, kraliçe ve bot eşek arılarını tamamlar; fazlalıkları görünmeden çeker. */
  private fill(all = false) {
    const want = Math.max(this.minBees, this.hornetPlayers * HORNET_RATIO);
    let bees = this.count2(Kind.bee);
    while (bees < want) {
      this.spawnBot(Kind.bee, undefined, all);
      bees++;
      if (!all) break;
    }
    if (bees > want) {
      const seen = (e: Ent) => {
        for (const c of this.clients) if (c.ent && c.ent.dist2(e.body) < 70 * 70) return true;
        return false;
      };
      const e =
        this.ents.find((x) => x.bot && x.isBee && !x.owner && !x.holder && !x.cling && x.up && !seen(x)) ??
        (bees > want + 6 ? this.ents.find((x) => x.bot && x.isBee && !x.owner && x.up) : undefined);
      if (e) this.remove(e);
    }
    if (this.colony.queenless <= 0 && !this.ents.some((e) => e.kind === Kind.queen && e.alive))
      this.spawnBot(Kind.queen);
    const s = this.sky.cal.season;
    const wild = this.hornets
      ? Math.max(0, Math.min(s > 0.9 && s < 2.8 ? 2 : 0, hornetCap(Math.max(bees, this.minBees))) - this.hornetPlayers)
      : 0;
    const have = this.count2(Kind.hornet, (e) => !e.owner);
    if (have < wild) this.spawnBot(Kind.hornet);
    else if (have > wild) {
      const e = this.ents.find((x) => x.isHornet && x.bot && !x.owner && x.inside > 0.5 && !x.clingers.size);
      if (e) this.remove(e);
    }
  }

  // ---- giriş, dönüş, ayrılış ----
  join(c: Client, m: Record<string, unknown>) {
    if (c.ent) return;
    const kind = m.kind === 1 ? Kind.hornet : Kind.bee;
    c.lang = m.lang === 'en' ? 'en' : 'tr';
    let token = typeof m.token === 'string' && m.token.length > 20 && m.token.length < 80 ? m.token : '';
    let p = token ? this.store.get(token) : null;
    let e = token ? this.owned.get(token) : undefined;
    if (e?.client) {
      const o = e.client;
      o.raw({ t: 'other' });
      o.ent = null;
      e.client = null;
      o.ws.close(1000, 'başka sekme');
    }
    if (e && p) p = e.owner!.profile;
    if (!e && [...this.clients].filter((x) => x.ent).length >= MAX_PLAYERS) {
      c.raw({ t: 'full' });
      return;
    }
    if (e && (e.kind !== kind || !e.alive)) {
      if (e.alive) this.park(e);
      else e.owner = null;
      this.owned.delete(token);
      e = undefined;
    }
    if (kind === Kind.hornet && !e) {
      const q = this.quota();
      if (q.have >= q.cap) {
        c.raw({ t: 'quota', ...q });
        return;
      }
    }
    if (!p) {
      token = this.store.token();
      p = {
        name: '',
        bee: null,
        hornet: null,
        meta: { lives: 0, best: 0, heir: null, trait: '', seen: 0, inv: this.store.invite(), card: null },
      };
    }
    p.name = cleanName(String(m.name ?? ''), p.name || (c.lang === 'en' ? 'Bee' : 'Arı'));
    p.meta.seen = Math.round(Date.now() / 1000);
    if (e) {
      e.bot = null;
      e.orphan = 0;
      e.queue = [];
      e.prevBtn = e.lastBtn = 0;
    } else {
      e = this.spawn(kind);
      e.owner = { token, profile: p };
      this.owned.set(token, e);
      this.enter(e, typeof m.with === 'string' ? m.with : '');
    }
    e.name = p.name;
    e.client = c;
    c.ent = e;
    c.known.clear();
    e.dash = 0;
    this.save(e);
    if (e.isBee) this.fill();
    c.raw({
      t: 'welcome',
      id: e.id,
      token,
      inv: p.meta.inv,
      protocol: PROTOCOL,
      digest: this.world.digest,
      tick: this.tick,
      now: this.now(),
      kind,
      yaw: this.viewYaw(e),
      lives: p.meta.lives,
    });
    c.raw(this.sky.message());
    c.raw(this.hazards.state());
    c.raw({ t: 'col', ...this.summary() });
    c.bin(this.flora.all());
    c.bin(this.colony.all());
    if (e.duty) send(this, e);
    e.tellMe();
    propose(this, e);
    {
      const v = e.isBee ? this.events.state() : null;
      if (v) c.raw(v);
    }
    if (p.meta.card) {
      c.raw({ t: 'missed', card: p.meta.card });
      p.meta.card = null;
    }
  }
  private viewYaw(e: Ent) {
    const b = e.body;
    return b.mode === Mode.cell || b.tag === Surf.comb
      ? Math.asin(clamp(b.mode === Mode.cell ? b.hx : b.nx, -1, 1))
      : Math.atan2(-b.hx, -b.hz);
  }
  /** Kayıtlı ömrü sürdürür ya da yeni bir ömür başlatır. */
  private enter(e: Ent, friend = '') {
    const p = e.owner!.profile;
    const old = e.isBee ? p.bee : p.hornet;
    const at = p.meta.at;
    p.meta.at = null;
    if (old) {
      e.load(old);
      if (e.hp <= 0) e.hp = 30;
      if (at && at.kind === e.kind && Date.now() - at.t < STAY * 1000) {
        Object.assign(e.body, at.body);
        if (e.body.mode === Mode.dance) e.body.mode = Mode.walk;
        else if (e.body.mode !== Mode.walk) Object.assign(e.body, { mode: Mode.fly, nx: 0, ny: 1, nz: 0, air: 1 });
      } else if (e.isBee) {
        this.onComb(e, this.rng.pick([2, 3]));
      } else this.inNest(e);
      if (e.inside > 0.5) {
        e.energy = Math.max(e.energy, 30);
        e.heat = Math.max(e.heat, 34);
      }
      if (e.isHornet && !e.stat.exit) firstDuty(this, e);
      else if (!e.duty) nextDuty(this, e);
      return;
    }
    const h = p.meta.heir;
    if (h) for (const j of JOBS) e.xp[j] = h[j] ?? 0;
    e.trait = p.meta.trait || '';
    e.born = Date.now();
    if (e.isHornet) {
      e.age = 0.2;
      this.inNest(e);
    } else this.birth(e, friend);
    firstDuty(this, e);
  }
  /** Kapalı bir kuluçka hücresinde uyanır. Besleyeni olan larva önceliklidir; arkadaş linkiyle gelen komşu hücrede doğar. */
  private birth(e: Ent, friend: string) {
    const C = this.colony;
    const pal = friend ? this.ents.find((x) => x.owner?.profile.meta.inv === friend && x !== e && x.isBee) : undefined;
    const home = pal ? this.world.cell(pal.cell >= 0 ? pal.cell : 2 * CELLS_PER_SIDE + 2000, []) : null;
    const sc = (i: number) => {
      const s = cSide(i);
      if (home) {
        if (pal!.cell >= 0 && s !== cSide(pal!.cell)) return -1e9;
        const c = this.world.cell(i);
        return -Math.hypot(c[1]! - home[1]!, c[2]! - home[2]!);
      }
      return s === 2 || s === 3
        ? (this.bonds.has(i) ? 6 : 0) + C.care[i]! * 0.4 - C.zone[i]! * 2 + this.rng.next()
        : -1e9;
    };
    let i = C.pick(Cell.brood, 160, sc);
    if (i < 0) i = C.pick(Cell.clean, 160, sc);
    if (i < 0) i = 2 * CELLS_PER_SIDE + 47 * COMB.cols + 30;
    C.set(i, Cell.brood, 0);
    const care = C.care[i]!;
    const c = this.world.cell(i);
    const b = e.body;
    const bond = this.bonds.get(i);
    e.cell = i;
    Object.assign(b, {
      mode: Mode.cell,
      x: c[0]! + c[3]! * CRADLE,
      y: c[1],
      z: c[2],
      vx: 0,
      vy: 0,
      vz: 0,
      nx: 0,
      ny: 1,
      nz: 0,
      hx: c[3],
      hy: 0,
      hz: 0,
      tag: Surf.comb,
      ref: cSide(i) >> 1,
    });
    e.inside = 1;
    e.energy = 52 + care * 3;
    e.heat = 34;
    e.jelly = 0.25;
    e.wax = 0.1;
    for (const j of JOBS) e.xp[j] += care * 0.6;
    if (bond && !bond.e.gone && bond.e.client) {
      bond.e.client.event({ t: 'bornfrom', by: e.owner?.profile.name ?? '', n: bond.n });
      this.gain(bond.e, 'nurse', 6);
      queueMicrotask(() => e.client?.event({ t: 'raised', by: bond.e.name }));
    }
    this.bonds.delete(i);
    if (pal) {
      e.friend = pal;
      queueMicrotask(() => {
        e.client?.event({ t: 'friend', id: pal.id, by: pal.name });
        pal.client?.event({ t: 'friend', id: e.id, by: e.name });
      });
    }
    // ilk besini verecek bakıcı yakında olsun
    const n = this.ents.find((x) => x.bot && x.isBee && x.up && x.bot.role === 'nurse' && !x.bot.greet);
    if (n) {
      const s = cSide(i);
      const row = Math.floor((i % CELLS_PER_SIDE) / COMB.cols);
      const col = i % COMB.cols;
      const at =
        s * CELLS_PER_SIDE +
        clamp(row + (row > 45 ? -9 : 9), 4, 76) * COMB.cols +
        clamp(col + (col > 30 ? -8 : 8), 4, 55);
      this.stand(n, this.world.cell(at));
      n.bot!.side = s;
      n.bot!.greet = e;
    }
  }
  emerge(e: Ent) {
    const c = this.world.cell(e.cell);
    if (e.cell >= 0 && this.colony.type(e.cell) === Cell.brood) this.colony.set(e.cell, Cell.dirty, 0);
    this.stand(e, c);
    e.setAct(Act.none);
    e.busy = 0;
    e.age = Math.max(e.age, 0.01);
    this.count(e, 'emerge', 1);
  }
  /** Oyuncunun ömrünü kaydedip arısını dünyadan çeker. */
  private park(e: Ent) {
    this.save(e);
    this.remove(e);
  }
  leave(c: Client) {
    this.clients.delete(c);
    const e = c.ent;
    c.ent = null;
    if (!e || e.client !== c) return;
    e.client = null;
    if (!e.alive) {
      e.owner = null;
      return;
    }
    this.save(e);
    e.queue = [];
    if (e.inside > 0.6 && e.hp > 0 && !e.holder) {
      this.park(e);
      return;
    }
    e.bot = new Brain(this, e, 'homing');
    e.orphan = 60;
    e.input = { ...e.input, wx: 0, wy: 0, wz: 0, btn: 0 }; // dışarıda koptu: 60 sn boyunca kendiliğinden eve döner
  }
  save(e: Ent) {
    const o = e.owner;
    if (!o) return;
    if (e.alive) {
      if (e.isBee) o.profile.bee = e.body.mode === Mode.cell ? null : e.save();
      else o.profile.hornet = e.save();
    }
    this.store.put(o.token, o.profile);
  }
  /** stay: sunucu yenileniyor. Bağlı oyuncular STAY saniye içinde dönerse bulundukları yerden sürdürür. */
  saveAll(stay = false) {
    for (const e of this.ents)
      if (e.owner && e.alive) {
        if (stay && e.client && e.hp > 0 && e.body.mode !== Mode.cell)
          e.owner.profile.meta.at = {
            t: Date.now(),
            kind: e.kind,
            body: { ...e.body } as unknown as Record<string, number>,
          };
        this.save(e);
      }
    this.store.setWorld('colony', { colony: this.colony.save(), nest: this.nest, at: this.now() });
  }

  message(c: Client, m: Record<string, unknown>) {
    const e = c.ent;
    switch (m.t) {
      case 'join':
        this.join(c, m);
        break;
      case 'reborn':
        if (e && !e.alive && e.owner) {
          const p = e.owner.profile;
          const tr = String(m.trait ?? '');
          p.meta.trait =
            (TRAITS as readonly string[]).includes(tr) ||
            ((PERKS as readonly string[]).includes(tr) && e.perks.includes(tr))
              ? tr
              : '';
          const token = e.owner.token;
          e.owner = null;
          e.client = null;
          c.ent = null;
          this.owned.delete(token);
          this.store.put(token, p);
          this.join(c, { token, name: p.name, kind: m.kind === 1 ? 1 : 0, lang: c.lang });
        }
        break;
      case 'sig':
        if (e?.up) {
          const k = Number(m.k);
          const now = this.time;
          if (!(k >= 0 && k < SIGNALS.length) || now - c.sigAt < 1.2) return;
          c.sigAt = now;
          this.signal(e, SIGNALS[k]!, k);
        }
        break;
      case 'giveup':
        if (e?.alive && e.hp <= 0) this.die(e, e.lastBy);
        break;
      case 'skip':
        if (e && this.time - c.skipAt > 4 && skip(this, e)) c.skipAt = this.time;
        break;
      case 'take':
        if (e && Number.isInteger(m.i)) take(this, e, m.i as number);
        break;
      case 'pick':
        if (e && typeof m.k === 'string') pick(this, e, m.k);
        break;
      case 'help':
        if (e?.alive && e.hp <= 0 && this.time - c.helpAt > 8) {
          c.helpAt = this.time;
          this.sos(e);
          this.aid(e);
        }
        break;
      case 'code':
        if (e?.owner && this.time - c.codeAt > 5) {
          c.codeAt = this.time;
          this.save(e);
          c.raw({ t: 'code', code: this.store.code(e.owner.token) });
        }
        break;
      case 'recover': {
        if (Date.now() - c.recoverAt < 1500) return;
        c.recoverAt = Date.now();
        const t = this.store.recover(String(m.code ?? ''));
        c.raw({ t: 'recovered', token: t });
        if (!t) c.strikes += 3;
        break;
      }
      case 'peek': {
        const p = typeof m.token === 'string' ? this.store.get(m.token) : null;
        const sum = (o: any) => (o ? { age: +Number(o.age).toFixed(1), hp: Math.round(o.hp) } : null);
        c.raw({
          t: 'peek',
          me: p ? { name: p.name, bee: sum(p.bee), hornet: sum(p.hornet), lives: p.meta.lives } : null,
          quota: this.quota(),
          players: [...this.clients].filter((x) => x.ent).length,
          now: this.now(),
          col: this.summary(),
        });
        break;
      }
      case 'dev':
        if (process.env.DEV === '1' && e) this.dev(e, m);
        break;
    }
  }
  /** Feromon çarkı: yakındaki oyuncular görür, botlar tepki verir. */
  private signal(e: Ent, name: string, k: number) {
    const b = e.body;
    for (const c of this.clients)
      if (c.ent && c.ent.isHornet === e.isHornet && c.ent.dist2(b) < 320 * 320)
        c.event({ t: 'sig', id: e.id, k, x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z) });
    if (e.isHornet) return;
    if (name === 'danger') this.combat.alarm(b.x, b.y, b.z, e);
    if (name === 'food' || name === 'come') {
      let n = 0;
      for (const o of this.near(b.x, b.y, b.z, 220))
        if (o.bot?.role === 'forager' && n++ < 5) {
          o.bot.tip = name === 'food' && e.site ? e.site : { x: b.x, z: b.z, sp: e.site?.sp ?? 0, q: 5 };
          o.bot.visits = 0;
          if (o.bot.state === 'go') o.bot.state = 'seek';
        }
    }
  }
  /** Yalnız DEV=1 iken: testler için ışınlanma ve durum değiştirme. */
  private dev(e: Ent, m: Record<string, any>) {
    if (m.tp) {
      Object.assign(e.body, {
        x: m.tp[0],
        y: m.tp[1],
        z: m.tp[2],
        vx: 0,
        vy: 0,
        vz: 0,
        mode: m.mode ?? Mode.fly,
        air: 1,
        swim: 0,
      });
    }
    if (m.set) Object.assign(e, m.set);
    if (m.offset !== undefined) this.offset = Number(m.offset);
    if (m.wx !== undefined) this.sky.force = m.wx as string;
    if (m.cell !== undefined) this.stand(e, this.world.cell(Number(m.cell)));
    if (m.kill) {
      e.cause = m.kill;
      e.lastBy = null;
      this.die(e, null);
    }
    if (m.hurt) this.combat.hurt(e, m.hurt, null, 'hornet');
    if (m.slay) {
      const o = this.wild.nearest([Number(m.slay)], e);
      if (o) this.combat.hurt(o, 9999, e, 'sting');
    }
    if (m.offer) offer(this, e);
    if (m.perk) earn(this, e);
    if (m.event) this.events.start(m.event as EventKind);
    if (m.beast) {
      const w = this.wild.spawn(Number(m.beast), Number(m.zone ?? 0), true);
      if (w && m.at) {
        Object.assign(w.e.body, { x: e.body.x + m.at[0], y: e.body.y + m.at[1], z: e.body.z + m.at[2] });
        w.hx = w.e.body.x;
        w.hy = w.e.body.y;
        w.hz = w.e.body.z;
        w.ref = m.ref ?? w.ref;
      }
    }
    if (typeof m.duty === 'string') force(this, e, m.duty);
    else if (m.duty) nextDuty(this, e);
    if (m.hornet) {
      const h = this.spawnBot(Kind.hornet);
      Object.assign(h.body, {
        x: e.body.x + m.hornet[0],
        y: e.body.y + m.hornet[1],
        z: e.body.z + m.hornet[2],
        mode: Mode.fly,
        air: 1,
      });
      if (m.still) h.bot!.role = 'idle';
      if (m.chase) h.bot!.hunt(e, Number(m.chase));
    }
    if (m.spray) {
      this.hazards.spray = { on: true, warn: this.time + 1, until: this.time + 60, day: this.sky.cal.dayIndex };
      this.broadcast({ t: 'spray', on: 1, s: 1 });
    }
  }

  // ---- çevre ----
  /** Yağmurdan korunaklı mı: ağaç tacının altı. */
  sheltered(x: number, y: number, z: number) {
    for (const t of this.world.trees)
      if ((t.x - x) ** 2 + (t.z - z) ** 2 < (t.pine ? 70 : 120) ** 2 && y < t.y + t.h * 0.5) return true;
    const dx = x;
    const dz = z + 700;
    return dx * dx + dz * dz < 190 * 190;
  }
  /** Kovan içi sıcaklık. Kışın salkımın merkezi sıcak, kenarı soğuktur. */
  homeTemp(e: Ent) {
    if (e.isHornet) return e.inside > 0.5 && Math.abs(e.body.x - NEST.x) < 90 ? 30 : this.colony.temp - 1;
    const c = this.colony.temp - 1;
    const k = clamp((12 - this.sky.temp) / 10);
    if (k <= 0) return c;
    const b = e.body;
    const d = Math.hypot(b.x - HIVE.x, b.y - this.world.hiveY - 8, b.z - HIVE.z);
    return lerp(c, Math.max(this.sky.temp + 7, c - Math.max(0, d - 5) * 1.15), k);
  }

  // ---- ilerleme ----
  gain(e: Ent, j: Job, v: number) {
    if (e.has('wise')) v *= 1.15;
    const a = e.level(j);
    e.xp[j] += v;
    const b = e.level(j);
    if (b > a) {
      e.client?.event({ t: 'level', job: j, lv: b });
      if (!e.bot) for (let i = a; i < b; i++) earn(this, e);
    }
  }
  count(e: Ent, k: string, v: number) {
    e.stat[k] = (e.stat[k] ?? 0) + v;
    if (e.duty) progress(this, e, k, v);
  }
  /** Larvayı besleyen, ondan doğacak oyuncuyla bağ kurar. */
  bond(e: Ent, cell: number) {
    if (e.bot) return;
    const o = this.bonds.get(cell);
    this.bonds.set(cell, { e, n: (o?.e === e ? o.n : 0) + 1 });
    if (this.bonds.size > 600) this.bonds.delete(this.bonds.keys().next().value!);
  }
  feedNest(e: Ent) {
    e.prey = 0;
    this.nest.sugar = Math.min(200, this.nest.sugar + 42);
    this.nest.fed++;
    e.energy = Math.min(100, e.energy + 18);
    this.gain(e, 'nurse', 6);
    this.count(e, 'nestfood', 1);
  }

  // ---- yaralanma, kurtarma, ölüm ----
  fall(o: Ent, by: Ent | null) {
    if (!o.alive) return;
    o.hp = 0;
    o.streak = 0;
    o.offers = [];
    o.cargo = 0;
    this.combat.drop(o, true);
    this.combat.release(o);
    for (const c of [...o.clingers]) this.combat.release(c);
    if (o.kind !== Kind.bee || o.cause === 'age') {
      this.die(o, by);
      return;
    }
    o.downT = o.owner ? DOWN_S : DOWN_BOT_S;
    o.setAct(Act.none);
    o.web = -1;
    o.prog = 0;
    if (!o.holder) o.body.mode = Mode.down;
    o.client?.event({ t: 'down', c: o.cause, s: o.downT });
    if (o.owner) this.sos(o);
  }
  /** Yaralı oyuncunun yardım çağrısı: çevredeki arı oyunculara işaret düşer. */
  private sos(o: Ent) {
    for (const c of this.clients)
      if (c.ent && c.ent !== o && c.ent.isBee && c.ent.dist2(o.body) < 500 * 500)
        c.event({
          t: 'sos',
          id: o.id,
          by: o.name,
          x: Math.round(o.body.x),
          y: Math.round(o.body.y),
          z: Math.round(o.body.z),
        });
    for (const c of this.clients)
      if (c.ent && c.ent !== o && c.ent.dist2(o.body) < 500 * 500) call(this, c.ent, 'rescue', o, o.downT);
  }
  /** Yardım çağıran yaralı oyuncuya yakındaki iki bot arı gelir; uzakta yalnız kalan yalnızdır. */
  private aid(o: Ent, R = 700, n = 2) {
    const b = o.body;
    const side = (x: Ent) => x.body.tag === b.tag && x.body.ref === b.ref && x.body.nx * b.nx > 0.5;
    const L = this.ents
      .filter(
        (x) =>
          x.bot &&
          x.isBee &&
          !x.owner &&
          x.up &&
          !x.holder &&
          !x.cling &&
          x.hp > 40 &&
          x.energy > 25 &&
          x.bot.role !== 'idle' &&
          x.bot.help !== o &&
          x.dist2(b) < R * R &&
          (o.inside < 0.5 || side(x)),
      )
      .sort((p, q) => p.dist2(b) - q.dist2(b));
    let have = this.ents.filter((x) => x.bot?.help === o).length;
    const was = have;
    for (const x of L)
      if (have < n && !x.bot!.help) {
        x.bot!.rescue(o);
        have++;
      }
    if (have > was || !have) o.client?.event({ t: 'coming', n: have });
  }
  revive(o: Ent, by: Ent) {
    if (!o.alive || o.hp > 0) return;
    o.hp = 45;
    o.energy = Math.max(o.energy, 40);
    o.heat = Math.max(o.heat, 33);
    o.wet *= 0.4;
    o.body.mode = Mode.walk;
    o.setAct(Act.none);
    o.lastHurt = this.time;
    this.gain(by, 'nurse', 14);
    this.count(by, 'rescue', 1);
    o.client?.event({ t: 'saved', by: by.name });
    by.client?.event({ t: 'rescued', by: o.name });
  }
  die(o: Ent, by: Ent | null) {
    if (!o.alive) return;
    this.combat.drop(o, true);
    if (o.holder) {
      o.holder.holding = null;
      o.holder = null;
    }
    this.combat.release(o);
    for (const c of [...o.clingers]) this.combat.release(c);
    o.body.mode = Mode.dead;
    o.hp = 0;
    o.web = -1;
    o.setAct(Act.none);
    o.downT = 22;
    if (o.isBee) this.colony.lose(1);
    if (o.kind > Kind.bird) this.slain(o, by);
    else if (by && by !== o) this.count(by, 'kill', 1);
    if (o.kind === Kind.queen) {
      this.colony.queenless = 480;
      this.broadcast({ t: 'colony', e: 'queendead' });
    }
    if (!o.owner) return;
    const p = o.owner.profile;
    const card = this.card(o, by);
    p.meta.lives++;
    p.meta.best = Math.max(p.meta.best, o.age);
    p.meta.heir = Object.fromEntries(JOBS.map((j) => [j, Math.round(o.xp[j] * 0.25 * 10) / 10]));
    if (o.isBee) p.bee = null;
    else p.hornet = null;
    if (o.client) o.client.event({ t: 'death', card });
    else {
      p.meta.card = card;
    }
    this.store.put(o.owner.token, p);
    if (!o.client) {
      this.owned.delete(o.owner.token);
      o.owner = null;
    }
  }
  /** Avlanan canlı: son 25 saniyede vuran herkes payını alır. */
  private slain(o: Ent, by: Ent | null) {
    const s = WILD[o.kind]!;
    for (const [e, t] of o.hitters) {
      if (e.gone || !e.alive || this.time - t > 25) continue;
      this.count(e, s.key, 1);
      this.count(e, 'hunt', 1);
      this.gain(e, 'guard', s.xp);
      e.energy = Math.min(100, e.energy + (e.isHornet ? 14 : 6));
      this.events.did(e, 'kill', o.kind, 1);
      if (o.kind === Kind.grub && e === by && e.isHornet && !e.holding) {
        e.prey = 1;
        e.preyId = o.id;
      }
      e.client?.event({ t: 'slain', k: o.kind, xp: s.xp, own: e === by ? 1 : 0 });
    }
    o.hitters.clear();
  }
  /** Yaşam Kartı verisi. */
  card(o: Ent, by: Ent | null = null) {
    const s = o.stat;
    const r = (k: string, d = 0) => +(s[k] ?? 0).toFixed(d);
    const top = JOBS.reduce((a, b) => (o.xp[b] > o.xp[a] ? b : a));
    return {
      name: o.name,
      kind: o.kind,
      cause: o.cause || 'age',
      by: by?.name ?? '',
      age: +o.age.toFixed(1),
      full: o.age >= LIFE_DAYS,
      gen: this.colony.generation,
      job: top,
      lv: JOBS.map((j) => o.level(j)),
      flowers: r('flowers'),
      nectar: r('nectar'),
      pollen: r('pollen'),
      fed: r('feed'),
      clean: r('clean'),
      built: r('build'),
      honey: r('honey'),
      dances: r('dance'),
      rescues: r('rescue'),
      balls: r('ball'),
      prey: r('prey'),
      km: +((s.dist ?? 0) / 1000).toFixed(2),
      trait: o.trait,
      perks: o.perks,
      hunts: r('hunt'),
      life: (o.owner?.profile.meta.lives ?? 0) + 1,
      date: Math.round(Date.now() / 1000),
    };
  }

  // ---- sallanma dansı ----
  private startDance(e: Ent) {
    const b = e.body;
    const W = this.world;
    const s = e.site;
    if (!s || b.tag !== Surf.comb || b.mode !== Mode.walk || Math.abs(b.nx) < 0.8) {
      if (e.pressed(Btn.dance)) e.client?.notify('nodance', e);
      return;
    }
    const y = b.y - W.hiveY;
    if (y > COMB.top - 4.5 || y < COMB_BOTTOM + 4.5 || Math.abs(b.z - HIVE.z) > COMB.halfZ - 4.5) {
      e.client?.notify('danceroom', e);
      return;
    }
    const sun = sunDir(this.sky.cal.day);
    b.mode = Mode.dance;
    b.vx = bearing(s.x - HIVE.x, s.z - HIVE.z) - bearing(sun[0], sun[2]);
    b.vy = 0;
    b.vz = DANCE.dur(Math.hypot(s.x - HIVE.x, s.z - HIVE.z));
    e.circuits = 0;
    e.setAct(Act.waggle);
  }
  private dancing(e: Ent) {
    const b = e.body;
    const P = b.vz + DANCE.back;
    const s = e.site;
    const i = e.input;
    if (
      !s ||
      e.hp <= 0 ||
      e.pressed(Btn.dance) ||
      e.pressed(Btn.up) ||
      (e.client && Math.hypot(i.wx, i.wy, i.wz) > 0.6 && b.vy > 0.6)
    ) {
      b.mode = Mode.walk;
      b.vx = b.vy = b.vz = 0;
      e.setAct(Act.none);
      return;
    }
    const run = b.vy % P < b.vz;
    const a = run ? Act.waggle : Act.danceTurn;
    if (e.act !== a) e.setAct(a);
    const k = Math.floor(b.vy / P);
    if (k <= e.circuits) return;
    e.circuits = k;
    let n = 0;
    for (const o of this.near(b.x, b.y, b.z, 14)) {
      if (o === e || !o.isBee || !o.up || o.body.tag !== Surf.comb || o.body.nx * b.nx < 0.5) continue;
      const d = o.dist2(b);
      if (o.client) {
        if (d < 4.2 * 4.2) {
          n++;
          o.client.event({ t: 'dance', by: e.name, x: Math.round(s.x), z: Math.round(s.z), sp: s.sp, k });
          this.gain(o, 'forager', 1);
          this.count(o, 'follow', 1);
        }
      } else if (o.bot?.role === 'forager' && n < 3 && !o.bot.tip) {
        o.bot.tip = { ...s };
        o.bot.visits = 0;
        n++;
      }
    }
    this.gain(e, 'forager', 1 + n * 1.5);
    if (k === 2) this.count(e, 'dance', 1);
    if (n) e.client?.event({ t: 'followers', n });
  }

  // ---- döngü ----
  broadcast(o: unknown) {
    for (const c of this.clients) if (c.ent) c.event(o);
  }
  summary() {
    const top = this.ents
      .filter((e) => e.owner && e.isBee && e.alive)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((e) => ({ id: e.id, n: e.name, s: Math.round(e.score) }));
    return {
      ...this.colony.summary(),
      bees: this.count2(Kind.bee),
      hornets: this.count2(Kind.hornet),
      players: [...this.clients].filter((c) => c.ent).length,
      nest: Math.round(this.nest.sugar),
      top,
    };
  }
  private move(e: Ent, i: NetInput) {
    e.prevBtn = e.lastBtn;
    e.lastBtn = i.btn;
    e.input = i;
    if (e.kind > Kind.queen) return;
    const v = this.env;
    v.speed = e.speed;
    v.canFly = e.canFly;
    v.windX = this.sky.windX;
    v.windZ = this.sky.windZ;
    v.dash = e.dash;
    const d = e.body.dash;
    stepMove(e.body, i, v, DT);
    if (e.body.dash > d) {
      e.energy = Math.max(0, e.energy - DASH.energy);
      this.count(e, 'dash', 1);
    }
  }
  /** Bir girdi adımına bağlı işler: dans, dövüş. Düğme basışı girdiyle birlikte değerlendirilir. */
  private buttons(e: Ent, dt: number) {
    const b = e.body;
    if (b.mode === Mode.dance) this.dancing(e);
    else if (e.isBee && e.pressed(Btn.dance) && b.mode === Mode.walk) this.startDance(e);
    this.combat.step(e, dt);
  }
  step() {
    this.tick++;
    this.time += DT;
    const t = this.now();
    const S = this.sky;
    S.step(DT, t);
    if (this.tick % 30 === 1) this.world.setSeason(S.cal.season);
    this.flora.step(S.cal.season, S.night, S.rain);
    for (const e of [...this.ents]) {
      if (e.gone) continue;
      const b = e.body;
      if (b.mode === Mode.dead) {
        stepMove(b, e.input, this.env, DT);
        e.downT -= DT;
        if (e.downT <= 0 && !e.client) this.remove(e);
        else e.queue.length = 0;
        e.record(this.tick);
        continue;
      }
      if (e.bot) {
        if ((this.tick + e.id) % 4 === 0) e.bot.think(DT * 4);
        this.move(e, e.input);
        this.buttons(e, DT);
        if (e.orphan > 0) {
          e.orphan -= DT;
          if (e.inside > 0.8 || e.orphan <= 0) {
            if (e.hp > 0) this.park(e);
            continue;
          }
        }
      } else if (e.client) {
        // oyuncu kendi girdi akışıyla ilerler; bütçe hız hilesini önler
        e.budget = Math.min(e.budget + 1, 10);
        let n = 0;
        while (e.queue.length && e.budget >= 1) {
          const i = e.queue.shift()!;
          this.move(e, i);
          e.ack = i.seq;
          e.budget--;
          n++;
          this.buttons(e, DT);
        }
        e.idle = n ? 0 : e.idle + DT;
        if (e.idle > 0.6) {
          this.move(e, { ...e.input, wx: 0, wy: 0, wz: 0, btn: 0 });
          this.buttons(e, DT);
        }
      }
      if (e.gone) continue;
      live(this, e, DT);
      if (!e.alive || e.gone) continue;
      if (b.mode === Mode.down && e.hp > 0 && e.kind <= Kind.queen) {
        this.world.nearest(b.x, b.y, b.z, hit);
        if (hit.d < MOVE[e.kind]!.stand + 0.35) b.mode = Mode.walk;
      }
      if (b.mode === Mode.cell) {
        const c = this.world.cell(e.cell);
        b.x = c[0]! + c[3]! * (CRADLE + 0.72 * clamp(e.work));
      }
      if (e.kind <= Kind.hornet) {
        if ((this.tick + e.id) % 3 === 0) this.acts.resolve(e);
        this.acts.run(e, DT);
      }
      e.actT += DT;
      if (e.actUntil > 0 && e.actT > e.actUntil) e.setAct(Act.none);
      const was = e.inside;
      e.inside = Math.max(this.world.inHive(b.x, b.y, b.z), this.world.inNest(b.x, b.y, b.z));
      if (was > 0.3 && e.inside <= 0.3 && !e.bot) this.count(e, 'exit', 1);
      if (e.client) reach(this, e);
      e.record(this.tick);
    }
    this.hazards.step(DT);
    this.wild.step(DT);
    if (this.tick % 30 === 22) this.events.step();
    if (S.changed || this.tick % 240 === 0) {
      S.changed = false;
      this.broadcast(S.message());
    }
    if (this.tick % 10 === 0) {
      this.colony.step(1 / 3, { season: S.cal.season, night: S.night, rain: S.rain, air: S.temp });
      this.nest.sugar = Math.max(0, Math.min(200, this.nest.sugar + 0.03 - this.nest.sugar * 0.0002));
      if (this.clients.size) {
        const d = this.flora.delta();
        const q = this.colony.delta();
        for (const c of this.clients)
          if (c.ent) {
            if (d) c.bin(d);
            if (q) c.bin(q);
          }
      } else {
        this.flora.delta();
        this.colony.dirtySet.clear();
      }
    }
    if (this.tick % 30 === 15) {
      this.fill();
      for (const c of this.clients)
        if (c.ent) {
          c.ent.tellMe();
          review(this, c.ent);
        }
    }
    if (this.tick % 60 === 20 && this.clients.size) this.broadcast({ t: 'col', ...this.summary() });
    if (this.tick % 900 === 450) this.saveAll();
    if (this.clients.size) {
      for (const e of this.ents) e.refresh();
      for (const c of this.clients) if ((this.tick + c.phase) % SNAP_EVERY === 0) c.snapshot(this.ents);
    } // istemciler tiklere bölünür: yazma yükü tek tikte toplanmaz
  }
  selfState(e: Ent): SelfState {
    const b = e.body;
    const f =
      (e.canFly ? Flag.canFly : 0) |
      (e.inside > 0.5 ? Flag.inside : 0) |
      (e.sheltered ? Flag.sheltered : 0) |
      (e.site && b.tag === Surf.comb && b.mode === Mode.walk ? Flag.danceReady : 0) |
      (this.combat.alarms.some((a) => this.time - a.t < 8) ? Flag.alarm : 0) |
      (e.prey > 0 ? Flag.prey : 0) |
      (e.holding ? Flag.holding : 0) |
      (e.holder ? Flag.held : 0) |
      (e.web >= 0 ? Flag.web : 0) |
      (e.dash > 0 ? Flag.dash : 0) |
      (e.has('quick') ? Flag.quick : 0) |
      (e.cargo > 0 ? Flag.cargo : 0);
    return {
      ...b,
      ack: e.ack,
      id: e.id,
      act: e.act,
      actAge: Math.min(e.actT, 16),
      speed: e.speed,
      windX: this.sky.windX,
      windZ: this.sky.windZ,
      flags: f,
      energy: e.energy,
      heat: e.heat,
      hp: Math.min(100, e.hp),
      wear: e.wear,
      nectar: e.nectar,
      pollen: e.pollen,
      pollenSp: e.pollenSp,
      water: e.water,
      resin: e.resin,
      wax: e.wax,
      jelly: e.jelly,
      wet: e.wet,
      age: e.age,
      hint: e.hint,
      hintRef: e.hintRef,
      prog: e.hp <= 0 ? clamp(e.downT / DOWN_S) : e.prog,
      sweet: e.sweet,
      wide: e.wide,
      pace: e.pace,
      spent: e.spent ? 1 : 0,
      meter: e.meter,
      clingers: e.clingers.size,
    } as SelfState;
  }
  stats() {
    const a = [...this.tickMs].sort((p, q) => p - q);
    return {
      players: [...this.clients].filter((c) => c.ent).length,
      ents: this.ents.length,
      tickAvg: a.reduce((p, q) => p + q, 0) / a.length,
      tickP99: a[Math.floor(a.length * 0.99)]!,
      calendar: calendar(this.now()),
      colony: this.colony.summary(),
    };
  }
}
void FLOWERS;

export type { Profile };
