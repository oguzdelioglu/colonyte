// Bağlama duyarlı "Kullan" (E) eylemleri: sunucu arının önündeki en anlamlı işi seçer, basılı tutuldukça ilerletir.
import { BASKET, Btn, CROP } from '../shared/constants.ts';
import { Act, Hint, Mode } from '../shared/actions.ts';
import { FLOWERS, POND, Surf } from '../shared/world.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

/** Eylem → animasyon. */
export const HINT_ACT: Record<number, number> = { [Hint.nectar]: Act.drink, [Hint.pollen]: Act.pollen, [Hint.water]: Act.drink, [Hint.resin]: Act.build };
export class Acts {
  g: Game; constructor(g: Game) { this.g = g; }
  /** Arının bulunduğu yerde yapabileceği işi seçer (birkaç tikte bir). */
  resolve(e: Ent) {
    const b = e.body, g = this.g, W = g.world; e.hint = Hint.none; e.hintRef = 0; if (b.mode !== Mode.walk) return;
    if (e.isBee) {
      if (b.tag === Surf.flower) { const s = FLOWERS[W.flowers[b.ref]!.sp]!; if (s.nectar && g.flora.nectar[b.ref]! > 0.03 && e.nectar + e.water < 1) this.set(e, Hint.nectar, b.ref); else if (s.pollen && g.flora.pollen[b.ref]! > 0.03 && e.pollen < 1 && e.resin <= 0) this.set(e, Hint.pollen, b.ref); return; }
      if (this.atWater(e) && e.water + e.nectar < 0.98) { this.set(e, Hint.water, 0); return; }
      if (b.tag === Surf.wood && e.resin < 1 && e.pollen < 0.05) { const i = W.resins.findIndex((r) => (r.x - b.x) ** 2 + (r.y - b.y) ** 2 + (r.z - b.z) ** 2 < 36); if (i >= 0) { this.set(e, Hint.resin, i); return; } }
    }
  }
  private set(e: Ent, h: number, ref: number) { e.hint = h; e.hintRef = ref & 65535; }
  atWater(e: Ent) { const b = e.body, W = this.g.world, d = (b.x - POND.x) ** 2 + (b.z - POND.z) ** 2; if (d < 440 * 440 && b.y < POND.level + 1.7) return true; const q = W.birdbath; return (b.x - q[0]) ** 2 + (b.z - q[2]) ** 2 < (q[3] + 5) ** 2 && Math.abs(b.y - q[1]) < 2.4; }

  /** E basılıyken seçili işi ilerletir. */
  run(e: Ent, dt: number) {
    const on = e.held(Btn.use) && e.hint > Hint.land && e.body.mode === Mode.walk; if (!on) { if (e.busy) { if (e.act === e.busy) e.setAct(Act.none); e.busy = 0; } e.prog = 0; return; }
    const g = this.g, a = HINT_ACT[e.hint] ?? Act.clean, F = g.flora; e.setAct(a); e.busy = a;
    switch (e.hint) {
      case Hint.nectar: { const id = e.hintRef, got = F.sip(id, Math.min(0.55 * dt * e.skill('forager'), (1 - e.nectar - e.water) * CROP)); e.nectar += got / CROP; e.energy = Math.min(100, e.energy + got * 9); this.dust(e, id, dt * 0.35); g.gain(e, 'forager', got * 1.2); if (got > 0 && g.world.flowers[id]) e.site = { x: g.world.flowers[id]!.x, z: g.world.flowers[id]!.z, sp: g.world.flowers[id]!.sp, q: (e.site?.sp === g.world.flowers[id]!.sp ? e.site.q : 0) + got }; e.prog = F.nectar[id]!; if (got <= 1e-5) this.resolve(e); break; }
      case Hint.pollen: { const id = e.hintRef; this.dust(e, id, dt); e.prog = F.pollen[id]!; if (F.pollen[id]! < 0.03 || e.pollen >= 1) this.resolve(e); break; }
      case Hint.water: e.water = Math.min(1 - e.nectar, e.water + dt * 0.24); e.heat -= dt * 0.35; e.prog = e.water; if (e.water + e.nectar >= 0.995) this.resolve(e); break;
      case Hint.resin: e.resin = Math.min(1, e.resin + dt * 0.14 * e.skill('forager')); e.prog = e.resin; g.gain(e, 'forager', dt * 0.12); if (e.resin >= 1) this.resolve(e); break;
    }
  }
  /** Polen: tüylere tutunur, sepetlere taranır. Sepetin rengi çoğunluktaki türdür. */
  private dust(e: Ent, id: number, dt: number) { if (e.pollen >= 1 || e.resin > 0) return; const sp = this.g.world.flowers[id]!.sp, got = this.g.flora.gather(id, Math.min(0.6 * dt * e.skill('forager'), (1 - e.pollen) * BASKET)); if (got <= 0) return; if (e.pollen < 0.06) e.pollenSp = sp; e.pollen += got / BASKET; e.dust = Math.min(1, e.dust + got * 0.4); this.g.gain(e, 'forager', got * 1.2); }
}
