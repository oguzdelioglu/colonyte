// Yetenekler: ustalık düzeyi atlayan oyuncu üç yetenekten birini seçer. Ömür boyu kalır, ölünce biri yavruya geçebilir.
import { MAX_PERKS, PERKS } from '../shared/constants.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

const NOT_HORNET = ['crop', 'healer'];
/** Yeni seçim hakkı. */
export function earn(g: Game, e: Ent) {
  if (e.bot || !e.owner || e.perks.length + e.picks >= MAX_PERKS) return;
  e.picks++;
  propose(g, e);
}
/** Seçenekleri sunar; seçilmeden bağlantı koptuysa yeniden sunulur. */
export function propose(g: Game, e: Ent) {
  if (e.picks <= 0) return;
  if (!e.choice.length) {
    const L = PERKS.filter((p) => !e.has(p) && !(e.isHornet && NOT_HORNET.includes(p)));
    while (e.choice.length < 3 && L.length) e.choice.push(L.splice(g.rng.int(L.length), 1)[0]!);
    if (!e.choice.length) {
      e.picks = 0;
      return;
    }
  }
  e.client?.event({ t: 'perk', l: e.choice, n: e.picks });
}
export function pick(g: Game, e: Ent, k: string) {
  if (e.picks <= 0 || !e.choice.includes(k)) return false;
  e.perks.push(k);
  e.picks--;
  e.choice = [];
  e.client?.event({ t: 'perked', k });
  e.tellMe();
  propose(g, e);
  return true;
}
