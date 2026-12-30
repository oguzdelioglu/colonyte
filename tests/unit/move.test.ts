import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mode } from '../../shared/actions.ts';
import { Btn, DT, MOVE } from '../../shared/constants.ts';
import { type MoveInput, newBody, stepMove, takeoff, wishFrom } from '../../shared/move.ts';
import { Rng } from '../../shared/rng.ts';
import { F, HIVE, Hit, Surf, World } from '../../shared/world.ts';

const world = new World();
const env = { world, speed: 1, windX: 0, windZ: 0, canFly: true, dash: 0 };
const idle = (): MoveInput => ({ wx: 0, wy: 0, wz: 0, yaw: 0, pitch: 0, btn: 0 });

test('dünya her kuruluşta aynıdır', () => {
  const b = new World();
  assert.equal(b.digest, world.digest);
  assert.equal(b.flowers.length, world.flowers.length);
});

test('aynı girdiyle iki simülasyon birebir aynı sonucu verir', () => {
  const run = () => {
    const b = newBody(0);
    const r = new Rng(5);
    b.x = 10;
    b.z = -300;
    b.y = world.height(10, -300) + 30;
    let i = idle();
    for (let t = 0; t < 1800; t++) {
      if (t % 23 === 0)
        i = {
          wx: r.range(-1, 1),
          wy: r.range(-0.7, 0.4),
          wz: r.range(-1, 1),
          yaw: r.range(-3, 3),
          pitch: 0,
          btn: r.int(16),
        };
      stepMove(b, i, env, DT);
    }
    return b;
  };
  assert.deepEqual(run(), run());
});

test('seyir ve depar hızı tasarım değerine ulaşır', () => {
  for (const k of [0, 1]) {
    const b = newBody(k);
    const s = MOVE[k]!;
    b.y = 200;
    const i = { ...idle(), wx: 1 };
    for (let t = 0; t < 90; t++) stepMove(b, i, env, DT);
    assert.ok(Math.abs(b.vx - s.cruise) < 1, `seyir ${b.vx}`);
    i.btn = Btn.sprint;
    for (let t = 0; t < 90; t++) stepMove(b, i, env, DT);
    assert.ok(Math.abs(b.vx - s.sprint) < 1.5, `depar ${b.vx}`);
  }
});

test('"kon" düğmesi her tür çiçeğin üstüne indirir', () => {
  for (const sp of Object.values(F)) {
    const f = world.flowers.find((q) => q.sp === sp)!;
    const b = newBody(0);
    b.x = f.x + f.nx * 6 + 1.5;
    b.y = f.y + f.ny * 6 + 1;
    b.z = f.z + f.nz * 6;
    const i = { ...idle(), btn: Btn.use };
    let t = 0;
    for (; t < 150 && b.mode === Mode.fly; t++) stepMove(b, i, env, DT);
    assert.equal(b.mode, Mode.walk, `tür ${sp} konamadı`);
    assert.equal(b.tag, Surf.flower);
    assert.equal(b.ref, f.id);
    assert.ok(t * DT < 2.2, `tür ${sp} ${(t * DT).toFixed(1)} sn sürdü`);
  }
});

test('yürüyen arı yüzeyden kopmaz: ağaç gövdesi, petek, taş, çiçek', () => {
  const h = new Hit();
  const start: [string, number, number, number, number][] = [
    ['gövde', HIVE.x + 58, world.hiveY - 40, HIVE.z + 30, 0],
    ['petek', HIVE.x + 2, world.hiveY + 10, HIVE.z, 0],
    ['kovan duvarı', HIVE.x + 30, world.hiveY - 20, HIVE.z + 20, 0],
  ];
  for (const [name, x, y, z] of start) {
    const b = newBody(0);
    b.x = x;
    b.y = y;
    b.z = z;
    const i = { ...idle(), btn: Btn.use };
    for (let t = 0; t < 120 && b.mode === Mode.fly; t++) stepMove(b, i, env, DT);
    assert.equal(b.mode, Mode.walk, `${name}: konamadı`);
    const r = new Rng(9);
    let yaw = 0;
    let pitch = 0;
    for (let t = 0; t < 1500; t++) {
      if (t % 40 === 0) {
        yaw = r.range(-3, 3);
        pitch = r.range(-0.8, 0.8);
      }
      const w = wishFrom(b, 1, r.range(-0.3, 0.3), 0, yaw, pitch);
      stepMove(b, { wx: w[0]!, wy: w[1]!, wz: w[2]!, yaw, pitch, btn: 0 }, env, DT);
      assert.equal(b.mode, Mode.walk, `${name}: ${t}. adımda koptu`);
      world.nearest(b.x, b.y, b.z, h);
      assert.ok(Math.abs(h.d - MOVE[0]!.stand) < 0.3, `${name}: yüzey uzaklığı ${h.d.toFixed(2)} (adım ${t})`);
    }
  }
});

test('kovan girişinden içeri uçulup peteğe konulur', () => {
  const b = newBody(0);
  const g = world.gate(20);
  b.x = g[0];
  b.y = g[1];
  b.z = g[2];
  const i = { ...idle(), wz: -1 };
  for (let t = 0; t < 60; t++) stepMove(b, i, env, DT);
  assert.ok(world.inHive(b.x, b.y, b.z) > 0.9, `içeri giremedi z=${b.z - HIVE.z}`);
});

test('hiçbir uçuş gövdeyi cismin içine sokmaz', () => {
  const r = new Rng(3);
  const h = new Hit();
  const b = newBody(1);
  b.x = 0;
  b.y = 100;
  b.z = -560;
  let i = idle();
  for (let t = 0; t < 12000; t++) {
    if (t % 30 === 0) {
      const a = r.range(0, 6.28);
      i = {
        wx: Math.cos(a) * 0.9 - b.x / 900,
        wy: r.range(-0.6, 0.5),
        wz: Math.sin(a) * 0.9 - (b.z + 560) / 900,
        yaw: a,
        pitch: 0,
        btn: r.int(8),
      };
    }
    stepMove(b, i, env, DT);
    world.nearest(b.x, b.y, b.z, h);
    assert.ok(h.d > -0.25, `adım ${t}: ${h.d.toFixed(2)} tag ${h.tag}`);
  }
});

test('suya düşen arı çırpınarak kurtulur', () => {
  const b = newBody(0);
  b.x = 950;
  b.z = 800;
  b.y = 30;
  const i = { ...idle(), wy: -1 };
  for (let t = 0; t < 40; t++) stepMove(b, i, env, DT);
  assert.ok(b.swim > 0);
  for (let t = 0; t < 60; t++) stepMove(b, { ...idle(), btn: Btn.up, wy: 1 }, env, DT);
  assert.ok(b.swim === 0 && b.y > 30);
  takeoff(b);
});
