// Görev çeşitleri, acil görevler, dinlenme ve kolaylaştırılmış saldırı.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Brain } from '../../server/bots.ts';
import { adopt, type Duty, force, nextDuty, skip } from '../../server/duty.ts';
import type { Ent } from '../../server/ent.ts';
import type { Game } from '../../server/game.ts';
import { HUNGER_FLOOR } from '../../server/life.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Cell, neighbors } from '../../shared/comb.ts';
import { Btn, Kind } from '../../shared/constants.ts';
import { ringAt } from '../../shared/rings.ts';
import { REST } from '../../shared/rules.ts';
import { HIVE, Hit, POND } from '../../shared/world.ts';
import { Player, run, world } from './helpers.ts';

const C = 2 * 4800 + 40 * 60 + 30;
const face = (e: Ent, o: Ent) => {
  const b = e.body;
  const x = o.body.x - b.x;
  const y = o.body.y - b.y;
  const z = o.body.z - b.z;
  const d = Math.hypot(x, y, z) || 1;
  b.hx = x / d;
  b.hy = y / d;
  b.hz = z / d;
};
const start = (o = {}) => {
  const g = world({ bees: 4, ...o });
  const p = new Player(g).join();
  const e = p.ent;
  g.emerge(e);
  return { g, p, e };
};
const fly = (e: Ent, x: number, y: number, z: number) =>
  Object.assign(e.body, { x, y, z, vx: 0, vy: 0, vz: 0, mode: Mode.fly, air: 1 });
/** Açık, düz bir çayır noktasında yere konmuş arı. */
const sit = (g: Game, e: Ent, x = 160, z = -330) => {
  Object.assign(e.body, {
    x,
    z,
    y: g.world.height(x, z) + 0.38,
    vx: 0,
    vy: 0,
    vz: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    hx: 0,
    hy: 0,
    hz: -1,
    mode: Mode.walk,
    tag: 0,
    ref: 0,
    air: 0,
  });
};

test('alıştırma uçuşu: dört halkadan sırayla geçince ders biter', () => {
  const { g, p, e } = start();
  force(g, e, 'orient');
  assert.equal(e.duty!.step, 6);
  run(g, 0.1, [p]);
  for (let i = 0; i < 4; i++) {
    assert.equal(e.duty!.k, 'orient');
    const r = ringAt(g.world, 'orient', i);
    assert.ok(Math.abs(e.duty!.n - i) < 1e-6);
    fly(e, r[0], r[1], r[2]);
    Object.assign(e, { energy: 90, heat: 37 });
    run(g, 0.1, [p]);
  }
  assert.deepEqual([e.duty!.k, e.duty!.step], ['sip', 7]);
  const d = p.all('done').pop();
  assert.equal(d.k, 'orient');
  assert.ok(d.total >= 1);
  for (let i = 0; i < 4; i++) {
    const r = ringAt(g.world, 'orient', i);
    assert.ok(g.world.nearest(r[0], r[1], r[2], new Hit()).d > 6, `halka ${i} bir yüzeye değiyor`);
  }
});
test('devriye ve keşif: halkalar ağacın gövdesine girmez, varınca görev biter', () => {
  const { g, p, e } = start();
  for (let i = 0; i < 5; i++) {
    const r = ringAt(g.world, 'patrol', i);
    assert.ok(g.world.nearest(r[0], r[1], r[2], new Hit()).d > 6, `halka ${i} bir yüzeye değiyor`);
  }
  force(g, e, 'visit');
  const a = e.duty!.at!;
  assert.equal(a.length, 4);
  fly(e, a[0], a[1], a[2]);
  Object.assign(e, { energy: 90, heat: 37 });
  run(g, 0.2, [p]);
  assert.equal(p.last('done').k, 'visit');
  assert.equal(p.last('done').zone, 4);
  assert.notEqual(e.duty!.k, 'visit');
});
test('görevler çeşitlidir: aynı iş üst üste gelmez', () => {
  const { g, e } = start({ bees: 8 });
  const all = new Set<string>();
  for (const age of [1, 6, 14, 19, 30]) {
    let prev = '';
    for (let i = 0; i < 60; i++) {
      e.age = age;
      e.duty = { ...e.duty!, step: 99, next: undefined };
      nextDuty(g, e);
      assert.notEqual(e.duty!.k, prev, `yaş ${age}`);
      prev = e.duty!.k;
      all.add(prev);
    }
  }
  for (const k of ['orient', 'emerge']) assert.ok(!all.has(k));
  assert.ok(all.size >= 14, [...all].join(' '));
});
test('başka görev istenebilir, ama hücrede ve art arda istenemez', () => {
  const g = world({ bees: 4 });
  const p = new Player(g).join();
  const e = p.ent;
  assert.equal(skip(g, e), false);
  g.emerge(e);
  e.duty = { k: 'nectar', goal: 24, n: 3, job: 'forager', step: 99 };
  g.message(p.c, { t: 'skip' });
  const k = e.duty!.k;
  assert.notEqual(k, 'nectar');
  g.message(p.c, { t: 'skip' });
  assert.equal(e.duty!.k, k, 'arka arkaya istek yok sayılır');
  run(g, 5, [p]);
  const was = e.duty!.k;
  g.message(p.c, { t: 'skip' });
  assert.notEqual(e.duty!.k, was);
});
test('acil görev: yaralı arı araya girer, kurtarınca eski işe dönülür', () => {
  const { g, p, e } = start({ bees: 6 });
  e.owner!.profile.meta.lives = 1;
  e.age = 6;
  e.duty = { k: 'feed', goal: 4, n: 1, job: 'nurse', step: 99 };
  const o = g.ents.find((x) => x.bot && x.isBee)!;
  g.stand(e, g.world.cell(C));
  g.stand(o, g.world.cell(C + 2));
  g.combat.hurt(o, 500, null, 'frog');
  run(g, 1.6, [p]);
  assert.equal(e.duty!.k, 'rescue');
  assert.equal(e.duty!.who, o.id);
  assert.ok(p.last('duty').at);
  face(e, o);
  g.acts.resolve(e);
  assert.equal(e.hint, Hint.rescue);
  p.input.btn = Btn.use;
  run(g, 6, [p], () => o.hp > 0);
  assert.ok(o.hp > 0);
  run(g, 0.2, [p]);
  assert.equal(p.last('done').k, 'rescue');
  assert.deepEqual([e.duty!.k, Math.floor(e.duty!.n)], ['feed', 1]);
});
test('acil görev: eşek arısı kovana gelince savunma çağrısı, uzaklaşınca sakinleşir', () => {
  const { g, p, e } = start({ bees: 3 });
  e.owner!.profile.meta.lives = 1;
  e.age = 19;
  e.duty = { k: 'guard', goal: 20, n: 5, job: 'guard', step: 99 };
  const h = g.spawnBot(Kind.hornet);
  fly(h, HIVE.x + 20, g.world.hiveY, HIVE.z + 130);
  fly(e, HIVE.x - 40, g.world.hiveY, HIVE.z + 150);
  Object.assign(e, { energy: 90, heat: 37 });
  g.combat.alarm(h.body.x, h.body.y, h.body.z, null);
  run(g, 1.2, [p]);
  assert.equal(e.duty!.k, 'defend');
  assert.equal(e.duty!.who, h.id);
  g.remove(h);
  run(g, 1.6, [p]);
  assert.equal(e.duty!.k, 'guard');
  assert.ok(e.duty!.n >= 5);
  assert.equal(p.last('calm').k, 'defend');
});
test('eski kayıtlar: ders sırası değişince aynı ders yeni yerinden sürer, acil görev kaydedilmez', () => {
  const { e } = start();
  const put = (d: Duty) => {
    e.duty = d;
    adopt(e);
    return e.duty;
  };
  assert.deepEqual([put({ k: 'sip', goal: 2, n: 1, job: 'forager', step: 6 })!.step, e.duty!.n], [7, 1]);
  assert.equal(put({ k: 'nectar', goal: 6, n: 2, job: 'forager', step: 7 })!.step, 8);
  assert.equal(put({ k: 'feed', goal: 2, n: 0, job: 'nurse', step: 4 })!.step, 4);
  const back: Duty = { k: 'clean', goal: 4, n: 2, job: 'cleaner', step: 99 };
  assert.equal(put({ k: 'rescue', goal: 1, n: 0, job: 'nurse', step: 99, who: 5, ttl: 9, back }), back);
});
test('enerjisi biten arı konup dinlenerek yarım dakikada uçacak güce kavuşur', () => {
  const { g, p, e } = start({ bees: 2 });
  sit(g, e);
  Object.assign(e, { energy: 0, hp: 60, heat: 34 });
  run(g, 0.4, [p]);
  assert.equal(e.hint, Hint.rest);
  p.input.btn = Btn.use;
  const t = run(g, 60, [p], () => e.energy >= REST - 0.6);
  assert.ok(t > 18 && t < 34, `${t.toFixed(0)} sn`);
  assert.ok(e.hp >= 50);
  run(g, 1, [p]);
  assert.ok(e.energy <= REST + 1, 'dinlenmek karın doyurmaz');
  p.input.btn = 0;
  run(g, 0.5, [p]);
  assert.notEqual(e.hint, Hint.rest);
  console.log(`   dinlenme ${t.toFixed(0)} sn`);
});
test('su içmek de güç verir', () => {
  const { g, p, e } = start({ bees: 1 });
  let x = POND.x;
  let z = POND.z;
  for (let r = 60; r < 430; r += 4)
    if (g.world.height(POND.x + r, POND.z) > POND.level + 0.15) {
      x = POND.x + r;
      break;
    }
  sit(g, e, x, z);
  e.body.y = Math.max(g.world.height(x, z), POND.level) + 0.38;
  Object.assign(e, { energy: 10, water: 0, heat: 35 });
  run(g, 0.3, [p]);
  assert.equal(e.hint, Hint.water, `yer ${(e.body.y - POND.level).toFixed(2)}`);
  p.input.btn = Btn.use;
  run(g, 8, [p]);
  assert.ok(e.energy > 26, `${e.energy.toFixed(0)}`);
  assert.ok(e.water > 0.9);
});
test('açlık oyuncuyu tüketir ama öldürmez; botlar için kural aynıdır', () => {
  const { g, p, e } = start({ bees: 1 });
  sit(g, e);
  Object.assign(e, { energy: 0, hp: 40 });
  run(g, 150, [p], () => {
    e.energy = 0;
    e.heat = 34;
    return !e.up;
  });
  assert.ok(e.up && e.hp >= HUNGER_FLOOR - 1 && e.hp <= HUNGER_FLOOR + 1.5, `can ${e.hp.toFixed(1)}`);
});
test('saldırı tuşu basılı tutulunca menzildeki eşek arısı art arda sokulur', () => {
  const { g, p, e } = start({ bees: 1 });
  const h = g.spawnBot(Kind.hornet);
  h.bot = new Brain(g, h, 'idle');
  let hits = 0;
  const hold = () => {
    fly(e, 160, g.world.height(160, -330) + 60, -330);
    fly(h, 160, e.body.y, -333.4);
    e.energy = 90;
    h.hp = Math.max(h.hp, 60);
  };
  p.input.btn = Btn.attack;
  run(g, 5, [p], () => {
    hold();
    hits = p.all('hit').length;
  });
  assert.ok(hits >= 4, `${hits} vuruş`);
  const m = p.last('hit');
  assert.equal(m.id, h.id);
  assert.ok(m.hp > 0 && m.d > 0);
  const away = () => {
    fly(e, 160, g.world.height(160, -330) + 60, -330);
    fly(h, 160, 900, 0);
  };
  run(g, 0.5, [p], away);
  const n = p.all('hit').length;
  run(g, 2, [p], away);
  assert.equal(p.all('hit').length, n);
});
test('bitkin arı kirli gözün başında temizliğe değil dinlenmeye başlar; güçlenince işine döner', () => {
  const { g, p, e } = start({ bees: 2 });
  g.stand(e, g.world.cell(C));
  const c = g.world.cellAt(e.body.ref, e.body.nx, e.body.y + e.body.hy * 0.55, e.body.z + e.body.hz * 0.55);
  assert.ok(c >= 0);
  for (const i of [c, ...neighbors(c, [])]) g.colony.set(i, Cell.dirty, 0);
  force(g, e, 'clean');
  Object.assign(e, { energy: 60, hp: 100, heat: 36, nectar: 0, pollen: 0, water: 0 });
  g.acts.resolve(e);
  assert.equal(e.hint, Hint.clean);
  e.energy = 8;
  g.acts.resolve(e);
  assert.equal(e.hint, Hint.rest);
  p.input.btn = Btn.use;
  const t = run(g, 40, [p], () => e.hint === Hint.clean);
  assert.ok(e.energy >= 29 && e.energy < 46, `${e.energy.toFixed(0)} enerjide bıraktı`);
  assert.ok(t < 34);
  p.input.btn = 0;
});
test('karşılıklı temizlik, besin paylaşma ve tür tatma görevleri: her arı ve her tür bir kez sayılır', () => {
  const { g, p, e } = start({ bees: 4 });
  const [a, b] = g.ents.filter((x) => x.bot && x.isBee) as [Ent, Ent];
  for (const o of [a, b]) o.bot = new Brain(g, o, 'idle');
  force(g, e, 'groom');
  g.stand(e, g.world.cell(C));
  g.stand(a, g.world.cell(C + 2));
  g.stand(b, g.world.cell(C + 400));
  face(e, a);
  a.hp = 50;
  g.acts.resolve(e);
  assert.equal(e.hint, Hint.groom);
  p.input.btn = Btn.use;
  run(g, 3.4, [p], () => {
    face(e, a);
  });
  assert.equal(e.duty!.n, 1);
  assert.ok(a.hp > 60);
  assert.notEqual(e.hint, Hint.groom, 'aynı arı ikinci kez sayılmaz');
  force(g, e, 'give');
  e.nectar = 0.8;
  face(e, a);
  g.acts.resolve(e);
  assert.equal(e.hint, Hint.give);
  run(g, 9, [p], () => {
    face(e, a);
    return e.duty!.k !== 'give';
  });
  run(g, 0.1, [p]); /* olaylar iki tikte bir yollanır */
  assert.equal(p.last('done').k, 'give');
  p.input.btn = 0;
  force(g, e, 'taste');
  const w = g.world;
  const one = (sp: number) => w.flowers.findIndex((f) => f.sp === sp);
  const kinds = [
    ...new Set(w.flowers.filter((f) => w.open[f.sp] && g.flora.pollen[f.id]! > 0.3).map((f) => f.sp)),
  ].slice(0, 2);
  for (const sp of [kinds[0]!, kinds[0]!, kinds[1]!]) {
    e.pollen = 0;
    e.nectar = 0;
    const i = one(sp);
    e.hint = Hint.pollen;
    e.hintRef = i;
    e.lastFlower = -1;
    e.body.mode = Mode.walk;
    for (const btn of [0, Btn.use]) {
      e.input.btn = btn;
      g.acts.run(e, 0.1);
    }
  }
  assert.deepEqual([e.duty!.n, e.duty!.seen!.length], [2, 2]);
});
