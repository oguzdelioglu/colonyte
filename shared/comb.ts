// Petek hücrelerinin durumu: tek bayt (alt 4 bit tür, üst 4 bit düzey) ve yuvanın yerleşim düzeni.
import { CELLS, CELLS_PER_SIDE, COMB } from './world.ts';

/** none: örülmemiş (düzey = örülme ilerlemesi). larva: düzey = tokluk. pollen/nectar/honey: düzey = doluluk; honey 15 = sırlı. */
export const Cell = {
  none: 0,
  clean: 1,
  dirty: 2,
  egg: 3,
  larva: 4,
  brood: 5,
  pollen: 6,
  nectar: 7,
  honey: 8,
  queen: 10,
} as const;
export type Cell = (typeof Cell)[keyof typeof Cell];
export const cType = (b: number) => b & 15,
  cLevel = (b: number) => b >> 4,
  cPack = (t: number, l = 0) => (t & 15) | (Math.max(0, Math.min(15, l)) << 4);
export const cSide = (id: number) => Math.floor(id / CELLS_PER_SIDE),
  cRow = (id: number) => Math.floor((id % CELLS_PER_SIDE) / COMB.cols),
  cCol = (id: number) => id % COMB.cols;
/** Kuluçka merkezinin satırı. */
export const CORE_ROW = 47;
/** Yuva düzeni: 0 kuluçka merkezi, ~1 polen halkası, büyükse bal kuşağı. */
export function nestZone(id: number): number {
  const r = cRow(id);
  const c = cCol(id);
  const s = cSide(id);
  const out = s === 0 || s === 5 ? 0.55 : s === 1 || s === 4 ? 0.2 : 0;
  const dy = (r - CORE_ROW) / (r > CORE_ROW ? 17 : 24);
  return Math.sqrt(((c - 29.5) / 24) ** 2 + dy * dy) + out;
}
/** Hücrenin altı komşusu (aynı yüzde). */
export function neighbors(id: number, o: number[] = []): number[] {
  o.length = 0;
  const r = cRow(id);
  const c = cCol(id);
  const b = cSide(id) * CELLS_PER_SIDE;
  const add = (rr: number, cc: number) => {
    if (rr >= 0 && rr < COMB.rows && cc >= 0 && cc < COMB.cols) o.push(b + rr * COMB.cols + cc);
  };
  const k = r & 1 ? 1 : 0;
  add(r, c - 1);
  add(r, c + 1);
  add(r + 1, c - 1 + k);
  add(r + 1, c + k);
  add(r - 1, c - 1 + k);
  add(r - 1, c + k);
  return o;
}
/** Evre süreleri (sn). */
export const BROOD = { egg: 360, larva: 720, pupa: 1440 } as const;
export { CELLS };
