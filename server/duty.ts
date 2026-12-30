// Görevler: ilk dakikalarda öğretici adımlar, sonra yaşa ve koloninin ihtiyacına göre kısa işler.
import type { Job } from '../shared/constants.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

export interface Duty { k: string; goal: number; n: number; job: Job | ''; step: number }
/** İlk adımlar: [sayaç, hedef]. */
const FIRST: [string, number, Job | ''][] = [['emerge', 1, ''], ['ask', 1, ''], ['clean', 1, 'cleaner'], ['clean', 2, 'cleaner'], ['feed', 2, 'nurse'], ['exit', 1, ''], ['sip', 2, 'forager'], ['nectar', 6, 'forager']];
const POOL: Record<Job, [string, number][]> = { cleaner: [['clean', 6]], nurse: [['feed', 8], ['feed', 6], ['queen', 0.4]], builder: [['build', 2], ['honey', 3]], guard: [['guard', 40], ['resin', 0.8]], forager: [['nectar', 40], ['pollen', 26], ['nectar', 30], ['dance', 1], ['water', 0.8]] };
export function firstDuty(e: Ent) { e.duty = make(e, 0); }
function make(e: Ent, step: number): Duty { const s = FIRST[step]; if (s) return { k: s[0], goal: s[1], n: 0, job: s[2], step }; return { k: 'free', goal: 1, n: 0, job: '', step }; }
export function nextDuty(g: Game, e: Ent) {
  const d = e.duty; if (d && d.step < FIRST.length) { e.duty = make(e, d.step + 1); if (e.duty.step < FIRST.length) { send(e); return; } }
  if (e.isHornet) { e.duty = { k: g.rng.chance(0.6) ? 'prey' : 'nestfood', goal: 1, n: 0, job: '', step: 99 }; send(e); return; }
  // yaşa uygun iş çoğunlukta; koloninin ihtiyacı araya girer
  const C = g.colony, s = g.sky.cal.season, a = e.age, own: Job = a < 3 ? 'cleaner' : a < 12 ? 'nurse' : a < 18 ? 'builder' : a < 21 ? 'guard' : 'forager', out = s < 2.9 && g.sky.rain < 0.3 && g.sky.night < 0.6 && g.sky.temp > 10; let job: Job = own; const r = g.rng.next(); if (r > 0.62) { if (C.honey + C.nectar < 26000 && out) job = 'forager'; else if (C.count[4]! > 500) job = 'nurse'; else if (C.count[2]! > 90) job = 'cleaner'; else job = out ? 'forager' : 'builder'; } if (job === 'forager' && !out) job = s >= 3 ? 'nurse' : 'builder';
  let list = POOL[job].filter((x) => x[0] !== d?.k || POOL[job].length === 1); if (C.temp > 35.6 && out) list = [['water', 0.8]]; if (job === 'nurse' && C.count[4]! < 40) list = [['clean', 5]]; if (C.queenless > 0) list = list.filter((x) => x[0] !== 'queen'); if (!list.length) list = [['clean', 5]]; const p = g.rng.pick(list); e.duty = { k: p[0], goal: p[1], n: 0, job, step: 99 }; send(e);
}
export function send(e: Ent) { const d = e.duty; if (d) e.client?.event({ t: 'duty', k: d.k, n: +d.n.toFixed(2), goal: d.goal, job: d.job, step: d.step }); }
/** Bir sayaç arttığında görevi ilerletir. */
export function progress(g: Game, e: Ent, k: string, v: number) {
  const d = e.duty; if (!d || d.k !== k || e.bot) return; const was = d.n; d.n = Math.min(d.goal, d.n + v); if (d.n >= d.goal - 1e-6) { e.client?.event({ t: 'done', k: d.k, step: d.step }); if (d.job) g.gain(e, d.job, 4); e.energy = Math.min(100, e.energy + 4); nextDuty(g, e); } else if (Math.floor(was * 4) !== Math.floor(d.n * 4) || v >= 1) send(e);
}
