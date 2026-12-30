// Oyun kuralları: kota, ısı topu, dans, kayıt, kopma, yaralanma ve ağ. Hepsi hızlandırılmış gerçek döngüde.

import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Brain } from '../../server/bots.ts';
import { cleanName } from '../../server/names.ts';
import { Store } from '../../server/persist.ts';
import { Act, Hint, Mode } from '../../shared/actions.ts';
import { Btn, hornetCap, Kind } from '../../shared/constants.ts';
import { DANCE } from '../../shared/move.ts';
import { bearing, sunDir } from '../../shared/seasons.ts';
import { HIVE } from '../../shared/world.ts';
import { Player, run, world } from './helpers.ts';

test('eşek arısı kotası aşılamaz; dolunca botlar arı sayısını tamamlar', () => {
  const g = world({ bees: 28, hornets: true });
  const P = Array.from({ length: 12 }, () => new Player(g).join({ kind: 1 }));
  const ok = P.filter((p) => p.c.ent);
  const no = P.filter((p) => p.last('quota'));
  assert.equal(ok.length, hornetCap(28));
  assert.equal(ok.length, 4);
  assert.equal(no.length, 8);
  run(g, 6);
  const bees = g.count2(Kind.bee);
  assert.ok(bees >= 28);
  assert.ok(g.hornetPlayers <= Math.floor(bees / 7));
  assert.equal(g.count2(Kind.hornet), 4, 'bot eşek arıları oyunculara yer açtı');
  ok[0]!.leave();
  run(g, 65);
  no[0]!.join({ kind: 1 });
  assert.ok(no[0]!.c.ent, 'yer açılınca girilebiliyor');
});

for (const [n, dies] of [
  [7, false],
  [8, true],
] as const)
  test(`ısı topu: ${n} arı ${dies ? 'öldürür' : 'öldüremez'}`, () => {
    const g = world({ bees: n });
    const h = g.spawn(Kind.hornet);
    h.bot = new Brain(g, h, 'idle');
    Object.assign(h.body, { x: 60, y: g.world.height(60, -400) + 60, z: -400, mode: Mode.fly });
    const bees = g.ents.filter((e) => e.isBee).slice(0, n);
    for (const b of bees) {
      b.energy = 100;
      Object.assign(b.body, { x: h.body.x + 1, y: h.body.y, z: h.body.z, mode: Mode.fly });
      g.combat.cling(b, h);
    }
    let top = 0;
    const t = run(g, 110, [], () => {
      h.energy = 90;
      for (const b of bees) b.energy = Math.max(b.energy, 60);
      top = Math.max(top, h.core);
      return !h.alive;
    });
    assert.equal(!h.alive, dies, `en yüksek göğüs ısısı ${top.toFixed(2)} °C, ${t.toFixed(0)} sn`);
    if (dies) assert.equal(h.cause, 'ball');
    else assert.ok(top < 44 && h.clingers.size === n);
  });

test('dans yönü ve uzaklığı 10° ve %10 içinde doğru', () => {
  const g = world();
  const p = new Player(g).join();
  let worst = 0;
  let worstD = 0;
  for (const [x, z] of [
    [-780, 280],
    [720, -160],
    [0, -230],
    [-1250, -450],
    [330, 560],
    [950, 700],
  ] as const)
    for (const side of [2, 3]) {
      const e = p.ent;
      const b = e.body;
      g.stand(e, g.world.cell(side * 4800 + 40 * 60 + 30));
      e.site = { x, z, sp: 0, q: 9 };
      e.setAct(Act.none);
      p.input = { wx: 0, wy: 0, wz: 0, yaw: 0, pitch: 0, btn: 0 };
      run(g, 0.2, [p]);
      p.input.btn = Btn.dance;
      run(g, 0.1, [p]);
      p.input.btn = 0;
      assert.equal(b.mode, Mode.dance);
      const T = b.vz;
      const face = b.nx;
      // düz koşudaki gerçek yer değişiminden okunan açı: yüze dışarıdan bakan için yukarıdan saat yönünde
      run(g, 0.15, [p]);
      const y0 = b.y;
      const z0 = b.z;
      run(g, T * 0.7, [p]);
      const right = -(b.z - z0) * face;
      const read = Math.atan2(right, b.y - y0);
      const sun = sunDir(g.sky.cal.day);
      const dir = read + bearing(sun[0], sun[2]);
      const want = bearing(x - HIVE.x, z - HIVE.z);
      const err = Math.abs(Math.atan2(Math.sin(dir - want), Math.cos(dir - want))) * 57.3;
      const dist = Math.hypot(x - HIVE.x, z - HIVE.z);
      worst = Math.max(worst, err);
      worstD = Math.max(worstD, Math.abs(DANCE.dist(T) - dist) / dist);
      const wide = b.mode;
      assert.equal(wide, Mode.dance);
      p.input.btn = Btn.up;
      run(g, 0.1, [p]);
      p.input.btn = 0;
      assert.notEqual(b.mode, Mode.dance);
    }
  assert.ok(worst <= 10, `en büyük yön hatası ${worst.toFixed(1)}°`);
  assert.ok(worstD <= 0.1, `uzaklık hatası %${(worstD * 100).toFixed(0)}`);
});

test('izleyen oyuncu dansın anlattığı yeri öğrenir', () => {
  const g = world();
  const a = new Player(g).join({ name: 'Dansçı' });
  const b = new Player(g).join({ name: 'İzleyen' });
  const c = 2 * 4800 + 40 * 60 + 30;
  g.stand(a.ent, g.world.cell(c));
  g.stand(b.ent, g.world.cell(c + 4));
  a.ent.site = { x: 720, z: -160, sp: 2, q: 9 };
  run(g, 0.2, [a, b]);
  a.input.btn = Btn.dance;
  run(g, 0.1, [a, b]);
  a.input.btn = 0;
  run(g, 9, [a, b]);
  const m = b.last('dance');
  assert.ok(m, 'izleyene haber geldi');
  assert.equal(m.x, 720);
  assert.equal(m.by, 'Dansçı');
  assert.ok(a.ent.xp.forager > 3);
});

test('sunucu yeniden başlayınca oyuncu ve koloni kaldığı yerden sürer', () => {
  const file = join(tmpdir(), `colonyte-${process.pid}.db`);
  let s = new Store(file);
  const g = world({ store: s });
  const p = new Player(g).join({ name: 'Kalıcı' });
  const e = p.ent;
  run(g, 1, [p]);
  g.stand(e, g.world.cell(12000));
  Object.assign(e, { age: 17.25, nectar: 0.6, wear: 0.31, trait: 'wise' });
  e.xp.builder = 77;
  g.count(e, 'flowers', 41);
  run(g, 20, [p]);
  g.saveAll();
  const honey = g.colony.honey;
  const pop = g.colony.pop;
  const age = e.age;
  g.stop();
  s.close();
  s = new Store(file);
  const g2 = world({ store: s });
  const q = new Player(g2).join({ token: p.token, name: '' });
  const f = q.ent;
  assert.equal(g2.colony.honey, honey);
  assert.ok(Math.abs(g2.colony.pop - pop) < 1e-6);
  assert.equal(q.token, p.token);
  assert.equal(f.name, 'Kalıcı');
  assert.ok(Math.abs(f.age - age) < 1e-9);
  assert.equal(f.xp.builder, 77);
  assert.equal(f.stat.flowers, 41);
  assert.equal(f.trait, 'wise');
  assert.ok(f.inside > 0.5, 'kovanda uyanır');
  s.close();
  for (const x of ['', '-wal', '-shm']) rmSync(file + x, { force: true });
});

test('sunucu güncellenince uçan oyuncu bulunduğu yerden sürer, geç dönen kovanda uyanır', () => {
  const store = new Store(':memory:');
  const g = world({ store });
  const p = new Player(g).join({ name: 'Göçmen' });
  Object.assign(p.ent.body, { x: 300, y: 80, z: 120, mode: Mode.fly, nx: 0, ny: 1, nz: 0 });
  p.ent.nectar = 0.6;
  p.ent.energy = 70;
  p.ent.heat = 36;
  run(g, 0.2, [p]);
  const b = { ...p.ent.body };
  const token = p.token;
  g.stop();
  g.saveAll(true);
  p.leave();
  const g2 = world({ store });
  const q = new Player(g2).join({ name: 'Göçmen', token });
  assert.ok(Math.hypot(q.ent.body.x - b.x, q.ent.body.y - b.y, q.ent.body.z - b.z) < 0.01, 'yer korunmadı');
  assert.equal(q.ent.body.mode, Mode.fly);
  assert.ok(Math.abs(q.ent.nectar - 0.6) < 0.01);
  g2.stop();
  g2.saveAll(true);
  q.leave();
  const pr = store.get(token)!;
  pr.meta.at!.t -= 1e6;
  store.put(token, pr);
  const g3 = world({ store });
  const r = new Player(g3).join({ name: 'Göçmen', token });
  assert.ok(Math.hypot(r.ent.body.x - b.x, r.ent.body.z - b.z) > 100, 'geç dönen kovanda olmalı');
  assert.equal(r.ent.body.mode, Mode.walk);
  g3.stop();
});
test('dışarıda kopan oyuncu 60 sn içinde eve döner; aynı anahtarla bıraktığı arıya kavuşur', () => {
  const g = world({ bees: 4 });
  const p = new Player(g).join();
  g.emerge(p.ent);
  Object.assign(p.ent.body, { mode: Mode.fly, x: 120, y: 90, z: -420 });
  p.ent.energy = 90;
  p.ent.heat = 37;
  run(g, 1, [p]);
  const id = p.ent.id;
  const e = p.ent;
  p.leave();
  run(g, 3);
  assert.ok(g.byId.has(id), 'hâlâ dünyada');
  const q = new Player(g).join({ token: p.token });
  assert.equal(q.ent.id, id, 'kısa kopmada aynı beden');
  q.leave();
  const t = run(g, 61, [], () => e.gone);
  assert.ok(e.gone && t < 60.5, `${t.toFixed(0)} sn`);
  const age = e.age;
  const r = new Player(g).join({ token: p.token });
  assert.notEqual(r.ent.id, id);
  assert.ok(Math.abs(r.ent.age - age) < 1e-6, 'çevrimdışıyken yaşlanmaz');
  assert.ok(r.ent.inside > 0.5);
});

test('yaralı arı kurtarılabilir; kurtarılmazsa 60 sn sonra ölür, kart ve kalıtımla yeniden doğar', () => {
  const g = world();
  const a = new Player(g).join({ name: 'Yaralı' });
  const b = new Player(g).join({ name: 'Kurtaran' });
  const c = 2 * 4800 + 40 * 60 + 30;
  const W = g.world;
  g.stand(a.ent, W.cell(c));
  g.stand(b.ent, W.cell(c + 2));
  g.combat.hurt(a.ent, 500, null, 'hornet');
  assert.equal(a.ent.body.mode, Mode.down);
  assert.ok(a.last('down') || run(g, 0.2, [a, b]) >= 0);
  b.input.btn = Btn.use;
  run(g, 6, [a, b], () => a.ent.hp > 0);
  assert.ok(a.ent.hp > 0, 'kurtarıldı');
  assert.equal(b.ent.stat.rescue, 1);
  a.ent.xp.forager = 80;
  a.ent.xp.nurse = 40;
  b.input.btn = 0;
  Object.assign(b.ent.body, { mode: Mode.fly, x: 300, z: -300, y: 100 });
  g.combat.hurt(a.ent, 500, null, 'frog');
  const e = a.ent;
  const t = run(g, 62, [a], () => !e.alive);
  assert.ok(!e.alive && Math.abs(t - 60) < 1, `${t.toFixed(1)} sn`);
  run(g, 0.2, [a]);
  const card = a.last('death').card;
  assert.equal(card.cause, 'frog');
  assert.equal(card.rescues, 0);
  g.message(a.c, { t: 'reborn', trait: 'crop' });
  assert.notEqual(a.ent, e);
  assert.equal(a.ent.trait, 'crop');
  assert.equal(a.ent.xp.forager >= 20 && a.ent.xp.forager < 24, true);
  assert.equal(a.ent.body.mode, Mode.cell);
  assert.ok(a.ent.age < 0.01);
});

test('hücreden çıkış, ilk besin ve ilk temizlik üç dakikadan kısa sürer', () => {
  const g = world({ bees: 28, seed: 9 });
  const p = new Player(g).join();
  p.input.btn = Btn.use;
  let t = run(g, 9, [p], () => p.ent.body.mode === Mode.walk);
  assert.ok(t < 8, `çıkış ${t.toFixed(1)} sn`);
  assert.equal(p.ent.duty!.k, 'ask');
  p.input.btn = 0;
  let asked = 0;
  t = run(g, 40, [p], () => {
    const e = p.ent;
    const n = g.ents.find((x) => x.bot?.greet === e);
    if (n && e.duty!.k === 'ask') {
      const b = e.body;
      const y = n.body.y - b.y;
      const z = n.body.z - b.z;
      const d = Math.hypot(y, z) || 1;
      p.input.wy = (y / d) * 0.2;
      p.input.wz = (z / d) * 0.2;
      p.input.btn = e.hint === Hint.ask ? Btn.use : 0;
      if (e.hint === Hint.ask) {
        asked++;
        p.input.wy = p.input.wz = 0;
      }
    }
    return e.duty!.k !== 'ask';
  });
  assert.equal(p.ent.duty!.k, 'clean', `bakıcıdan besin alındı mı (ipucu ${asked} tik)`);
  p.auto('cleaner');
  t += run(g, 60, [p], () => p.ent.duty!.k === 'feed');
  assert.equal(p.ent.duty!.k, 'feed');
  assert.ok(t < 100, `${t.toFixed(0)} sn`);
});

test('örümcek ağına yakalanan arı çırpınarak kurtulur', () => {
  const g = world();
  const p = new Player(g).join();
  const w = g.world.webs[0]!;
  const e = p.ent;
  g.emerge(e);
  e.heat = 38;
  Object.assign(e.body, { mode: Mode.fly, x: w.x + w.nx * 0.4, y: w.y, z: w.z + w.nz * 0.4, air: 1 });
  run(g, 0.2, [p]);
  assert.equal(e.body.mode, Mode.held);
  assert.ok(p.last('web'));
  let k = 0;
  const t = run(g, 14, [p], () => {
    p.input.btn = k++ % 6 < 3 ? Btn.up : 0;
    return e.body.mode === Mode.fly;
  });
  assert.equal(e.body.mode, Mode.fly);
  assert.ok(t > 1.5 && t < 9, `${t.toFixed(1)} sn`);
});

test('kurtarma kodu başka cihazda aynı ömrü açar, eski anahtarı geçersiz kılar', () => {
  const g = world();
  const p = new Player(g).join({ name: 'Gezgin' });
  g.emerge(p.ent);
  p.ent.age = 9;
  run(g, 6, [p]);
  g.message(p.c, { t: 'code' });
  const code = p.last('code').code;
  assert.match(code, /^[0-9A-Z]{5}-[0-9A-Z]{5}$/);
  p.leave();
  run(g, 61);
  const q = new Player(g);
  g.message(q.c, { t: 'recover', code: code.toLowerCase() });
  const tok = q.last('recovered').token;
  assert.ok(tok && tok !== p.token);
  q.join({ token: tok, name: '' });
  assert.equal(q.ent.name, 'Gezgin');
  assert.ok(q.ent.age >= 9);
  assert.equal(g.store.get(p.token), null);
  assert.equal(g.store.recover(code), null, 'kod tek kullanımlık');
});

test('isim süzgeci', () => {
  assert.equal(cleanName('  Ali\u0000  Veli ', 'Arı'), 'Ali Veli');
  assert.equal(cleanName('<b>x</b>', 'Arı'), 'bx/b');
  assert.equal(cleanName('S1kT1r', 'Arı'), 'Arı');
  assert.equal(cleanName('', 'Arı'), 'Arı');
  assert.equal(cleanName('Klasik', 'Arı'), 'Klasik');
  assert.ok([...cleanName('🐝'.repeat(30), 'Arı')].length <= 16);
});
