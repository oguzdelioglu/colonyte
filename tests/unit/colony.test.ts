// Koloni ekonomisi: yalnız sanal işçilerle 10 yıl (oyun yılı) ne çökmeli ne sınırsız büyümeli.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Colony } from '../../server/colony.ts';
import { Sky } from '../../server/weather.ts';
import { Cell } from '../../shared/comb.ts';
import { YEAR_S } from '../../shared/constants.ts';
import { Rng } from '../../shared/rng.ts';

function run(seed: number, years: number, log = false, start = 7200 + 1200 + 600) {
  const rng = new Rng(seed);
  const c = new Colony(rng);
  const t0 = start;
  const sky = new Sky(rng, t0);
  const ev: string[] = [];
  c.onEvent = (e) => ev.push(e);
  const pops: number[] = [];
  const honeys: number[] = [];
  const dt = 2;
  for (let t = 0; t < years * YEAR_S; t += dt) {
    sky.step(dt, t0 + t);
    c.step(dt, { season: sky.cal.season, night: sky.night, rain: sky.rain, air: sky.temp });
    c.dirtySet.clear();
    if (t % 600 === 0) {
      pops.push(c.pop);
      honeys.push(c.honey + c.nectar);
      if (log && t % 1200 === 0)
        console.log(
          sky.cal.season.toFixed(2),
          'nüfus',
          Math.round(c.pop),
          'bal',
          Math.round(c.honey / 15),
          'nektar',
          Math.round(c.nectar / 15),
          'polen',
          Math.round(c.pollen / 15),
          'kuluçka',
          c.brood,
          'boş',
          c.count[Cell.clean],
          'kirli',
          c.count[Cell.dirty],
          'örülü',
          c.built,
          'ısı',
          c.temp.toFixed(1),
          'hava',
          sky.temp.toFixed(0),
        );
    }
  }
  return {
    c,
    ev,
    minPop: Math.min(...pops),
    maxPop: Math.max(...pops),
    minHoney: Math.min(...honeys),
    maxHoney: Math.max(...honeys),
  };
}
if (process.env.LOG) {
  const r = run(Number(process.env.SEED ?? 1), Number(process.env.YEARS ?? 2), true);
  console.log(
    r.ev,
    Math.round(r.minPop),
    Math.round(r.maxPop),
    Math.round(r.minHoney / 15),
    Math.round(r.maxHoney / 15),
  );
} else {
  test('sayaçlar hücrelerle tutarlı kalır', () => {
    const { c } = run(5, 0.3);
    const n = new Array(16).fill(0);
    const s = new Array(16).fill(0);
    for (const b of c.cells) {
      n[b & 15]++;
      s[b & 15] += b >> 4;
    }
    for (let t = 0; t < 16; t++) {
      assert.equal(c.count[t], n[t]);
      assert.equal(Math.round(c.sum[t]!), s[t]);
    }
  });
  for (const seed of [1, 2, 3])
    test(`10 yıl dengede kalır (tohum ${seed})`, () => {
      const r = run(seed, 10);
      assert.ok(!r.ev.includes('collapse'), 'koloni çöktü');
      assert.ok(r.minPop > 500, `en düşük nüfus ${r.minPop}`);
      assert.ok(r.maxPop < 9000, `en yüksek nüfus ${r.maxPop}`);
      assert.ok(r.minHoney > 1500, `en düşük bal ${r.minHoney}`);
    });
  test('kayıt ve geri yükleme aynı durumu verir', () => {
    const { c } = run(9, 0.2);
    const o = JSON.parse(JSON.stringify(c.save()));
    const d = new Colony(new Rng(1));
    d.load(o);
    assert.deepEqual([...d.cells], [...c.cells]);
    assert.equal(d.honey, c.honey);
    assert.ok(Math.abs(d.pop - c.pop) < 1e-9);
  });
}
