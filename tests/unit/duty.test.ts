// Dersler ve görevler: hiçbir oyuncu yapamayacağı bir işte takılı kalmaz. Yeni oyuncunun korunması ve kurtarılması.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Brain } from '../../server/bots.ts';
import { force, nextDuty, possible } from '../../server/duty.ts';
import type { Ent } from '../../server/ent.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Btn, Kind } from '../../shared/constants.ts';
import { HIVE } from '../../shared/world.ts';
import { Player, run, world } from './helpers.ts';

const C = 2 * 4800 + 40 * 60 + 30;
const face = (e: Ent, o: Ent) => {
  const b = e.body;
  const x = o.body.x - b.x;
  const y = o.body.y - b.y;
  const z = o.body.z - b.z;
  const d = Math.hypot(x, y, z);
  b.hx = 0;
  b.hy = y / d;
  b.hz = z / d;
};

test('ders tıkanmaz: tok oyuncu da besin isteyebilir, bal yemek de sayılır', () => {
  const g = world({ bees: 2 });
  const p = new Player(g).join();
  const e = p.ent;
  const n = g.ents.find((x) => x.bot && x.isBee)!;
  n.bot = new Brain(g, n, 'idle');
  g.emerge(e);
  assert.equal(e.duty!.k, 'ask');
  g.stand(e, g.world.cell(C));
  g.stand(n, g.world.cell(C + 2));
  face(e, n);
  e.energy = 85;
  g.acts.resolve(e);
  assert.equal(e.hint, Hint.ask, 'enerji 85 iken de sorulabilir');
  g.count(e, 'eat', 1);
  assert.equal(e.duty!.step, 2);
  e.energy = 85;
  g.acts.resolve(e);
  assert.notEqual(e.hint, Hint.ask, 'ders bitince tok arı besin istemez');
});
test('ders beklemez: ileriki işi yapan oraya geçer, geri dönmez', () => {
  const g = world({ bees: 2 });
  const e = new Player(g).join().ent;
  const at = () => [e.duty!.k, e.duty!.step, e.duty!.n];
  g.emerge(e);
  g.count(e, 'feed', 1);
  assert.deepEqual(at(), ['feed', 4, 1]);
  g.count(e, 'clean', 1);
  assert.deepEqual(at(), ['feed', 4, 1]);
  g.count(e, 'exit', 1);
  assert.deepEqual(at(), ['orient', 6, 0]);
  g.count(e, 'gather', 2);
  assert.deepEqual(at(), ['nectar', 8, 0]);
  g.count(e, 'pollen', 6);
  assert.equal(e.duty!.step, 99);
  assert.equal(e.owner!.profile.meta.taught, 1);
});
test('her mevsim, saat ve yaşta verilen görev o an yapılabilir', () => {
  const seen = new Set<string>();
  for (const season of [0.1, 0.6, 1.5, 2.5, 2.85, 3.05, 3.5, 3.9])
    for (const day of [0.02, 0.3, 0.5, 0.75, 0.9]) {
      const g = world({ bees: 1, season, day, seed: 3 });
      const e = new Player(g).join().ent;
      g.step();
      g.emerge(e);
      seen.add(e.duty!.k);
      if (season > 2.9)
        for (let i = 0; i < g.colony.cells.length; i++)
          if (([Cell.larva, Cell.egg, Cell.brood, Cell.dirty] as number[]).includes(g.colony.type(i)))
            g.colony.set(i, Cell.clean, 0);
      for (const age of [0.5, 5, 14, 19, 30])
        for (let k = 0; k < 12; k++) {
          e.age = age;
          nextDuty(g, e);
          seen.add(e.duty!.k);
          assert.ok(possible(g, e, e.duty!.k), `mevsim ${season} saat ${day} yaş ${age}: ${e.duty!.k}`);
        }
    }
  for (const k of ['ask', 'clean', 'feed', 'queen', 'build', 'honey', 'guard', 'nectar', 'pollen', 'warm', 'exit'])
    assert.ok(seen.has(k), `${k} hiç verilmedi`);
});
test('gece olunca çiçek görevi içerideki bir işe döner, ders sabah kaldığı yerden sürer', () => {
  const g = world({ bees: 2, season: 1.3, day: 0.95 });
  const p = new Player(g).join();
  const e = p.ent;
  g.emerge(e);
  e.duty = { k: 'sip', goal: 2, n: 0, job: 'forager', step: 7 };
  const t = run(g, 30, [p], () => e.duty!.k !== 'sip');
  assert.ok(t > 9 && t < 16, `${t.toFixed(0)} sn`);
  assert.equal(e.duty!.next, 7);
  run(g, 0.2, [p]);
  assert.equal(p.last('duty').step, 99);
  g.offset += 720 * 0.4;
  run(g, 1, [p]);
  nextDuty(g, e);
  assert.deepEqual([e.duty!.k, e.duty!.step], ['sip', 7]);
  e.duty = { k: 'nectar', goal: 40, n: 12, job: 'forager', step: 99 };
  g.offset += 720 * 0.6;
  e.nectar = 0.5;
  run(g, 20, [p]);
  assert.equal(e.duty!.k, 'nectar', 'yükü olan bölünmez');
});
test('eşek arısının dersleri: kanatlan, avlan, yuvayı doyur, salgıyı iç', () => {
  const g = world({ bees: 16, seed: 7 });
  const p = new Player(g).join({ kind: 1 });
  const e = p.ent;
  assert.deepEqual([e.duty!.k, e.duty!.step], ['exit', 20]);
  p.auto('hornet');
  const t = run(g, 560, [p], () => {
    if (e.duty!.step === 22) e.energy = Math.min(e.energy, 45);
    return e.duty!.step === 99;
  });
  run(g, 0.2, [p]);
  assert.ok(e.alive);
  assert.deepEqual(
    p.all('done').map((m) => m.k),
    ['exit', 'prey', 'nestfood', 'sap'],
    `${t.toFixed(0)} sn`,
  );
  assert.equal(e.duty!.step, 99);
  assert.equal(e.owner!.profile.meta.taught, 2);
  assert.ok(['prey', 'bite', 'visit', 'nestfood'].includes(e.duty!.k), e.duty!.k);
});
test('yuvadan hiç çıkmamış ve aç kalmış eşek arısı dönünce uçuş dersini ve enerji alır', () => {
  const g = world({ bees: 7 });
  const p = new Player(g).join({ kind: 1 });
  p.ent.duty = { k: 'prey', goal: 1, n: 0, job: '', step: 99 };
  p.ent.energy = 0;
  p.ent.age = 5;
  run(g, 0.5, [p]);
  p.leave();
  const q = new Player(g).join({ kind: 1, token: p.token });
  assert.ok(q.ent.age >= 5);
  assert.deepEqual([q.ent.duty!.k, q.ent.duty!.step], ['exit', 20]);
  assert.ok(q.ent.energy >= 30);
});
for (const [rookie, want] of [
  [true, false],
  [false, true],
] as const)
  test(`bot eşek arısı ${rookie ? 'yeni oyuncuya dokunmaz' : 'deneyimli oyuncuyu avlar'}`, () => {
    const g = world({ bees: 0 });
    const p = new Player(g).join();
    const e = p.ent;
    for (const x of [...g.ents]) if (x.bot && x.isBee) g.remove(x);
    g.emerge(e);
    if (!rookie) e.owner!.profile.meta.lives = 1;
    const h = g.spawnBot(Kind.hornet);
    Object.assign(h.body, { x: HIVE.x + 30, y: g.world.hiveY + 10, z: HIVE.z + 160, mode: Mode.fly, air: 1 });
    h.bot!.state = 'hunt';
    h.bot!.timer = 80;
    let hunts = 0;
    run(g, 70, [p], () => {
      h.energy = 90;
      Object.assign(e, { energy: 90, heat: 37, age: 1 });
      if (e.hp > 0 && e.body.mode !== Mode.held)
        Object.assign(e.body, { x: HIVE.x, y: g.world.hiveY - 10, z: HIVE.z + 150, mode: Mode.fly });
      hunts += p.got.filter((m) => m.t === 'hunt').length;
      p.got = p.got.filter((m) => m.t !== 'hunt');
      return hunts > 0;
    });
    assert.equal(hunts > 0, want);
    if (rookie) assert.equal(p.all('hurt').length, 0);
  });
test('yardım çağıran yaralı oyuncuya yakındaki bot arı gelir', () => {
  const g = world({ bees: 10, seed: 5 });
  const p = new Player(g).join({ name: 'Yaralı' });
  const e = p.ent;
  g.emerge(e);
  Object.assign(e.body, { x: 160, z: -330, y: g.world.height(160, -330) + 12, mode: Mode.fly, air: 1 });
  run(g, 0.2, [p]);
  g.combat.hurt(e, 500, null, 'frog');
  run(g, 6, [p]);
  assert.ok(e.hp <= 0);
  assert.ok(!g.ents.some((x) => x.bot?.help === e), 'çağrı yoksa kimse gelmez');
  g.message(p.c, { t: 'help' });
  const t = run(g, 52, [p], () => e.hp > 0);
  assert.ok(e.hp > 0, 'kurtarılmadı');
  assert.equal(p.last('coming').n, 2);
  run(g, 0.2, [p]);
  assert.ok(p.last('saved'));
  assert.ok(t > 3, `${t.toFixed(0)} sn`);
  console.log(`   kurtarma ${t.toFixed(0)} sn`);
});

test('kraliçeyi besleme: sırtı dönükken ve hücreler arasındayken de E hep kraliçeye gider, kraliçe bekler', () => {
  const g = world({ bees: 10 });
  const p = new Player(g).join();
  run(g, 0.2, [p]);
  const e = p.ent;
  const q = g.ents.find((x) => x.kind === Kind.queen)!;
  g.emerge(e);
  e.age = 6;
  e.jelly = 0.6;
  run(g, 1, [p]);
  Object.assign(e.body, {
    mode: Mode.walk,
    x: q.body.x,
    y: q.body.y - 3.4,
    z: q.body.z,
    nx: q.body.nx,
    ny: 0,
    nz: 0,
    hx: 0,
    hy: -1,
    hz: 0,
    tag: q.body.tag,
    ref: q.body.ref,
  });
  force(g, e, 'queen');
  q.energy = 97;
  const other = new Set<number>();
  const at = { x: q.body.x, y: q.body.y, z: q.body.z };
  run(g, 0.3, [p]);
  p.input.btn = Btn.use;
  const T = run(g, 10, [p], () => {
    if (e.duty?.k === 'queen') other.add(e.hint);
    return e.duty?.k !== 'queen';
  });
  assert.deepEqual([...other], [Hint.feedQueen], 'başka iş araya girdi');
  assert.ok(T > 3 && T < 7, `uzun sürdü: ${T}`);
  assert.ok(q.dist2(at) < 9, 'kraliçe beklemedi');
});
test('kraliçe yürürken yanındaki bakıcıyı bekler: arı ona yetişir', () => {
  const g = world({ bees: 10 });
  const p = new Player(g).join();
  run(g, 0.2, [p]);
  const e = p.ent;
  const q = g.ents.find((x) => x.kind === Kind.queen)!;
  g.emerge(e);
  e.age = 6;
  e.jelly = 0.6;
  force(g, e, 'queen');
  Object.assign(e.body, {
    mode: Mode.walk,
    x: q.body.x,
    y: q.body.y - 7,
    z: q.body.z + 1,
    nx: q.body.nx,
    ny: 0,
    nz: 0,
    hx: 0,
    hy: 1,
    hz: 0,
    tag: q.body.tag,
    ref: q.body.ref,
  });
  run(g, 0.2, [p]);
  const T = run(g, 6, [p], () => {
    const x = q.body.x - e.body.x;
    const y = q.body.y - e.body.y;
    const z = q.body.z - e.body.z;
    const l = Math.hypot(x, y, z) || 1;
    Object.assign(p.input, { wx: x / l, wy: y / l, wz: z / l });
    assert.ok(e.hint === 0 || e.hint === Hint.feedQueen, `hücre işi önerildi: ${e.hint}`);
    return e.hint === Hint.feedQueen;
  });
  assert.ok(T < 3, `yetişemedi: ${T}`);
});
