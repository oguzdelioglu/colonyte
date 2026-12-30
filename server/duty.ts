// Görevler: ilk dakikalarda öğretici dersler, sonra yaşa ve koloninin ihtiyacına göre kısa işler.
// Kurallar: o an yapılamayacak görev verilmez, koşulları kalmayan görev değişir (gece çiçek, kışın larva aranmaz).
// Dersler oyuncuyu bekletmez: ileriki bir adımı kendiliğinden yapan oraya geçer; koşulu uymayan ders sonraya kalır.
import type { Job } from '../shared/constants.ts';
import { Mode } from '../shared/actions.ts';
import { Cell } from '../shared/comb.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

export interface Duty { k: string; goal: number; n: number; job: Job | ''; step: number; /** koşulları beklenen dersin sırası */ next?: number }
/** [sayaç, hedef, meslek, onun yerine geçen sayaç] */
type Lesson = [string, number, Job | '', string?];
const BEE: Lesson[] = [['emerge', 1, ''], ['ask', 1, '', 'eat'], ['clean', 1, 'cleaner'], ['clean', 2, 'cleaner'], ['feed', 2, 'nurse'], ['exit', 1, ''], ['sip', 2, 'forager', 'gather'], ['nectar', 6, 'forager', 'pollen']];
const HORNET: Lesson[] = [['exit', 1, ''], ['prey', 1, ''], ['nestfood', 1, ''], ['sap', 20, '']];
/** Ağdaki adım numarası: arının dersleri 0'dan, eşek arısınınki 20'den başlar; 99 ders değildir. */
export const HORNET_STEP = 20, PLAIN = 99;
const POOL: Record<Job, [string, number][]> = { cleaner: [['clean', 6]], nurse: [['feed', 8], ['feed', 6], ['queen', 0.4]], builder: [['build', 2], ['honey', 3]], guard: [['guard', 40], ['resin', 0.8]], forager: [['nectar', 40], ['pollen', 26], ['nectar', 30], ['dance', 1], ['water', 0.8]] };

const lessons = (e: Ent) => (e.isHornet ? HORNET : BEE), base = (e: Ent) => (e.isHornet ? HORNET_STEP : 0), bit = (e: Ent) => (e.isHornet ? 2 : 1);
/** Etkin dersin sırası; ders değilse -1. */
const index = (e: Ent, d: Duty) => { const i = d.step - base(e); return i >= 0 && i < lessons(e).length ? i : -1; };
const lesson = (e: Ent, i: number): Duty => { const s = lessons(e)[i]!; return { k: s[0], goal: s[1], n: 0, job: s[2], step: base(e) + i }; };
const outdoors = (g: Game) => { const S = g.sky; return S.cal.season < 2.9 && S.rain < 0.3 && S.night < 0.6 && S.temp > 10; };

/** Görev şu an yapılabilir mi. */
export function possible(g: Game, e: Ent, k: string): boolean {
  const C = g.colony, S = g.sky; switch (k) {
    case 'ask': return e.energy < 92; case 'clean': return C.count[Cell.dirty]! >= 4; case 'feed': return C.count[Cell.larva]! >= 40; case 'queen': return C.queenless <= 0; case 'honey': return C.count[Cell.nectar]! >= 30; case 'build': return C.count[Cell.none]! >= 40;
    case 'guard': return S.temp > 9 && S.cal.season < 2.95; case 'warm': return S.temp < 12; case 'prey': return e.prey <= 0; case 'nestfood': return e.prey > 0; case 'sap': return e.energy < 80 && e.prey <= 0;
    case 'exit': return e.isHornet || outdoors(g); case 'sip': case 'nectar': case 'pollen': case 'water': case 'resin': case 'dance': return outdoors(g); default: return true;
  }
}
/** Yeni ömrün ilk görevi: dersleri bitirmiş oyuncu yalnız hücresinden çıkar. */
export function firstDuty(g: Game, e: Ent) { e.duty = !((e.owner?.profile.meta.taught ?? 0) & bit(e)) ? lesson(e, 0) : e.isHornet ? plain(g, e) : { k: 'emerge', goal: 1, n: 0, job: '', step: PLAIN }; }
export function nextDuty(g: Game, e: Ent) { const d = e.duty, i = d ? index(e, d) : -1; give(g, e, i >= 0 ? i + 1 : d?.next ?? lessons(e).length, d?.k); }
/** Sıradaki uygun dersi, yoksa olağan bir iş verir. */
function give(g: Game, e: Ent, from: number, prev?: string) {
  const L = lessons(e); for (let i = from; i < L.length; i++) if (possible(g, e, L[i]![0])) { e.duty = lesson(e, i); send(e); return; }
  if (from >= L.length && e.owner) { const m = e.owner.profile.meta; m.taught = (m.taught ?? 0) | bit(e); } e.duty = plain(g, e, prev); if (from < L.length) e.duty.next = from; send(e);
}
function plain(g: Game, e: Ent, prev = ''): Duty {
  const mk = (k: string, goal: number, job: Job | '' = ''): Duty => ({ k, goal, n: 0, job, step: PLAIN }); if (e.isHornet) return mk(e.prey > 0 ? 'nestfood' : 'prey', 1);
  // yaşa uygun iş çoğunlukta; koloninin ihtiyacı araya girer
  const C = g.colony, a = e.age, out = outdoors(g), own: Job = a < 3 ? 'cleaner' : a < 12 ? 'nurse' : a < 18 ? 'builder' : a < 21 ? 'guard' : 'forager'; let job = own; if (g.rng.next() > 0.62) job = C.honey + C.nectar < 26000 && out ? 'forager' : C.count[Cell.larva]! > 500 ? 'nurse' : C.count[Cell.dirty]! > 90 ? 'cleaner' : out ? 'forager' : 'builder';
  if (prev !== 'warm' && possible(g, e, 'warm') && g.rng.chance(0.6)) return mk('warm', 30, 'nurse'); if (prev !== 'water' && C.temp > 35.6 && out) return mk('water', 0.8, 'forager');
  for (const j of [job, own, 'builder', 'cleaner', 'nurse', 'guard'] as Job[]) { const l = POOL[j].filter((x) => possible(g, e, x[0])), q = l.filter((x) => x[0] !== prev), s = q.length ? q : l; if (s.length) { const p = g.rng.pick(s); return mk(p[0], p[1], j); } } return mk('build', 2, 'builder');
}
export function send(e: Ent) { const d = e.duty; if (d) e.client?.event({ t: 'duty', k: d.k, n: +d.n.toFixed(2), goal: d.goal, job: d.job, step: d.step }); }

/** Bir sayaç arttığında görevi ilerletir. */
export function progress(g: Game, e: Ent, k: string, v: number) {
  let d = e.duty; if (!d || e.bot) return; const L = lessons(e), at = index(e, d), hit = (s: Lesson) => s[0] === k || s[3] === k;
  if (!(at >= 0 ? hit(L[at]!) : d.k === k)) { const from = at >= 0 ? at + 1 : d.next ?? L.length, j = k === 'sap' ? -1 : L.findIndex((s, i) => i >= from && hit(s)); if (j < 0) return; d = e.duty = lesson(e, j); }
  const was = d.n; d.n = Math.min(d.goal, d.n + v); if (d.n >= d.goal - 1e-6) { e.client?.event({ t: 'done', k: d.k, step: d.step }); if (d.job) g.gain(e, d.job, 4); e.energy = Math.min(100, e.energy + 4); nextDuty(g, e); } else if (Math.floor(was * 4) !== Math.floor(d.n * 4) || v >= 1) send(e);
}
/** Saniyede bir: koşulları kalmayan görevi değiştirir. Dışarıdaki ya da yüklü arının işi bölünmez; yağmurun dinmesi beklenir. */
export function review(g: Game, e: Ent) {
  const d = e.duty; if (!d || e.bot || !e.up || e.body.mode === Mode.cell) return; const busy = e.isBee && (e.inside < 0.5 || e.nectar > 0.04 || e.pollen > 0.05 || e.water > 0.08 || e.resin > 0.1); if (busy || possible(g, e, d.k)) { e.wait = 0; return; }
  const S = g.sky, rain = S.rain >= 0.3 && S.night < 0.6 && S.temp > 10 && S.cal.season < 2.9; if (++e.wait < (rain ? 75 : 12)) return; e.wait = 0; const i = index(e, d); give(g, e, i >= 0 ? i : d.next ?? lessons(e).length, d.k);
}
