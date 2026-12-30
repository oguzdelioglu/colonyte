// Timed work: one press does one unit, the release is judged on the server, holding or tapping the key gains nothing.

import assert from 'node:assert/strict';
import test from 'node:test';
import { force } from '../../server/duty.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Cell, neighbors } from '../../shared/comb.ts';
import { Btn } from '../../shared/constants.ts';
import { GRADE, WORK, ZONE } from '../../shared/rules.ts';
import { Player, run, world } from './helpers.ts';

const C = 2 * 4800 + 40 * 60 + 30;
/** A bee standing on dirty cells with the cleaning task. */
function cleaner(skilled = true) {
  const g = world({ bees: 2 });
  const p = new Player(g).join();
  const e = p.ent;
  g.emerge(e);
  e.age = 1;
  g.stand(e, g.world.cell(C));
  const c = g.world.cellAt(e.body.ref, e.body.nx, e.body.y + e.body.hy * 0.55, e.body.z + e.body.hz * 0.55);
  for (const i of [c, ...neighbors(c, [])]) g.colony.set(i, Cell.dirty, 0);
  force(g, e, 'clean');
  Object.assign(e, { energy: 60, hp: 100, heat: 36 });
  p.skilled = skilled;
  run(g, 0.2, [p]);
  assert.equal(e.hint, Hint.clean);
  return { g, p, e };
}

test('holding the key finishes one unit only, slowly and for less', () => {
  const { g, p, e } = cleaner(false);
  p.input.btn = Btn.use;
  const t = run(g, 12, [p], () => (e.stat.clean ?? 0) > 0);
  const xp = e.xp.cleaner;
  assert.ok(t > WORK.clean / e.skill('cleaner'), `${t}`);
  assert.ok(Math.abs(xp - GRADE.plain) < 1e-6, `${xp}`);
  assert.ok(e.spent);
  run(g, 12, [p]);
  assert.equal(e.stat.clean, 1, 'the next cell needs a new press');
  p.input.btn = 0;
  run(g, 0.2, [p]);
  assert.ok(!e.spent);
  p.input.btn = Btn.use;
  run(g, 12, [p]);
  assert.equal(e.stat.clean, 2);
  assert.deepEqual(
    p.all('work').map((m) => m.q),
    [1, 1],
  );
});
test('releasing in the bright zone finishes at once with a bonus and builds a run', () => {
  const { g, p, e } = cleaner();
  p.input.btn = Btn.use;
  const energy = e.energy;
  const t = run(g, 6, [p], () => (e.stat.clean ?? 0) > 0);
  assert.ok(t < WORK.clean / e.skill('cleaner'), `${t}`);
  assert.ok(Math.abs(e.xp.cleaner - GRADE.fine) < 1e-6);
  assert.ok(e.energy > energy);
  run(g, 6, [p], () => e.stat.clean === 3);
  run(g, 0.1, [p]);
  assert.deepEqual(
    p.all('work').map((m) => [m.q, m.n]),
    [
      [2, 1],
      [2, 2],
      [2, 3],
    ],
  );
});
test('tapping and early releases never finish anything', () => {
  const { g, p, e } = cleaner(false);
  for (let k = 0; k < 40; k++) {
    p.input.btn = Btn.use;
    run(g, 0.2, [p]);
    p.input.btn = 0;
    run(g, 0.07, [p]);
  }
  assert.equal(e.stat.clean ?? 0, 0);
  p.input.btn = Btn.use;
  run(g, 1, [p]);
  p.input.btn = 0;
  run(g, 0.2, [p]);
  assert.equal(e.stat.clean ?? 0, 0);
  assert.equal(p.last('work').q, 0);
  assert.equal(e.work, 0);
});
test('a late release keeps the progress, the next press finishes it as plain work', () => {
  const { g, p, e } = cleaner(false);
  p.input.btn = Btn.use;
  run(g, 8, [p], () => e.sweet > 0 && e.work > e.sweet + e.wide + ZONE.grace * 2);
  p.input.btn = 0;
  run(g, 0.5, [p]);
  assert.equal(e.stat.clean ?? 0, 0);
  assert.ok(e.work > e.sweet);
  p.input.btn = Btn.use;
  run(g, 6, [p], () => (e.stat.clean ?? 0) > 0);
  run(g, 0.1, [p]);
  assert.equal(e.stat.clean, 1);
  assert.equal(p.last('work').q, 1);
});
test('the bright zone moves from press to press and always fits on the ring', () => {
  const { g, p, e } = cleaner();
  const seen = new Set<string>();
  p.input.btn = Btn.use;
  run(g, 14, [p], () => {
    if (e.sweet) {
      seen.add(e.sweet.toFixed(3));
      assert.ok(e.sweet >= ZONE.from && e.sweet + e.wide <= ZONE.to + ZONE.max);
    }
  });
  assert.ok(seen.size > 3, [...seen].join());
});
test('a press used on one flower does not drink from the next', () => {
  const { g, p, e } = cleaner(false);
  const W = g.world;
  const L = W.flowers.filter((f) => W.open[f.sp] && g.flora.nectar[f.id]! > 0.3).slice(0, 2);
  const sit = (f: (typeof L)[0]) =>
    Object.assign(e.body, {
      mode: Mode.walk,
      x: f.x + f.nx * 0.4,
      y: f.y + f.ny * 0.4,
      z: f.z + f.nz * 0.4,
      nx: f.nx,
      ny: f.ny,
      nz: f.nz,
      vx: 0,
      vy: 0,
      vz: 0,
    });
  assert.equal(L.length, 2);
  e.nectar = 0;
  const on = (f: (typeof L)[0], btn: number, sec: number) => {
    sit(f);
    for (let t = 0; t < sec * 30; t++) {
      e.hint = Hint.nectar;
      e.hintRef = f.id;
      e.input.btn = btn;
      g.acts.run(e, 1 / 30);
    }
  };
  on(L[0]!, Btn.use, 0.3);
  const n = e.nectar;
  assert.ok(n > 0);
  on(L[1]!, Btn.use, 0.5);
  assert.equal(e.nectar, n);
  on(L[1]!, 0, 0.1);
  on(L[1]!, Btn.use, 0.3);
  assert.ok(e.nectar > n);
});
