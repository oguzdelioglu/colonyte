// Yaban: her canlının davranışı, uyarı süresi, atılışla kaçınma ve karşı vuruş, avın payı, yeni görevler, seçenekler, yetenekler, dünya olayları.

import assert from 'node:assert/strict';
import test from 'node:test';
import { force, possible, take } from '../../server/duty.ts';
import type { Ent } from '../../server/ent.ts';
import type { Beast } from '../../server/wild.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Btn, DASH, Kind } from '../../shared/constants.ts';
import { ringAt } from '../../shared/rings.ts';
import { AREAS, blooms, dewSpots, GROUNDS, WILD } from '../../shared/wild.ts';
import { World, ZONE_KEYS } from '../../shared/world.ts';
import { Player, run, work, world } from './helpers.ts';

/** Uçabilen, dersleri bitmiş yetişkin arı. */
function adult(o: Parameters<typeof world>[0] = {}, kind = 0) {
  const g = world({ bees: 4, ...o });
  const p = new Player(g).join({ kind });
  run(g, 0.2, [p]);
  const e = p.ent;
  if (!kind) g.emerge(e);
  e.owner!.profile.meta.taught = 3;
  Object.assign(e, { age: 22, energy: 90, hp: 100, heat: 37 });
  return { g, p, e };
}
const put = (e: Ent, x: number, y: number, z: number) =>
  Object.assign(e.body, { mode: Mode.fly, x, y, z, vx: 0, vy: 0, vz: 0, nx: 0, ny: 1, nz: 0, air: 1 });
const beside = (e: Ent, b: Beast, dx: number, dy: number, dz: number) =>
  put(e, b.e.body.x + dx, b.e.body.y + dy, b.e.body.z + dz);

test('avlaklar: her bölgenin sakini yerleşir, adlar ve merkezler tutar', () => {
  const W = new World();
  assert.equal(GROUNDS.length, ZONE_KEYS.length);
  assert.equal(AREAS.length, ZONE_KEYS.length);
  for (let z = 0; z < 8; z++) assert.equal(W.zone(AREAS[z]!.x, AREAS[z]!.z), z, ZONE_KEYS[z]);
  assert.equal(dewSpots(W).length, 5);
  for (const d of dewSpots(W)) assert.equal(W.zone(d.x, d.z), 7);
  const { g } = adult({ wild: true, season: 1.2 });
  run(g, 30);
  GROUNDS.forEach((G, z) => {
    for (const [k, n] of G.foes)
      assert.ok(g.wild.alive(k, z) === n, `${ZONE_KEYS[z]}: ${WILD[k]!.key} ${g.wild.alive(k, z)}/${n}`);
  });
  for (const b of g.wild.list) {
    const p = b.e.body;
    assert.ok(p.y > g.world.height(p.x, p.z) - 0.5 && Number.isFinite(p.y), WILD[b.e.kind]!.key);
  }
});
for (const [kind, zone, dx, dy, dz] of [
  [Kind.crab, 0, 0.4, 0.8, 0.4],
  [Kind.mantis, 1, 3, 4, 3],
  [Kind.lizard, 2, 6, 3, 6],
  [Kind.dragonfly, 6, 30, 0, 0],
] as const) {
  test(`${WILD[kind]!.key}: önce uyarır, sonra vurur; atılan kaçar ve karşı vuruş kazanır`, () => {
    for (const dash of [false, true]) {
      const { g, p, e } = adult();
      const b = g.wild.spawn(kind, zone)!;
      assert.ok(b, 'yerleşemedi');
      b.cool = 0;
      let warned = -1;
      let t0 = 0;
      let over = -1;
      g.sky.windX = g.sky.windZ = 0;
      beside(e, b, dx, dy, dz);
      const home = { ...e.body };
      run(g, 14, [p], (t) => {
        if (warned < 0) {
          if (kind !== Kind.dragonfly) Object.assign(e.body, home);
          if (p.last('aim')) {
            warned = t;
            assert.equal(p.last('aim').k, kind);
            assert.equal(e.hp >= 99, true, 'uyarmadan vurdu');
          }
        } else if (!dash && kind !== Kind.dragonfly) Object.assign(e.body, home);
        if (dash && warned >= 0 && t > warned + WILD[kind]!.aim - 0.12 && !t0) {
          t0 = 1;
          Object.assign(p.input, { btn: Btn.dash, wx: 1, wy: 0.4, wz: 0 });
        } else if (t0) p.input.btn = 0;
        if (p.last(dash ? 'dodge' : 'hurt')) {
          over = t;
          return true;
        }
        return false;
      });
      assert.ok(warned >= 0, 'hiç saldırmadı');
      assert.ok(over >= 0, dash ? 'kaçamadı' : 'vuramadı');
      assert.ok(over - warned > WILD[kind]!.aim * 0.8, `uyarı kısa: ${(over - warned).toFixed(2)}`);
      if (dash) {
        assert.equal(p.last('hurt'), undefined);
        assert.ok(e.riposte > g.time);
        assert.ok((e.stat.dash ?? 0) >= 1);
      } else assert.ok(e.hp < 100 - WILD[kind]!.dmg * 0.7 && e.hp > 0, `can ${e.hp}`);
    }
  });
}
test('atılış: hızlandırır, enerji yakar, bekleme süresi dolmadan yinelenmez; istemci ile sunucu aynı yere varır', () => {
  const { g, p, e } = adult();
  put(e, 0, 120, 0);
  run(g, 0.2, [p]);
  const x0 = e.body.x;
  const en = e.energy;
  Object.assign(p.input, { wx: 1, btn: Btn.dash });
  run(g, DASH.time, [p]);
  const far = e.body.x - x0;
  assert.ok(far > 26, `${far.toFixed(1)} cm`);
  assert.ok(en - e.energy > 2);
  const n = e.stat.dash;
  run(g, 1.2, [p]);
  assert.equal(e.stat.dash, n);
  run(g, 1.2, [p]);
  assert.equal(e.stat.dash, n! + 1);
  e.energy = 2;
  run(g, 3, [p]);
  const k = e.stat.dash;
  run(g, 3, [p]);
  assert.equal(e.stat.dash, k, 'enerjisiz atılamaz');
});
test('av: karşı vuruş güçlüdür, öldüren ve vuran payını alır, ölen bir süre sonra yerine gelir', () => {
  const { g, p, e } = adult();
  const q = new Player(g).join();
  const f = q.ent;
  run(g, 0.1, [p, q]);
  g.emerge(f);
  Object.assign(f, { age: 22, hp: 100, heat: 37 });
  const b = g.wild.spawn(Kind.crab, 0)!;
  b.cool = 99;
  b.t = 99;
  for (const x of [e, f]) {
    beside(x, b, 0.3, 0.9, 0.3);
    x.input.yaw = Math.atan2(0.3, 0.3);
  }
  run(g, 0.4, [p]);
  beside(e, b, 0.3, 0.9, 0.3);
  g.combat.hurt(b.e, 5, f, 'sting');
  e.riposte = g.time + 9;
  const xp = f.xp.guard;
  const hp = b.e.hp;
  p.input.btn = Btn.attack;
  Object.assign(p.input, { yaw: Math.PI / 4, pitch: -0.6 });
  run(g, 0.1, [p]);
  assert.ok(hp - b.e.hp > 28, `${(hp - b.e.hp).toFixed(0)} hasar`);
  assert.equal(p.last('hit').crit, 1);
  g.combat.hurt(b.e, 99, e, 'sting');
  run(g, 0.2, [p, q]);
  assert.equal(p.last('slain').own, 1);
  assert.equal(q.last('slain').own, 0);
  assert.ok(f.xp.guard > xp);
  assert.equal(e.stat.crab, 1);
});
test('karınca nöbeti ve çam balı: öz hızla dolar, karınca ısırır', () => {
  const { g, p, e } = adult();
  const d = dewSpots(g.world)[0]!;
  const a = g.wild.spawn(Kind.ant, 7)!;
  assert.ok(a);
  force(g, e, 'dew');
  e.nectar = 0;
  Object.assign(e.body, {
    mode: Mode.walk,
    x: d.x + d.nx * 0.38,
    y: d.y,
    z: d.z + d.nz * 0.38,
    nx: d.nx,
    ny: 0,
    nz: d.nz,
    hx: 0,
    hy: 1,
    hz: 0,
  });
  run(g, 0.3, [p]);
  assert.equal(e.hint, Hint.dew);
  p.input.btn = Btn.use;
  const t = run(g, 8, [p], () => e.duty!.k !== 'dew');
  assert.ok(t < 6, `${t}`);
  assert.ok(e.nectar > 0.45);
  Object.assign(a.e.body, { x: e.body.x, y: e.body.y - 2.5, z: e.body.z });
  a.cool = 0;
  run(g, 5, [p], () => !!p.last('hurt'));
  assert.equal(p.last('hurt').c, 'ant');
});
test('mum güvesi peteği kirletir, iğneyle ölür', () => {
  const { g, p, e } = adult({ day: 0 });
  const b = g.wild.spawn(Kind.moth, 8)!;
  assert.ok(b);
  g.stand(e, g.world.cell(100));
  const n = g.colony.count[Cell.dirty]!;
  run(g, 45, [p]);
  assert.ok(g.colony.count[Cell.dirty]! !== n || b.e.gone);
  assert.ok(b.e.alive);
  g.combat.hurt(b.e, 30, e, 'sting');
  assert.equal(e.stat.moth, 1);
});
test('çöp atma, halka yarışı, tarla ve sefer görevleri baştan sona yapılabilir', () => {
  const { g, p, e } = adult();
  const W = g.world;
  force(g, e, 'trash');
  for (let k = 0; k < 2; k++) {
    const i = g.colony.pick(Cell.dirty, 20, () => g.rng.next());
    e.hint = Hint.take;
    e.hintRef = i;
    g.stand(e, W.cell(i));
    work(g, e, Hint.take, i, () => e.cargo > 0);
    assert.equal(e.cargo, 1);
    const o = W.gate(80);
    put(e, o[0], o[1], o[2]);
    run(g, 0.2, [p]);
    assert.equal(e.cargo, 0);
  }
  assert.equal(p.last('done').k, 'trash');
  force(g, e, 'race');
  for (let i = 0; i < 6; i++) {
    const r = ringAt(W, 'race', i);
    put(e, r[0], r[1], r[2]);
    run(g, 0.1, [p]);
  }
  run(g, 0.1, [p]);
  assert.equal(p.last('done').k, 'race');
  force(g, e, 'race');
  {
    const r = ringAt(W, 'race', 0);
    put(e, r[0], r[1], r[2]);
    run(g, 1, [p]);
    assert.equal(e.duty!.n, 1);
    assert.ok(e.duty!.ttl! > 20);
    put(e, 0, 200, 900);
    run(g, 32, [p], () => !!p.last('late'));
    assert.equal(e.duty!.n, 0);
  }
  force(g, e, 'field');
  const z = e.duty!.zone!;
  for (const f of blooms(W, z).slice(0, 6)) {
    e.lastFlower = -1;
    e.hint = Hint.pollen;
    e.pollen = 0;
    e.hintRef = f.id;
    e.body.mode = Mode.walk;
    g.flora.pollen[f.id] = 1;
    for (const btn of [0, Btn.use]) {
      e.input.btn = btn;
      g.acts.run(e, 0.1);
    }
  }
  run(g, 0.1, [p]);
  assert.equal(p.last('done').k, 'field');
  force(g, e, 'trip');
  const A = AREAS[e.duty!.zone!]!;
  put(e, A.x, W.height(A.x, A.z) + 30, A.z);
  run(g, 0.2, [p]);
  assert.equal(e.duty!.n, 1);
  g.count(e, 'sip', 4.1);
  assert.equal(e.duty!.n, 2);
  g.stand(e, W.cell(100));
  run(g, 0.2, [p]);
  assert.equal(p.last('done').k, 'trip');
  force(g, e, 'trip');
  const B = AREAS[e.duty!.zone!]!;
  e.pollen = 0;
  put(e, B.x, W.height(B.x, B.z) + 30, B.z);
  run(g, 0.2, [p]);
  assert.equal(e.duty!.n, 1);
  e.pollen = 1;
  put(e, B.x, W.height(B.x, B.z) + 30, B.z);
  run(g, 0.2, [p]);
  assert.equal(e.duty!.n, 2, 'dolu sepet yeter: yalnız polen veren tarlada takılmaz');
});
test('seçenekler: üç farklı iş, tehlike arttıkça ödül artar, seçilen görev olur, seri çarpanı işler', () => {
  const { g, p, e } = adult({ wild: true, seed: 5 });
  run(g, 5, [p]);
  let three = 0;
  let risky = 0;
  const kinds = new Set<string>();
  for (let i = 0; i < 40; i++) {
    force(g, e, 'patrol');
    g.count(e, 'patrol', 5);
    run(g, 0.1, [p]);
    const o = p.last('offer');
    assert.ok(o);
    const l = o.l as any[];
    if (l.length === 3) three++;
    assert.equal(new Set(l.map((x) => x.k)).size, l.length);
    assert.equal(l[o.cur].k, e.duty!.k);
    for (const x of l) {
      kinds.add(x.k);
      assert.ok(possible(g, e, x.k), x.k);
      if (x.risk > 1) risky++;
    }
    for (let j = 1; j < l.length; j++) assert.ok(l[j].risk >= l[j - 1].risk && l[j].e >= l[j - 1].e);
    const pickAt = (o.cur + 1) % l.length;
    assert.ok(take(g, e, pickAt));
    assert.equal(e.duty!.k, l[pickAt].k);
    e.energy = 40;
  }
  assert.ok(three > 32, `üçlü ${three}`);
  assert.ok(risky > 40);
  assert.ok(kinds.size >= 14, [...kinds].join());
  assert.equal(e.streak, 5);
  force(g, e, 'mantis');
  g.count(e, 'mantis', 1);
  run(g, 0.1, [p]);
  assert.equal(p.last('done').xp, Math.round(18 * 1.4));
  assert.equal(p.last('done').risk, 3);
  g.fall(e, null);
  assert.equal(e.streak, 0);
  assert.equal(take(g, e, 0), false, 'yaralıyken seçilmez');
});
test('yetenek: düzey atlayan üç seçenekten birini alır, etkisi işler, yavruya geçebilir', () => {
  const { g, p, e } = adult();
  g.gain(e, 'forager', 13);
  run(g, 0.1, [p]);
  const o = p.last('perk');
  assert.equal(o.l.length, 3);
  g.message(p.c, { t: 'pick', k: 'yok' });
  assert.equal(e.perks.length, 0);
  e.choice = ['armor', 'quick', 'swift'];
  g.message(p.c, { t: 'pick', k: 'armor' });
  assert.deepEqual(e.perks, ['armor']);
  assert.equal(e.picks, 0);
  const h = e.hp;
  g.combat.hurt(e, 20, null, 'hornet');
  assert.ok(Math.abs(h - e.hp - 17) < 0.01);
  for (let i = 0; i < 30; i++) g.gain(e, 'guard', 100);
  for (let i = 0; i < 12; i++) if (e.choice.length) g.message(p.c, { t: 'pick', k: e.choice[0] });
  assert.ok(e.perks.length <= 6 && e.perks.length >= 5);
  assert.equal(new Set(e.perks).size, e.perks.length);
  g.die(e, null);
  g.message(p.c, { t: 'reborn', trait: 'armor' });
  assert.equal(p.ent.trait, 'armor');
  assert.deepEqual(p.ent.perks, []);
});
test('dünya olayları: başlar, ilerler, katkı yapan ödül alır, süre dolunca biter', () => {
  const { g, p, e } = adult();
  for (const k of ['flow', 'ants', 'moths', 'swarm'] as const) {
    p.got.length = 0;
    g.events.start(k);
    run(g, 0.2, [p]);
    const v = p.last('event');
    assert.equal(v.k, k);
    assert.ok(v.goal > 0);
    const c = g.events.cur!;
    if (k === 'flow') g.events.did(e, 'sip', c.zone, c.goal);
    else g.events.did(e, 'kill', k === 'ants' ? Kind.ant : k === 'moths' ? Kind.moth : Kind.dragonfly, c.goal);
    run(g, 0.2, [p]);
    const end = p.last('evend');
    assert.equal(end.ok, 1, k);
    assert.equal(end.mine, 1);
    assert.equal(g.events.cur, null);
    assert.equal(g.wild.list.filter((b) => b.guest && b.e.kind !== Kind.moth).length, 0, k);
  }
  g.events.start('ants');
  const honey = g.colony.honey + g.colony.nectar;
  run(g, 100, [p]);
  assert.ok(g.wild.alive(Kind.ant) > 0);
  assert.ok((g.events.cur?.lost ?? 0) > 0, 'karıncalar ağza varamadı');
  run(g, 70, [p], () => !!p.last('evend') && p.last('evend').ok === 0);
  assert.equal(p.last('evend').k, 'ants');
  void honey;
});
test('eşek arısı: tırtıl avı yuvaya besin olur, petekten bal çalınır', () => {
  const { g, p, e } = adult({ bees: 8 }, 1);
  const b = g.wild.spawn(Kind.grub, 0)!;
  force(g, e, 'grub');
  g.combat.hurt(b.e, 60, e, 'hornet');
  run(g, 0.1, [p]);
  assert.equal(e.prey, 1);
  assert.equal(p.last('done').k, 'grub');
  e.prey = 0;
  const i = g.colony.pick(Cell.honey, 30, (c) => g.colony.level(c));
  g.stand(e, g.world.cell(i));
  e.body.hy = 1;
  force(g, e, 'loot');
  for (let k = 0; k < 3; k++) {
    const n = e.stat.loot ?? 0;
    work(
      g,
      e,
      Hint.loot,
      g.colony.pick(Cell.honey, 30, (c) => g.colony.level(c)),
      () => (e.stat.loot ?? 0) > n,
    );
  }
  run(g, 0.1, [p]);
  assert.equal(p.last('done').k, 'loot');
});
