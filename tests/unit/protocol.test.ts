import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Reader,
  Writer,
  octDec,
  octEnc,
  packLook,
  posD,
  posQ,
  quantInput,
  readEnt,
  readInput,
  readSelf,
  rle,
  unpackLook,
  unrle,
  writeEnt,
  writeInput,
  writeSelf,
  type NetEnt,
  type SelfState,
} from '../../shared/protocol.ts';
import { Rng } from '../../shared/rng.ts';

test('girdi gidiş-dönüşte birebir korunur (öngörü ile sunucu aynı değeri görür)', () => {
  const r = new Rng(1);
  for (let k = 0; k < 500; k++) {
    const i = quantInput({
        seq: r.int(65536),
        wx: r.range(-1, 1),
        wy: r.range(-1, 1),
        wz: r.range(-1, 1),
        yaw: r.range(-3.14, 3.14),
        pitch: r.range(-1.5, 1.5),
        btn: r.int(512),
      }),
      w = new Writer();
    writeInput(w, i);
    assert.equal(w.n, 12);
    const q = new Reader(w.done());
    q.u8();
    assert.deepEqual(readInput(q), i);
  }
});

test('varlık fark kodlaması hatayı biriktirmez', () => {
  const r = new Rng(4),
    known = new Map<number, NetEnt>();
  let base: NetEnt | undefined;
  const e: NetEnt = {
    id: 7,
    kind: 0,
    name: 'Bal Köpüğü',
    look2: 3,
    px: posQ(10),
    py: posQ(50),
    pz: posQ(-300),
    mode: 0,
    act: 0,
    actAge: 0,
    o0: 3,
    o1: 0,
    o2: 0,
    look: 0,
    hp: 250,
    flags: 0,
  };
  let bytes = 0;
  for (let k = 0; k < 3000; k++) {
    const s = k % 50 === 0 ? 4000 : k % 3 ? 90 : 700;
    e.px = posQ(posD(e.px) + r.range(-s, s) / 256);
    e.py = posQ(posD(e.py) + r.range(-s, s) / 256);
    e.pz = posQ(posD(e.pz) + r.range(-s, s) / 256);
    if (k % 9 === 0) {
      e.mode = r.int(3);
      e.act = r.int(5);
      e.o1 = r.int(256);
    }
    e.o0 = r.int(256);
    if (e.mode === 0) e.o1 = e.o2 = 0;
    e.look = packLook(r.next(), r.int(9), r.next(), 0.5, 0, 0, 0, 0);
    const w = new Writer(),
      wrote = writeEnt(w, e, base);
    bytes += w.n;
    if (!base) base = { ...e };
    if (!wrote) continue;
    const g = readEnt(new Reader(w.done()), known)!;
    assert.equal(g.name, 'Bal Köpüğü');
    assert.ok(Math.abs(g.px - e.px) <= 4 && Math.abs(g.py - e.py) <= 4 && Math.abs(g.pz - e.pz) <= 4, `adım ${k}`);
    assert.equal(g.mode, e.mode);
    assert.equal(g.o0, e.o0);
    assert.equal(g.look, e.look);
  }
  assert.ok(bytes / 3000 < 20);
});
test('bilinmeyen varlık paketi akışı bozmaz', () => {
  const e: NetEnt = {
      id: 9,
      kind: 0,
      name: 'x',
      look2: 0,
      px: 5,
      py: 5,
      pz: 5,
      mode: 1,
      act: 0,
      actAge: 0,
      o0: 1,
      o1: 2,
      o2: 3,
      look: 9,
      hp: 1,
      flags: 0,
    },
    b = { ...e, px: 1, look: 0 },
    w = new Writer();
  writeEnt(w, e, b);
  w.u8(42);
  const r = new Reader(w.done());
  assert.equal(readEnt(r, new Map()), null);
  assert.equal(r.u8(), 42);
});
test('kendi durumun gidiş-dönüşü', () => {
  const s = {
      ack: 9,
      id: 3,
      kind: 1,
      mode: 1,
      act: 2,
      actAge: 1,
      x: 1.5,
      y: -2.25,
      z: 900.125,
      vx: 1,
      vy: 2,
      vz: 3,
      nx: 0,
      ny: 1,
      nz: 0,
      hx: 1,
      hy: 0,
      hz: 0,
      air: 0.5,
      swim: 0,
      speed: 1,
      windX: -3.25,
      windZ: 2,
      flags: 5,
      energy: 80,
      heat: 35.25,
      hp: 100,
      wear: 0.5,
      nectar: 1,
      pollen: 0,
      pollenSp: 4,
      water: 0,
      resin: 0,
      wax: 0,
      jelly: 0,
      wet: 0,
      age: 12.345,
      hint: 3,
      hintRef: 700,
      prog: 0.5,
      meter: 0,
    } as SelfState,
    w = new Writer();
  writeSelf(w, s);
  const o = readSelf(new Reader(w.done()));
  for (const k in s) assert.ok(Math.abs((o as any)[k] - (s as any)[k]) < 0.01, k);
});
test('görünüm, normal ve RLE', () => {
  const l = unpackLook(packLook(1, 6, 0.2, 0, 1, 0, 0.4, 1));
  assert.equal(l.pollen, 1);
  assert.equal(l.pollenSp, 6);
  assert.ok(Math.abs(l.dust - 0.4) < 0.04);
  for (const v of [
    [0, 1, 0],
    [0, -1, 0],
    [1, 0, 0],
    [0.6, -0.8, 0],
    [-0.3, 0.2, 0.93],
  ] as const) {
    const d = octDec(...octEnc(v[0], v[1], v[2])),
      n = Math.hypot(v[0], v[1], v[2]);
    assert.ok(d[0] * v[0] + d[1] * v[1] + d[2] * v[2] > n * 0.999);
  }
  const a = new Uint8Array(28800);
  a.fill(3, 100, 9000);
  a[20000] = 7;
  assert.deepEqual(unrle(rle(a), a.length), a);
  assert.ok(rle(a).length < 300);
});
