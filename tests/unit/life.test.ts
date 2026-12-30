// Tam ömür: bir oyuncu kozadan yaşlılık ölümüne kadar 168+ dakikalık ömrünü hızlandırılmış gerçek döngüde yaşar.

import assert from 'node:assert/strict';
import test from 'node:test';
import type { Role } from '../../server/bots.ts';
import { Mode } from '../../shared/actions.ts';
import { BEE_DAY_S, Btn, JOBS, LIFE_DAYS } from '../../shared/constants.ts';
import { Player, run, world } from './helpers.ts';

test('kozadan yaşlılığa tam bir ömür', () => {
  const g = world({ season: 0.55, day: 0.3, bees: 8 });
  g.sky.force = null;
  const p = new Player(g).join({ name: 'Ömür' });
  const e = p.ent;
  const marks: string[] = [];
  p.input.btn = Btn.use;
  run(g, 9, [p], () => e.body.mode === Mode.walk);
  let role: Role | '' = '';
  const levels: string[] = [];
  const t = run(g, (LIFE_DAYS + 8) * BEE_DAY_S, [p], (now) => {
    const want: Role =
      e.age < 3 ? 'cleaner' : e.age < 12 ? 'nurse' : e.age < 17 ? 'builder' : e.age < 18 ? 'guard' : 'forager';
    if (want !== role) {
      role = want;
      p.auto(want);
      marks.push(`${e.age.toFixed(0)}. gün ${want}`);
    }
    if (e.hp <= 0 && e.alive && e.cause !== 'age') {
      const n = g.ents.find((x) => x.isBee && x.up && x !== e)!;
      levels.push(`${e.age.toFixed(1)}. gün yaralandı (${e.cause})`);
      g.revive(e, n);
    }
    return !e.alive || now < 0;
  });
  run(g, 0.2, [p]);
  const c = p.last('death')?.card;
  assert.ok(c, `ömür bitmedi: yaş ${e.age.toFixed(1)}`);
  console.log(
    `  ${marks.join(', ')}\n  ${(t / 60).toFixed(0)} dk, ${levels.join(', ') || 'hiç yaralanmadı'}\n  kart ${JSON.stringify(c)}`,
  );
  assert.equal(c.cause, 'age');
  assert.ok(c.age >= LIFE_DAYS && c.age < LIFE_DAYS + 6, `yaş ${c.age}`);
  assert.ok(c.full);
  assert.ok(c.clean > 5, 'temizlik');
  assert.ok(c.fed > 20, 'larva besleme');
  assert.ok(c.built + c.honey > 0, 'örme ya da olgunlaştırma');
  assert.ok(c.flowers > 60, 'çiçek ziyareti');
  assert.ok(c.nectar > 100, 'nektar');
  assert.ok(e.wear > 0.2, 'kanat yıpranması');
  assert.ok(
    JOBS.some((j) => e.level(j) >= 3),
    'ustalık',
  );
});
