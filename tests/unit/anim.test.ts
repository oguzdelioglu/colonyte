import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBee } from '../../client/src/bee/anatomy.ts';
import { Animator, AnimInput, BEE_PLAN, HORNET_PLAN } from '../../client/src/bee/animator.ts';
import { buildHornet } from '../../client/src/bee/hornet.ts';
import { legRest, solveLeg } from '../../client/src/bee/ik.ts';
import { ROW } from '../../client/src/bee/rig.ts';
import { Act, Mode } from '../../shared/actions.ts';

const hill = (x: number, z: number) =>
  0.3 * Math.sin(x * 0.55) * Math.cos(z * 0.47) + 0.11 * Math.sin(x * 1.7 + z * 1.3);
const ground = (x: number, _y: number, z: number, o: number[]) => {
  const e = 0.02;
  o[0] = x;
  o[1] = hill(x, z);
  o[2] = z;
  const nx = hill(x - e, z) - hill(x + e, z);
  const nz = hill(x, z - e) - hill(x, z + e);
  const l = 1 / Math.hypot(nx, 2 * e, nz);
  o[3] = nx * l;
  o[4] = 2 * e * l;
  o[5] = nz * l;
};
const bee = buildBee({ q: 0.08, hair: 0 });
const hornet = buildHornet({ q: 0.08, hair: 0 });

for (const [name, m, plan] of [
  ['bal arısı', bee, BEE_PLAN],
  ['eşek arısı', hornet, HORNET_PLAN],
] as const) {
  test(`${name}: engebeli yüzeyde yürürken basan ayak kaymaz (< 0,02 birim)`, () => {
    for (const v of [1, 2.5, 4]) {
      const a = new Animator(m.sk, plan, 1);
      const i = new AnimInput();
      const d = new Float32Array(ROW.width * 4);
      const g = [0, 0, 0, 0, 1, 0];
      i.mode = Mode.walk;
      for (let f = 0; f < 600; f++) {
        const t = f / 60;
        const R = 2.6;
        const an = (t * v) / R;
        const x = Math.cos(an) * R;
        const z = Math.sin(an) * R;
        let fx = -Math.sin(an);
        let fz = Math.cos(an);
        ground(x, 0, z, g);
        const dd = fx * g[3]! + fz * g[5]!;
        fx -= g[3]! * dd;
        const fy = -g[4]! * dd;
        fz -= g[5]! * dd;
        const l = Math.hypot(fx, fy, fz);
        const st = plan.stand * plan.scale;
        const nx = x + g[3]! * st;
        const ny = g[1]! + g[4]! * st;
        const nz = z + g[5]! * st;
        if (f) {
          i.vx = (nx - i.x) * 60;
          i.vy = (ny - i.y) * 60;
          i.vz = (nz - i.z) * 60;
        }
        i.x = nx;
        i.y = ny;
        i.z = nz;
        i.fx = fx / l;
        i.fy = fy / l;
        i.fz = fz / l;
        i.ux = g[3]!;
        i.uy = g[4]!;
        i.uz = g[5]!;
        a.update(i, 1 / 60, t, 0, 0, 0, d, 0, ground);
      }
      assert.ok(a.slip < 0.02, `v=${v} kayma ${a.slip.toFixed(4)}`);
    }
  });
}

test('bacak IK: erişilebilir hedefte ayak ucu hedefe oturur', () => {
  const rot = (q: Float32Array, o: number, v: ArrayLike<number>) => {
    const x = q[o]!;
    const y = q[o + 1]!;
    const z = q[o + 2]!;
    const w = q[o + 3]!;
    const a = v[0]!;
    const b = v[1]!;
    const c = v[2]!;
    const tx = 2 * (y * c - z * b);
    const ty = 2 * (z * a - x * c);
    const tz = 2 * (x * b - y * a);
    return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
  };
  const out = new Float32Array(20);
  let s = 1;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const m of [bee, hornet])
    legRest(m.sk).forEach((r, l) => {
      for (let k = 0; k < 400; k++) {
        const side = l < 3 ? 1 : -1;
        const f = [r.hip[0] + (rnd() * 1.2 - 0.6), -0.95 + rnd() * 0.2 - 0.1, side * (0.55 + rnd() * 0.6)];
        const q = Math.hypot(f[0]! - r.hip[0], f[1]! - r.hip[1], f[2]! - r.hip[2]) / r.reach;
        if (q > 0.93 || q < 0.55) continue;
        solveLeg(r, f, [0, 1, 0], 1, out, 0);
        let p = [...r.hip];
        for (let j = 0; j < 5; j++) {
          const d = rot(out, j * 4, r.dir[j]!);
          p = p.map((v, n) => v + d[n]! * r.len[j]!);
        }
        const e = Math.hypot(p[0]! - f[0]!, p[1]! - f[1]!, p[2]! - f[2]!);
        assert.ok(e < 0.02, `bacak ${l} hata ${e.toFixed(3)} oran ${q.toFixed(2)}`);
      }
    });
});

test('hiçbir hareket ve eylemde NaN üretilmez', () => {
  for (const mode of Object.values(Mode))
    for (const act of Object.values(Act)) {
      const a = new Animator(bee.sk, BEE_PLAN, 3);
      const i = new AnimInput();
      const d = new Float32Array(ROW.width * 4);
      i.mode = mode;
      i.act = act;
      i.pollen = 0.5;
      for (let f = 0; f < 40; f++) {
        i.actT = f / 60;
        i.x += 0.02;
        i.vx = 1.2;
        a.update(i, 1 / 60, f / 60, 0, 0, 0, d, 0, ground);
      }
      assert.ok(d.every(Number.isFinite), `mode ${mode} act ${act}`);
    }
});
