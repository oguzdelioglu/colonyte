// Görevler: ilk dakikalarda öğretici dersler, sonra yaşa ve koloninin ihtiyacına göre kısa, çeşitli işler.
// Kurallar: o an yapılamayacak görev verilmez, koşulları kalmayan görev değişir (gece çiçek, kışın larva aranmaz).
// Dersler oyuncuyu bekletmez: ileriki bir adımı kendiliğinden yapan oraya geçer; koşulu uymayan ders sonraya kalır.
// Son verilen işler üst üste gelmez. Yakında yaralı bir arı ya da kovana saldıran bir eşek arısı varsa araya acil görev girer.
import { Mode } from '../shared/actions.ts';
import { Cell } from '../shared/comb.ts';
import { type Job, jobForAge, Kind } from '../shared/constants.ts';
import { ringAt } from '../shared/rings.ts';
import { DUTY_RISK, REWARDS } from '../shared/rules.ts';
import { AREAS, blooms, dewSpots, GROUNDS } from '../shared/wild.ts';
import { HIVE, POND, Surf } from '../shared/world.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

/** Görevin dünyadaki yeri: merkez ve yarıçap. */
export type At = [number, number, number, number];
export interface Duty {
  k: string;
  goal: number;
  n: number;
  job: Job | '';
  step: number /** koşulları beklenen dersin sırası */;
  next?: number;
  at?: At /** yer adının sırası (ZONES) */;
  zone?: number /** tadılan türler ya da temizlenen arılar */;
  seen?: number[];
  /** acil görev: hedef arı, kalan süre (sn) ve bitince dönülecek iş */ who?: number;
  ttl?: number;
  back?: Duty | null /** tehlike: 1 sakin, 2 riskli, 3 ölümcül */;
  risk?: 1 | 2 | 3;
}
/** [sayaç, hedef, meslek, onun yerine geçen sayaç] */
type Lesson = [string, number, Job | '', string?];
const BEE: Lesson[] = [
  ['emerge', 1, ''],
  ['ask', 1, '', 'eat'],
  ['clean', 1, 'cleaner'],
  ['clean', 2, 'cleaner'],
  ['feed', 2, 'nurse'],
  ['exit', 1, ''],
  ['orient', 4, 'forager'],
  ['sip', 2, 'forager', 'gather'],
  ['nectar', 6, 'forager', 'pollen'],
];
const HORNET: Lesson[] = [
  ['exit', 1, ''],
  ['prey', 1, ''],
  ['nestfood', 1, ''],
  ['sap', 20, ''],
];
/** Ağdaki adım numarası: arının dersleri 0'dan, eşek arısınınki 20'den başlar; 99 ders değildir. */
export const HORNET_STEP = 20,
  PLAIN = 99;
/** Tek seferde bitecek ölçüde işler: bir kursak, bir sepet, bir duraklık çalışma. */
const POOL: Record<Job, [string, number][]> = {
  cleaner: [
    ['clean', 4],
    ['groom', 2],
    ['trash', 2],
    ['moth', 1],
  ],
  nurse: [
    ['feed', 4],
    ['queen', 0.36],
    ['give', 0.3],
  ],
  builder: [
    ['build', 2],
    ['honey', 2],
  ],
  guard: [
    ['guard', 20],
    ['patrol', 5],
    ['resin', 0.5],
    ['ant', 3],
    ['crab', 1],
    ['dodge', 2],
  ],
  forager: [
    ['nectar', 24],
    ['pollen', 14],
    ['flowers', 5],
    ['taste', 3],
    ['visit', 1],
    ['dance', 1],
    ['follow', 1],
    ['water', 0.5],
    ['field', 6],
    ['race', 6],
    ['dew', 0.5],
    ['trip', 3],
  ],
};
/** Yalnız seçilince verilen ölümcül işler. */
const DEADLY: [string, number, Job][] = [
  ['mantis', 4, 'guard'],
  ['lizard', 3, 'guard'],
  ['dragonfly', 2, 'guard'],
];
/** Avı bir vuruşta bitmeyenler: her isabet sayılır, öldürmek işi bitirir. */
const BIG = new Set(['mantis', 'lizard', 'dragonfly']);
const BEAST: Record<string, number> = {
  crab: Kind.crab,
  mantis: Kind.mantis,
  lizard: Kind.lizard,
  dragonfly: Kind.dragonfly,
  ant: Kind.ant,
  moth: Kind.moth,
  grub: Kind.grub,
};
const HUNTS: [string, number][] = [
  ['prey', 1],
  ['prey', 1],
  ['bite', 3],
  ['visit', 1],
  ['grub', 1],
  ['loot', 3],
  ['dragonfly', 3],
];
const JOBS = Object.keys(POOL) as Job[];
export const riskOf = (k: string, zone?: number): 1 | 2 | 3 =>
  zone !== undefined && (k === 'field' || k === 'trip' || k === 'visit')
    ? k === 'trip'
      ? (Math.max(2, GROUNDS[zone]!.risk) as 2 | 3)
      : GROUNDS[zone]!.risk
    : (DUTY_RISK[k] ?? 1);
/** Seçeneklerin açık kaldığı süre ve serinin üst sınırı. */
export const OFFER_S = 16,
  STREAK = 5;
/** Aynı oyuncuya iki acil görev arasındaki en az süre, sn. */
const CALL = { defend: 150, rescue: 60 } as const;

/** Keşif yerleri: ZONES sırasıyla. Yükseklik araziden. */
const PLACES: [number, number, number, number][] = [
  [0, -230, 16, 44],
  [-780, 280, 40, 52],
  [720, -160, 40, 50],
  [-240, 1250, 120, 60],
  [330, 560, 24, 46],
  [0, 0, 0, 0],
  [POND.x, POND.z, 0, 70],
  [900, -900, 30, 56],
];
function place(g: Game, z: number): At {
  const W = g.world;
  if (z === 5) {
    const b = W.birdbath;
    return [b[0], b[1] + 6, b[2], 42];
  }
  if (z === 8) return [...W.gate(70), 42] as At;
  const p = PLACES[z]!;
  return [p[0], z === 6 ? POND.level + 12 : W.height(p[0], p[1]) + p[2], p[1], p[3]];
}

const lessons = (e: Ent) => (e.isHornet ? HORNET : BEE);
const base = (e: Ent) => (e.isHornet ? HORNET_STEP : 0);
const bit = (e: Ent) => (e.isHornet ? 2 : 1);
/** Etkin dersin sırası; ders değilse -1. */
const index = (e: Ent, d: Duty) => {
  const i = d.step - base(e);
  return i >= 0 && i < lessons(e).length ? i : -1;
};
const lesson = (e: Ent, i: number): Duty => {
  const s = lessons(e)[i]!;
  return { k: s[0], goal: s[1], n: 0, job: s[2], step: base(e) + i };
};
const outdoors = (g: Game) => {
  const S = g.sky;
  return S.cal.season < 2.9 && S.rain < 0.3 && S.night < 0.6 && S.temp > 10;
};
const onComb = (o: Ent) => o.body.tag === Surf.comb && (o.body.mode === Mode.walk || o.body.mode === Mode.dance);
/** Dans edebilecek ya da eden tarlacı botlar. */
const dancers = (g: Game, e: Ent) =>
  g.ents.filter(
    (o) => o !== e && o.isBee && o.up && onComb(o) && (o.body.mode === Mode.dance || o.bot?.role === 'forager'),
  );

/** Görev şu an yapılabilir mi. */
export function possible(g: Game, e: Ent, k: string): boolean {
  const C = g.colony;
  const S = g.sky;
  switch (k) {
    case 'ask':
      return e.energy < 92;
    case 'clean':
      return C.count[Cell.dirty]! >= 4;
    case 'feed':
      return C.count[Cell.larva]! >= 40;
    case 'queen':
      return C.queenless <= 0;
    case 'honey':
      return C.count[Cell.nectar]! >= 30;
    case 'build':
      return C.count[Cell.none]! >= 40;
    case 'guard':
      return S.temp > 9 && S.cal.season < 2.95;
    case 'warm':
      return S.temp < 12;
    case 'prey':
    case 'bite':
      return e.prey <= 0;
    case 'nestfood':
      return e.prey > 0;
    case 'sap':
      return e.energy < 80 && e.prey <= 0;
    case 'exit':
      return e.isHornet || outdoors(g);
    case 'sip':
    case 'nectar':
    case 'pollen':
    case 'water':
    case 'resin':
    case 'orient':
    case 'patrol':
    case 'visit':
    case 'flowers':
    case 'taste':
      return outdoors(g);
    case 'field':
    case 'trip':
      return outdoors(g) && fields(g).length > 0 && (k !== 'trip' || e.resin <= 0);
    case 'race':
      return outdoors(g);
    case 'dew':
      return outdoors(g) && e.nectar + e.water < 0.45;
    case 'trash':
      return (
        C.count[Cell.dirty]! >= 4 &&
        S.temp > 11 &&
        S.rain < 0.3 &&
        S.cal.season < 2.9 &&
        e.pollen < 0.05 &&
        e.resin <= 0
      );
    case 'crab':
    case 'mantis':
    case 'lizard':
    case 'dragonfly':
    case 'grub':
      return outdoors(g) && g.wild.alive(BEAST[k]!) > 0;
    case 'ant':
      return outdoors(g) && g.wild.alive(Kind.ant) >= 2;
    case 'moth':
      return g.wild.alive(Kind.moth) > 0;
    case 'dodge':
      return outdoors(g) && g.wild.alive(Kind.mantis) + g.wild.alive(Kind.lizard) + g.wild.alive(Kind.dragonfly) > 0;
    case 'loot':
      return e.prey <= 0 && C.honey > 200 && S.cal.season < 2.9;
    case 'dance':
      return outdoors(g) && !!e.site && e.site.q > 1.5;
    case 'follow':
      return outdoors(g) && dancers(g, e).length > 0;
    case 'groom':
    case 'give': {
      let n = 0;
      for (const o of g.ents) if (o !== e && o.isBee && o.up && o.inside > 0.5) n++;
      return n >= 3 && (k === 'groom' || e.nectar > 0.05 || outdoors(g));
    }
    default:
      return true;
  }
}
/** Görevin yerini tazeler: halkalı uçuşta sıradaki halka, keşifte bölge, acil görevde hedef arı. */
function aim(g: Game, d: Duty, e: Ent) {
  const near = (o: Ent | null, r: number): At | undefined => (o ? [o.body.x, o.body.y, o.body.z, r] : undefined);
  switch (d.k) {
    case 'race':
      d.at = ringAt(g.world, d.k, Math.floor(d.n + 1e-6));
      return;
    case 'field': {
      const a = AREAS[d.zone!]!;
      d.at = [a.x, g.world.height(a.x, a.z) + 20, a.z, a.r * 0.62];
      return;
    }
    case 'trip':
      d.at = d.n >= 2 ? ([...g.world.gate(30), 26] as At) : place(g, d.zone!);
      return;
    case 'dew': {
      const D = dewSpots(g.world);
      const q = D.reduce((p, c) => (e.dist2(c) < e.dist2(p) ? c : p), D[0]!);
      d.at = [q.x, q.y, q.z, 9];
      return;
    }
    case 'trash':
      d.at = e.cargo > 0 ? ([...g.world.gate(95), 40] as At) : undefined;
      return;
    case 'dodge':
      d.at = near(g.wild.nearest([Kind.mantis, Kind.lizard, Kind.dragonfly], e), 34);
      return;
    case 'crab':
    case 'mantis':
    case 'lizard':
    case 'dragonfly':
    case 'moth':
    case 'grub':
      d.at = near(g.wild.nearest(BEAST[d.k]!, e), d.k === 'moth' ? 5 : d.k === 'dragonfly' ? 40 : 26);
      return;
    case 'ant':
      d.at = near(g.wild.nearest(Kind.ant, e), 16);
      return;
  }
  if (d.k === 'orient' || d.k === 'patrol') d.at = ringAt(g.world, d.k, Math.floor(d.n + 1e-6));
  else if (d.k === 'visit') d.at = place(g, d.zone ?? 0);
  else if (d.who !== undefined) {
    const o = g.byId.get(d.who);
    if (o) d.at = [o.body.x, o.body.y, o.body.z, d.k === 'rescue' ? 9 : 26];
  }
}
/** Çiçekleri açık, görev verilebilecek tarlalar. */
const fields = (g: Game) => [0, 1, 2, 3, 4].filter((z) => blooms(g.world, z).length > 25);
/** Yeni ömrün ilk görevi: dersleri bitirmiş oyuncu yalnız hücresinden çıkar. */
export function firstDuty(g: Game, e: Ent) {
  e.duty = !((e.owner?.profile.meta.taught ?? 0) & bit(e))
    ? lesson(e, 0)
    : e.isHornet
      ? plain(g, e)
      : { k: 'emerge', goal: 1, n: 0, job: '', step: PLAIN };
}
export function nextDuty(g: Game, e: Ent) {
  const d = e.duty;
  const i = d ? index(e, d) : -1;
  give(g, e, i >= 0 ? i + 1 : (d?.next ?? lessons(e).length), d?.k);
}
/** Kaydı onarır: acil görev kaydedilmez, ders sırası değiştiyse aynı ders yeni yerinden sürer. */
export function adopt(e: Ent) {
  let d = e.duty;
  if (d && d.who !== undefined) d = d.back ?? null;
  if (d) {
    const i = index(e, d);
    const L = lessons(e);
    if (i >= 0 && L[i]![0] !== d.k) {
      const j = L.findIndex((s) => s[0] === d!.k);
      if (j >= 0) d = { ...lesson(e, j), n: Math.min(d.n, L[j]![1]) };
      else d = null;
    }
  }
  e.duty = d;
}
/** Sıradaki uygun dersi, yoksa olağan bir iş verir. */
function give(g: Game, e: Ent, from: number, prev?: string) {
  const L = lessons(e);
  for (let i = from; i < L.length; i++)
    if (possible(g, e, L[i]![0])) {
      e.duty = lesson(e, i);
      send(g, e);
      return;
    }
  if (from >= L.length && e.owner) {
    const m = e.owner.profile.meta;
    m.taught = (m.taught ?? 0) | bit(e);
  }
  e.duty = plain(g, e, prev);
  if (from < L.length) e.duty.next = from;
  send(g, e);
}
function make(g: Game, e: Ent, k: string, goal: number, job: Job | '' = ''): Duty {
  const r = g.rng;
  const d: Duty = { k, goal, n: 0, job, step: PLAIN };
  if (k === 'field' || k === 'trip') {
    const L = fields(g);
    const q = L.filter((z) => z !== e.lastZone);
    d.zone = e.lastZone = r.pick(q.length ? q : L);
  }
  if (k === 'visit') {
    const q = e.isHornet ? [8, 0, 4, 2, 7] : e.age < 12 ? [0, 4, 1, 2] : [0, 1, 2, 3, 4, 5, 6, 7];
    const far = q.filter((z) => {
      const a = place(g, z);
      return z !== e.lastZone && Math.hypot(a[0] - e.body.x, a[2] - e.body.z) > a[3] + 60;
    });
    d.zone = e.lastZone = r.pick(far.length ? far : q);
  }
  d.risk = riskOf(k, d.zone);
  return d;
}
const remember = (e: Ent, k: string) => {
  e.past = [k, ...e.past.filter((x) => x !== k)].slice(0, 6);
};
function plain(g: Game, e: Ent, prev = ''): Duty {
  const r = g.rng;
  const mk = (k: string, goal: number, job: Job | '' = ''): Duty => {
    remember(e, k);
    return make(g, e, k, goal, job);
  };
  if (e.isHornet) {
    if (e.prey > 0) return mk('nestfood', 1);
    const q = HUNTS.filter((x) => x[0] !== prev && x[0] !== e.past[0] && possible(g, e, x[0]));
    const x = r.pick(q.length ? q : HUNTS.slice(0, 1));
    return mk(x[0], x[1]);
  }
  // yaşa uygun iş çoğunlukta; koloninin ihtiyacı ve çeşitlilik araya girer
  const C = g.colony;
  const a = e.age;
  const out = outdoors(g);
  const own: Job = jobForAge(a);
  const u = r.next();
  let job = own;
  if (u > 0.78) job = r.pick(JOBS);
  else if (u > 0.52)
    job =
      C.honey + C.nectar < 26000 && out
        ? 'forager'
        : C.count[Cell.larva]! > 500
          ? 'nurse'
          : C.count[Cell.dirty]! > 90
            ? 'cleaner'
            : out
              ? 'forager'
              : 'builder';
  if (prev !== 'warm' && possible(g, e, 'warm') && r.chance(0.6)) return mk('warm', 15, 'nurse');
  if (prev !== 'water' && C.temp > 35.6 && out) return mk('water', 0.5, 'forager');
  for (const old of [5, 3, 1, 0])
    for (const j of [job, own, 'builder', 'cleaner', 'nurse', 'guard'] as Job[]) {
      const l = POOL[j].filter((x) => x[0] !== prev && !e.past.slice(0, old).includes(x[0]) && possible(g, e, x[0]));
      if (l.length) {
        const p = r.pick(l);
        return mk(p[0], p[1], j);
      }
    }
  return possible(g, e, 'build') ? mk('build', 2, 'builder') : mk('guard', 20, 'guard');
}
/** Biten işin ardından seçenekler: verilen işin yanında farklı tehlikede iki iş daha. Seçmeyen verileni sürdürür. */
export function offer(g: Game, e: Ent) {
  const c = e.duty;
  if (!c || !e.client || c.step !== PLAIN || c.who !== undefined || c.k === 'nestfood' || c.k === 'emerge') return;
  const r = g.rng;
  const L: Duty[] = [c];
  const bad = (k: string) => L.some((d) => d.k === k) || e.past.slice(0, 2).includes(k) || !possible(g, e, k);
  const all: [string, number, Job | ''][] = e.isHornet
    ? HUNTS.map((h) => [h[0], h[1], ''])
    : [...JOBS.flatMap((j) => POOL[j].map((x) => [x[0], x[1], j] as [string, number, Job])), ...DEADLY];
  const zone = e.lastZone;
  for (const tier of [...[1, 2, 3].filter((t) => t !== (c.risk ?? 1)), 0])
    for (let k = 0; k < 14 && L.length < 3; k++) {
      const q = r.pick(all);
      if (bad(q[0])) continue;
      const d = make(g, e, q[0], q[1], q[2]);
      if (!tier || d.risk === tier) {
        L.push(d);
        if (tier) break;
      }
    }
  e.lastZone = c.zone ?? zone;
  if (L.length < 2) return;
  L.sort((a, b) => (a.risk ?? 1) - (b.risk ?? 1));
  e.offers = L;
  e.offerT = g.time + OFFER_S;
  e.client.event({
    t: 'offer',
    s: OFFER_S,
    cur: L.indexOf(c),
    l: L.map((d) => ({
      k: d.k,
      goal: d.goal,
      job: d.job,
      zone: d.zone,
      risk: d.risk,
      xp: d.job ? REWARDS[d.risk ?? 1].xp : 0,
      e: REWARDS[d.risk ?? 1].energy,
    })),
  });
}
/** Oyuncunun seçtiği iş. Biraz ilerlemiş görev de değiştirilebilir. */
export function take(g: Game, e: Ent, i: number) {
  const d = e.offers[i];
  const c = e.duty;
  if (!d || !c || g.time > e.offerT + 2 || !e.up || c.who !== undefined) return false;
  e.offers = [];
  if (d === c) return true;
  if (!possible(g, e, d.k)) return false;
  remember(e, d.k);
  if (d.zone !== undefined) e.lastZone = d.zone;
  e.duty = d;
  send(g, e);
  return true;
}
export function send(g: Game, e: Ent) {
  const d = e.duty;
  if (!d) return;
  aim(g, d, e);
  e.client?.event({
    t: 'duty',
    k: d.k,
    n: +d.n.toFixed(2),
    goal: d.goal,
    job: d.job,
    step: d.step,
    at: d.at?.map((v) => Math.round(v * 10) / 10),
    zone: d.zone,
    seen: d.seen,
    who: d.who,
    ttl: d.ttl === undefined ? undefined : Math.round(d.ttl),
    risk: d.risk,
  });
}

/** Görev biter: ödül, bildirim ve sıradaki iş. */
function finish(g: Game, e: Ent, d: Duty) {
  e.stat.duty = (e.stat.duty ?? 0) + 1;
  const w = REWARDS[d.risk ?? 1];
  const serial = d.step === PLAIN && d.k !== 'emerge';
  if (serial) e.streak = Math.min(STREAK, e.streak + 1);
  const m = 1 + 0.1 * Math.max(0, e.streak - 1);
  const xp = d.job ? Math.round(w.xp * m) : 0;
  const en = Math.min(Math.round(w.energy * m), 100 - e.energy);
  e.energy += en;
  if (e.hp > 0) e.hp = Math.min(100, e.hp + w.hp);
  e.client?.event({
    t: 'done',
    k: d.k,
    step: d.step,
    e: Math.round(en),
    xp,
    job: d.job,
    total: e.stat.duty,
    zone: d.zone,
    risk: d.risk,
    streak: serial ? e.streak : 0,
  });
  if (d.job) g.gain(e, d.job, xp);
  if (d.who !== undefined) resume(g, e, d);
  else {
    nextDuty(g, e);
    offer(g, e);
  }
}
/** Acil görevden önceki işe döner; o iş bu arada tamamlandıysa ya da artık yapılamıyorsa yenisi gelir. */
function resume(g: Game, e: Ent, d: Duty) {
  const b = d.back;
  e.duty = b ?? null;
  if (!b) {
    nextDuty(g, e);
    return;
  }
  if (b.n >= b.goal - 1e-6) finish(g, e, b);
  else send(g, e);
}

/** Bir sayaç arttığında görevi ilerletir. */
export function progress(g: Game, e: Ent, k: string, v: number) {
  let d = e.duty;
  if (!d || e.bot) return;
  if (k.startsWith('hit:')) {
    k = k.slice(4);
    if (!BIG.has(k)) return;
  } else if (BIG.has(k)) v = 99;
  if (d.k === 'trip') {
    trip(g, e, d, k, v);
    return;
  }
  if (d.who !== undefined) {
    const own = d.k === 'rescue' ? k === 'rescue' : k === 'sting' || k === 'cling' || k === 'ball';
    if (own) {
      d.n = Math.min(d.goal, d.n + (k === 'ball' ? d.goal : v));
      if (d.n >= d.goal - 1e-6) finish(g, e, d);
      else if (v >= 1 || Math.floor((d.n - v) * 2) !== Math.floor(d.n * 2)) send(g, e);
      return;
    }
    const b = d.back;
    if (b && b.k === k) b.n = Math.min(b.goal, b.n + v);
    return;
  }
  const L = lessons(e);
  const at = index(e, d);
  const hit = (s: Lesson) => s[0] === k || s[3] === k;
  if (!(at >= 0 ? hit(L[at]!) : d.k === k)) {
    const from = at >= 0 ? at + 1 : (d.next ?? L.length);
    const j = k === 'sap' ? -1 : L.findIndex((s, i) => i >= from && hit(s));
    if (j < 0) return;
    d = e.duty = lesson(e, j);
  }
  const was = d.n;
  d.n = Math.min(d.goal, d.n + v);
  if (d.n >= d.goal - 1e-6) finish(g, e, d);
  else if (Math.floor((was / d.goal) * 8) !== Math.floor((d.n / d.goal) * 8) || v >= 1) send(g, e);
}
/** Sefer: bölgeye var, orada yük topla, kovana dön. */
function trip(g: Game, e: Ent, d: Duty, k: string, v: number) {
  const s = Math.floor(d.n + 1e-6);
  const was = d.n;
  if (s === 0 && k === 'arrive') d.n = 1;
  else if (s === 1 && (k === 'sip' || k === 'gather') && g.world.zone(e.body.x, e.body.z) === d.zone)
    d.n = Math.min(2, d.n + v / 4);
  else if (s === 2 && k === 'home') d.n = 3;
  else return;
  if (d.n >= 3) finish(g, e, d);
  else if (Math.floor(was * 4) !== Math.floor(d.n * 4)) send(g, e);
}
/** Tür tatma ve arı temizleme: her tür ve her arı bir kez sayılır. */
export function unique(g: Game, e: Ent, k: string, id: number) {
  const d = e.duty;
  if (!d || d.k !== k || e.bot) return;
  d.seen ??= [];
  if (d.seen.includes(id)) return;
  d.seen.push(id);
  g.count(e, k, 1);
}
/** Her tikte: halkadan ya da keşif bölgesinden geçiş. */
export function reach(g: Game, e: Ent) {
  const d = e.duty;
  const a = d?.at;
  if (!d || !a || !e.up) return;
  const k = d.k;
  if (k === 'trip') {
    if (d.n >= 2) {
      if (e.inside > 0.5) g.count(e, 'home', 1);
    } else if (g.world.zone(e.body.x, e.body.z) === d.zone) {
      if (d.n < 1) g.count(e, 'arrive', 1);
      else if (e.pollen > 0.97 || e.nectar + e.water > 0.97) {
        d.n = 2;
        send(g, e);
      } /* yük doldu: yalnız polen veren tarlada da biter */
    }
    return;
  }
  if (k === 'trash') {
    if (e.cargo > 0 && e.inside < 0.1 && Math.hypot(e.body.x - HIVE.x, e.body.z - HIVE.z) > 118) {
      e.cargo = 0;
      g.gain(e, 'cleaner', 2);
      g.count(e, 'trash', 1);
    }
    return;
  }
  if (k !== 'orient' && k !== 'patrol' && k !== 'visit' && k !== 'race') return;
  if (e.dist2({ x: a[0], y: a[1], z: a[2] }) >= a[3] * a[3]) return;
  if (k === 'race' && d.n < 1) d.ttl = RACE_S;
  g.count(e, k, 1);
}
/** Halka yarışında ilk halkadan sonra kalan süre, sn. */
export const RACE_S = 28;
/** Oyuncu başka bir iş ister. Hücresinden çıkmamış arının başka işi yoktur. */
export function skip(g: Game, e: Ent) {
  const d = e.duty;
  if (!d || d.k === 'emerge' || !e.up) return false;
  e.streak = 0;
  e.offers = [];
  if (d.who !== undefined) {
    d.ttl = 0;
    resume(g, e, d);
    return true;
  }
  const i = index(e, d);
  if (e.isHornet && i >= 0) return false;
  give(g, e, i >= 0 ? i + 1 : (d.next ?? lessons(e).length), d.k);
  offer(g, e);
  return true;
}
/** Yalnız denemeler için: istenen görevi verir. */
export function force(g: Game, e: Ent, k: string) {
  const dead = DEADLY.find((q) => q[0] === k);
  if (dead && !e.isHornet) {
    e.duty = make(g, e, dead[0], dead[1], dead[2]);
    send(g, e);
    return;
  }
  const j = JOBS.find((q) => POOL[q].some((x) => x[0] === k));
  const l = BEE.findIndex((s) => s[0] === k);
  const x = j ? POOL[j].find((q) => q[0] === k)! : HUNTS.find((q) => q[0] === k);
  e.duty = x
    ? { ...make(g, e, k, x[1], j ?? ''), ...(k === 'visit' ? { zone: 4 } : {}) }
    : l >= 0 && !e.isHornet
      ? lesson(e, l)
      : { k, goal: 1, n: 0, job: '', step: PLAIN };
  send(g, e);
}

// ---- acil görevler ----
/** Yakındaki yaralıyı kurtarma ya da kovana saldıran eşek arısına karşı koyma. */
export function call(g: Game, e: Ent, k: 'defend' | 'rescue', o: Ent, ttl: number) {
  const d = e.duty;
  if (
    !e.client ||
    !e.isBee ||
    !e.up ||
    !d ||
    d.who !== undefined ||
    d.k === 'emerge' ||
    e.body.mode === Mode.cell ||
    e.body.mode === Mode.held
  )
    return false;
  if (g.time - (e.called[k] ?? -1e9) < CALL[k]) return false;
  e.called[k] = g.time;
  e.duty = {
    k,
    goal: k === 'defend' ? 2 : 1,
    n: 0,
    job: k === 'defend' ? 'guard' : 'nurse',
    step: PLAIN,
    who: o.id,
    ttl,
    back: d,
  };
  send(g, e);
  return true;
}
function urgent(g: Game, e: Ent, d: Duty) {
  const o = g.byId.get(d.who!);
  d.ttl = (d.ttl ?? 0) - 1;
  const gone = !o || o.gone || !o.alive;
  const over =
    d.k === 'rescue'
      ? gone || o!.hp > 0
      : gone || !o!.up || o!.inside > 0.5 || Math.hypot(o!.body.x - HIVE.x, o!.body.z - HIVE.z) > 420;
  if (over || d.ttl <= 0) {
    if (d.n > 0) finish(g, e, d);
    else {
      e.client?.event({ t: 'calm', k: d.k });
      resume(g, e, d);
    }
    return;
  }
  const a = d.at;
  if (!a || Math.hypot(a[0] - o!.body.x, a[1] - o!.body.y, a[2] - o!.body.z) > 12) send(g, e);
}
/** Kovanın önünde alarm veren eşek arısı var mı. */
function intruder(g: Game, e: Ent): Ent | null {
  if (
    e.rookie ||
    e.hp < 45 ||
    e.energy < 20 ||
    !g.combat.alarms.some((a) => g.time - a.t < 10) ||
    e.dist2({ x: HIVE.x, y: g.world.hiveY, z: HIVE.z + 60 }) > 330 * 330
  )
    return null;
  return (
    g.ents.find(
      (h) => h.isHornet && h.up && h.inside < 0.5 && Math.hypot(h.body.x - HIVE.x, h.body.z - HIVE.z - 60) < 210,
    ) ?? null
  );
}

/** Saniyede bir: acil işler ve koşulları kalmayan görevin değişimi. Dışarıdaki ya da yüklü arının işi bölünmez; yağmurun dinmesi beklenir. */
export function review(g: Game, e: Ent) {
  const d = e.duty;
  if (!d || e.bot) return;
  if (d.who !== undefined) {
    urgent(g, e, d);
    return;
  }
  if (!e.up || e.body.mode === Mode.cell) return;
  if (e.isBee) {
    const h = intruder(g, e);
    if (h && call(g, e, 'defend', h, 60)) return;
    const o = g.ents.find(
      (x) =>
        x !== e &&
        x.bot &&
        x.isBee &&
        x.body.mode === Mode.down &&
        x.downT > 8 &&
        x.inside > 0.5 === e.inside > 0.5 &&
        x.dist2(e.body) < 90 * 90,
    );
    if (o && !e.rookie && call(g, e, 'rescue', o, 45)) {
      o.downT = Math.max(o.downT, 40);
      return;
    }
  }
  if (d.k === 'follow' && e.inside > 0.5) {
    const L = dancers(g, e);
    if (L.length && !L.some((o) => o.body.mode === Mode.dance)) {
      const o = L.filter((x) => x.bot).sort((p, q) => p.dist2(e.body) - q.dist2(e.body))[0];
      if (o?.bot && o.bot.state !== 'dance') o.bot.perform();
    }
  }
  if (d.k === 'race' && d.ttl !== undefined && (d.ttl -= 1) <= 0) {
    d.n = 0;
    d.ttl = undefined;
    e.client?.event({ t: 'late' });
    send(g, e);
  } else if (BEAST[d.k] !== undefined || d.k === 'dodge') {
    const a = d.at;
    aim(g, d, e);
    const q = d.at;
    if (!a !== !q || (a && q && Math.hypot(a[0] - q[0], a[1] - q[1], a[2] - q[2]) > (d.k === 'moth' ? 2 : 10)))
      send(g, e);
  }
  const busy =
    e.isBee &&
    (e.inside < 0.5 || e.nectar > 0.04 || e.pollen > 0.05 || e.water > 0.08 || e.resin > 0.1 || e.cargo > 0) &&
    (BEAST[d.k] === undefined || g.wild.alive(BEAST[d.k]!) > 0);
  if (busy || possible(g, e, d.k)) {
    e.wait = 0;
    return;
  }
  const S = g.sky;
  const rain = S.rain >= 0.3 && S.night < 0.6 && S.temp > 10 && S.cal.season < 2.9;
  if (++e.wait < (rain ? 75 : 12)) return;
  e.wait = 0;
  const i = index(e, d);
  give(g, e, i >= 0 ? i : (d.next ?? lessons(e).length), d.k);
}
