// Sunucudaki tek bir canlı: oyuncu, bot, kraliçe ya da avcı.

import { Act, Mode } from '../shared/actions.ts';
import { DASH, JOB_AGE, type Job, Kind } from '../shared/constants.ts';
import { type Body, newBody } from '../shared/move.ts';
import { angQ, EntFlag, type NetEnt, type NetInput, octEnc, packLook, posQ, surfBasis } from '../shared/protocol.ts';
import { clamp } from '../shared/rng.ts';
import { WILD } from '../shared/wild.ts';
import type { Brain } from './bots.ts';
import type { Client } from './client.ts';
import { adopt, type Duty } from './duty.ts';
import type { Profile } from './persist.ts';

/** En son verimli besin yeri: dansla anlatılır. */
export interface Site {
  x: number;
  z: number;
  sp: number;
  q: number;
}
export const neutral = (): NetInput => ({ seq: 0, wx: 0, wy: 0, wz: 0, yaw: 0, pitch: 0, btn: 0 });
export const HIST = 32;
/** Oyuncunun kalıcı kimliği; bağlantı kopsa da arıda kalır. */
export interface Owner {
  token: string;
  profile: Profile;
}
/** Kaydedilen beden alanları. */
const KEEP = [
  'energy',
  'heat',
  'hp',
  'wear',
  'wet',
  'age',
  'nectar',
  'pollen',
  'pollenSp',
  'water',
  'resin',
  'wax',
  'jelly',
  'dust',
  'prey',
  'trait',
  'site',
  'born',
  'perks',
  'picks',
] as const;
/** Türlerin tam canı; yazılmayan 100'dür. */
export const MAX_HP: Record<number, number> = {
  [Kind.queen]: 260,
  [Kind.spider]: 60,
  ...Object.fromEntries(Object.entries(WILD).map(([k, s]) => [k, s.hp])),
};

export class Ent {
  id: number;
  kind: number;
  name = '';
  look2 = 0;
  body: Body;
  client: Client | null = null;
  bot: Brain | null = null;
  gone = false;
  input: NetInput = neutral();
  prevBtn = 0;
  lastBtn = 0;
  queue: NetInput[] = [];
  ack = 0;
  budget = 4;
  idle = 0;
  act = 0;
  actT = 0;
  actUntil = 0;
  // ---- yaşamsal değerler ----
  energy = 85;
  heat = 36;
  hp = 100;
  wear = 0;
  wet = 0;
  age = 0;
  speed = 1;
  canFly = true;
  inside = 0;
  sheltered = false;
  // ---- yükler (0..1) ----
  nectar = 0;
  pollen = 0;
  pollenSp = 0;
  water = 0;
  resin = 0;
  wax = 0;
  jelly = 0;
  dust = 0;
  hint = 0;
  hintRef = 0;
  prog = 0;
  meter = 0;
  alarm = 0;
  flags = 0;
  // ---- etkileşim ----
  holder: Ent | null = null;
  holding: Ent | null = null;
  cling: Ent | null = null;
  clingers = new Set<Ent>();
  struggle = 0;
  downT = 0;
  lastHurt = -99;
  cool = 0;
  stun = 0;
  core = 33;
  prey = 0;
  preyId = 0;
  venom = 0;
  lastBy: Ent | null = null;
  web = -1;
  warned = false; /** bot avcının peşine düştüğü son an */
  hunted = -1e9;
  heldT = 0;
  clingT = 0;
  off: number[] = [0, 0, 0];
  // ---- atılış, karşı vuruş, yetenek ----
  /** atılışın bekleme süresi; 0 = şu an atılamaz */ dash = 0; /** bu ana dek vuruş güçlüdür */
  riposte = -1;
  perks: string[] = []; /** seçilmeyi bekleyen yetenek sayısı ve sunulanlar */
  picks = 0;
  choice: string[] = []; /** görev serisi */
  streak = 0;
  offers: Duty[] = [];
  offerT = 0;
  cargo = 0; /** vuranlar: avın payı */
  hitters = new Map<Ent, number>();
  // ---- iş, görev ve kimlik ----
  /** timed work: start and width of the bright zone, ring speed, well-timed releases in a row; the key has to be released before the next unit; what the current press is working on and for how long: hint, target, s */ sweet = 0;
  wide = 0;
  pace = 0;
  fine = 0;
  spent = false;
  doing: [number, number, number] | null = null;
  work = 0;
  flow = 0;
  lastFlower = -1;
  stat: Record<string, number> = {};
  duty: Duty | null = null; /** görevin koşulsuz kaldığı süre, sn */
  wait = 0; /** son verilen işler, son keşif yeri, acil çağrıların anı */
  past: string[] = [];
  lastZone = -1;
  called: Record<string, number> = {};
  trait = '';
  owner: Owner | null = null; /** bağlantısı kopan oyuncu için geri sayım */
  orphan = 0;
  cell = -1;
  friend: Ent | null = null;
  circuits = 0;
  private fedT = 0;
  private fedWho = -1;
  private meSent = '';
  private meters = 0;
  busy = 0; /** bitkin oyuncu: petekte başka iş önerilmez, yalnız yemek ya da dinlenmek */
  weak = false;
  cause = '';
  site: Site | null = null;
  xp: Record<Job, number> = { cleaner: 0, nurse: 0, builder: 0, guard: 0, forager: 0 };
  hist = new Float32Array(HIST * 3);
  private look = 0;
  net: NetEnt;
  born = Date.now();
  constructor(id: number, kind: number) {
    this.id = id;
    this.kind = kind;
    this.body = newBody(kind);
    this.look2 = (id * 37) & 255;
    this.net = {
      id,
      kind,
      name: '',
      look2: this.look2,
      px: 0,
      py: 0,
      pz: 0,
      mode: 0,
      act: 0,
      actAge: 0,
      o0: 0,
      o1: 0,
      o2: 0,
      look: 0,
      hp: 0,
      flags: 0,
    };
  }
  get isBee() {
    return this.kind === Kind.bee;
  }
  get isHornet() {
    return this.kind === Kind.hornet;
  }
  get alive() {
    return this.body.mode !== Mode.dead;
  }
  get up() {
    return this.body.mode !== Mode.dead && this.body.mode !== Mode.down;
  }
  /** İlk ömrünün ilk günlerindeki oyuncu: iğnesini kullanmadıkça bot eşek arıları ona dokunmaz. */
  get rookie() {
    return !!this.owner && this.owner.profile.meta.lives === 0 && this.age < 3 && !this.stat.sting;
  }
  /** Yeni basılan düğmeler. */
  pressed(b: number) {
    return (this.input.btn & b) !== 0 && (this.prevBtn & b) === 0;
  }
  held(b: number) {
    return (this.input.btn & b) !== 0;
  }
  /** Doğuştan gelen ya da seçilen yetenek. */
  has(p: string) {
    return this.trait === p || this.perks.includes(p);
  }
  get maxHp() {
    return MAX_HP[this.kind] ?? 100;
  }
  /** Kursak çarpanı. */
  get cap() {
    return this.has('crop') ? 1.2 : 1;
  }
  get dashCool() {
    return this.has('quick') ? DASH.quick : DASH.cool;
  }
  get score() {
    const x = this.xp;
    return x.cleaner + x.nurse + x.builder + x.guard + x.forager;
  }
  /** Ağızdan beslenme: kimin beslediği bir kez bildirilir. */
  fedBy(e: Ent, dt: number) {
    this.fedT += dt;
    if (this.fedT > 0.6 && this.fedWho !== e.id) {
      this.fedWho = e.id;
      this.fedT = 0;
      this.client?.event({ t: 'fed', by: e.name });
    }
  }
  /** Katedilen yol (cm). */
  travel(dt: number) {
    const b = this.body;
    this.meters += Math.hypot(b.vx, b.vy, b.vz) * dt;
    if (this.meters > 500) {
      this.stat.dist = (this.stat.dist ?? 0) + this.meters / 100;
      this.meters = 0;
    }
  }
  save() {
    const o: Record<string, unknown> = { xp: this.xp, stat: this.stat, duty: this.duty };
    for (const k of KEEP) o[k] = this[k];
    return o;
  }
  load(o: any) {
    for (const k of KEEP) if (o[k] !== undefined) (this as any)[k] = o[k];
    this.xp = { ...this.xp, ...o.xp };
    this.stat = { ...o.stat };
    this.duty = o.duty ?? null;
    adopt(this);
  }
  /** Saniyede bir: ustalık, besin yeri ve görev özeti (yalnız değiştiyse). */
  tellMe() {
    const c = this.client;
    if (!c) return;
    const m = {
      t: 'me',
      xp: Object.values(this.xp).map((v) => Math.round(v)),
      trait: this.trait,
      perks: this.perks,
      picks: this.picks,
      streak: this.streak,
      site:
        this.site && this.site.q > 1.5
          ? { x: Math.round(this.site.x), z: Math.round(this.site.z), sp: this.site.sp }
          : 0,
    };
    const s = JSON.stringify(m);
    if (s === this.meSent) return;
    this.meSent = s;
    c.event(m);
  }
  /** Ustalık düzeyi 0..5 (kare kök eğrisi). */
  level(j: Job) {
    return Math.min(5, Math.floor(Math.sqrt(this.xp[j] / 12)));
  }
  /** İş hızı: yaşına uygun iş daha verimli, ustalık hızlandırır. */
  skill(j: Job) {
    const r = JOB_AGE[j];
    const fit = this.age >= r[0] - 0.5 && this.age <= r[1] + 0.5 ? 1 : 0.72;
    return fit * (1 + 0.1 * this.level(j));
  }
  setAct(a: number, until = 0) {
    if (this.act !== a) {
      this.act = a;
      this.actT = 0;
    }
    this.actUntil = until;
  }
  dist2(o: { x: number; y: number; z: number }) {
    const b = this.body;
    const x = b.x - o.x;
    const y = b.y - o.y;
    const z = b.z - o.z;
    return x * x + y * y + z * z;
  }
  record(tick: number) {
    const i = (tick % HIST) * 3;
    const b = this.body;
    this.hist[i] = b.x;
    this.hist[i + 1] = b.y;
    this.hist[i + 2] = b.z;
  }
  /** Gecikme telafisi: verilen tikteki konum. */
  at(tick: number, now: number): [number, number, number] {
    const i = (Math.max(now - HIST + 1, Math.min(now, Math.round(tick))) % HIST) * 3;
    return [this.hist[i]!, this.hist[i + 1]!, this.hist[i + 2]!];
  }

  /** Ağ görünümünü tazeler (anlık görüntü başına bir kez). */
  refresh() {
    const n = this.net;
    const b = this.body;
    n.name = this.name;
    n.look2 = this.look2;
    n.px = posQ(b.x);
    n.py = posQ(b.y);
    n.pz = posQ(b.z);
    n.mode = b.mode;
    n.act = this.act;
    n.actAge = Math.min(255, Math.round(this.actT * 15));
    if (b.mode === Mode.fly) {
      n.o0 = angQ(Math.atan2(-b.hx, -b.hz));
      n.o1 = n.o2 = 0;
    } else {
      const [p, q] = octEnc(b.nx, b.ny, b.nz);
      const t = surfBasis(b.nx, b.ny, b.nz);
      n.o0 = angQ(Math.atan2(b.hx * t[3] + b.hy * t[4] + b.hz * t[5], b.hx * t[0] + b.hy * t[1] + b.hz * t[2]));
      n.o1 = p & 255;
      n.o2 = q & 255;
    }
    this.look = packLook(
      this.pollen,
      this.pollenSp,
      this.nectar,
      clamp(this.age / 42),
      this.wet,
      this.kind === Kind.hornet ? clamp((this.core - 34) / 12) : clamp((this.heat - 38) / 6),
      this.dust,
      this.wear,
    );
    n.look = this.look;
    n.hp = Math.round(clamp(this.hp / this.maxHp) * 250);
    n.flags =
      (this.bot ? EntFlag.bot : 0) |
      (this.alarm > 0 ? EntFlag.alarm : 0) |
      (this.holding || this.prey > 0 ? EntFlag.carrying : 0) |
      (this.energy < 28 && this.isBee ? EntFlag.hungry : 0) |
      (this.cargo > 0 ? EntFlag.cargo : 0);
  }
}
void Act;
