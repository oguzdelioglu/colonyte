// Çiçek ağları. Baş kısmı yarıçapı 1 olan yerel uzaydadır (y = çiçeğin baktığı yön); lavanta mutlak ölçülüdür.

import { clamp, lerp, Rng, smooth, TAU } from '../../../shared/rng.ts';
import { FLOWERS } from '../../../shared/world.ts';

type RGB = readonly [number, number, number];
type P3 = [number, number, number];
/** Parça türleri: petal taç yaprak, core orta/polen, green yeşil kısım, leaf sapa bağlı yaprak, stem sap. */
export const Part = { petal: 0, core: 1, green: 2, leaf: 3, stem: 4 } as const;
export interface FlowerMesh {
  pos: Float32Array;
  nrm: Int8Array;
  col: Uint8Array;
  par: Float32Array;
  ix: number[];
}
const mix = (a: RGB, b: RGB, t: number): P3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const sc = (a: RGB, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];

class B {
  p: number[] = [];
  c: number[] = [];
  q: number[] = [];
  ix: number[] = [];
  tr: number[] = [];
  private smoothN: (P3 | null)[] = [];
  get n() {
    return this.p.length / 3;
  }
  /** par: açılma (0 merkez, 1 uç), morötesi yansıtma, sap konumu, parça türü */
  v(
    x: number,
    y: number,
    z: number,
    c: RGB,
    part: number,
    fold: number,
    uv: number,
    t: number,
    tr: number,
    n: P3 | null = null,
  ) {
    this.p.push(x, y, z);
    this.c.push(c[0], c[1], c[2]);
    this.q.push(fold, uv, t, part);
    this.tr.push(tr);
    this.smoothN.push(n);
    return this.n - 1;
  }
  grid(
    nu: number,
    nv: number,
    f: (u: number, v: number) => P3,
    col: (u: number, v: number) => RGB,
    part: number,
    tr: number,
    uv: (u: number, v: number) => number = () => 0,
    fold: (u: number, v: number) => number = (_u, v) => v,
    t = 0,
  ) {
    const o = this.n;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const v = j / nv;
        const p = f(u, v);
        this.v(p[0], p[1], p[2], col(u, v), part, fold(u, v), uv(u, v), t, tr);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = o + j * (nu + 1) + i;
        const b = a + 1;
        const c = a + nu + 1;
        const d = c + 1;
        this.ix.push(a, c, b, b, c, d);
      }
  }
  /** Küçük kapalı biçim: tabandan tepeye k kenarlı kozalak. */
  spike(base: P3, tip: P3, r0: number, r1: number, k: number, c0: RGB, c1: RGB, part: number, uv = 0, t = 0, tr = 0) {
    const d: P3 = [tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]];
    const l = Math.hypot(...d) || 1;
    const a: P3 = [d[0] / l, d[1] / l, d[2] / l];
    const h: P3 = Math.abs(a[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const s: P3 = [a[1] * h[2] - a[2] * h[1], a[2] * h[0] - a[0] * h[2], a[0] * h[1] - a[1] * h[0]];
    const sl = Math.hypot(...s) || 1;
    s[0] /= sl;
    s[1] /= sl;
    s[2] /= sl;
    const w: P3 = [s[1] * a[2] - s[2] * a[1], s[2] * a[0] - s[0] * a[2], s[0] * a[1] - s[1] * a[0]];
    const o = this.n;
    for (let i = 0; i < k; i++) {
      const q = (i / k) * TAU;
      const x = Math.cos(q);
      const y = Math.sin(q);
      const n: P3 = [s[0] * x + w[0] * y, s[1] * x + w[1] * y, s[2] * x + w[2] * y];
      this.v(base[0] + n[0] * r0, base[1] + n[1] * r0, base[2] + n[2] * r0, c0, part, 0, uv, t, tr, n);
      this.v(tip[0] + n[0] * r1, tip[1] + n[1] * r1, tip[2] + n[2] * r1, c1, part, 0, uv, t, tr, [
        n[0] + a[0] * 0.5,
        n[1] + a[1] * 0.5,
        n[2] + a[2] * 0.5,
      ]);
    }
    const top = this.v(
      tip[0] + a[0] * r1 * 0.4,
      tip[1] + a[1] * r1 * 0.4,
      tip[2] + a[2] * r1 * 0.4,
      c1,
      part,
      0,
      uv,
      t,
      tr,
      a,
    );
    for (let i = 0; i < k; i++) {
      const a0 = o + i * 2;
      const b0 = o + ((i + 1) % k) * 2;
      this.ix.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1, a0 + 1, b0 + 1, top);
    }
  }
  ball(c: P3, r: P3, nu: number, nv: number, col: (u: number, v: number) => RGB, part: number, uv = 0, v0 = 0, v1 = 1) {
    const o = this.n;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = (i / nu) * TAU;
        const v = lerp(v0, v1, j / nv) * Math.PI;
        const s = Math.sin(v);
        const x = Math.cos(u) * s;
        const y = Math.cos(v);
        const z = Math.sin(u) * s;
        const l = Math.hypot(x / r[0], y / r[1], z / r[2]);
        this.v(c[0] + x * r[0], c[1] + y * r[1], c[2] + z * r[2], col(i / nu, j / nv), part, 0, uv, 0, 0, [
          x / r[0] / l,
          y / r[1] / l,
          z / r[2] / l,
        ]);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = o + j * (nu + 1) + i;
        const b = a + 1;
        const d = a + nu + 1;
        const e = d + 1;
        this.ix.push(a, b, d, b, e, d);
      }
  }
  done(): FlowerMesh {
    const n = new Float32Array(this.p.length);
    const p = this.p;
    for (let i = 0; i < this.ix.length; i += 3) {
      const a = this.ix[i]! * 3;
      const b = this.ix[i + 1]! * 3;
      const c = this.ix[i + 2]! * 3;
      const ux = p[b]! - p[a]!;
      const uy = p[b + 1]! - p[a + 1]!;
      const uz = p[b + 2]! - p[a + 2]!;
      const vx = p[c]! - p[a]!;
      const vy = p[c + 1]! - p[a + 1]!;
      const vz = p[c + 2]! - p[a + 2]!;
      const x = uy * vz - uz * vy;
      const y = uz * vx - ux * vz;
      const z = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        n[k] = n[k]! + x;
        n[k + 1] = n[k + 1]! + y;
        n[k + 2] = n[k + 2]! + z;
      }
    }
    const nrm = new Int8Array(this.n * 4);
    const col = new Uint8Array(this.n * 4);
    for (let i = 0; i < this.n; i++) {
      const s = this.smoothN[i] ?? [n[i * 3]!, n[i * 3 + 1]!, n[i * 3 + 2]!];
      const l = Math.hypot(s[0], s[1], s[2]) || 1;
      for (let k = 0; k < 3; k++) {
        nrm[i * 4 + k] = Math.round((s[k]! / l) * 127);
        col[i * 4 + k] = Math.round(Math.sqrt(clamp(this.c[i * 3 + k]!)) * 255);
      }
      nrm[i * 4 + 3] = Math.round(this.tr[i]! * 127);
      col[i * 4 + 3] = 255;
    }
    return { pos: new Float32Array(p), nrm, col, par: new Float32Array(this.q), ix: this.ix };
  }
}
const GREEN: RGB = [0.075, 0.125, 0.026];
const DARK: RGB = [0.04, 0.075, 0.018];
/** Işınsal taç yaprak: ρ0→ρ1, yarı genişlik profili, yükseklik işlevi. */
function ray(
  b: B,
  a: number,
  r0: number,
  r1: number,
  w: (v: number) => number,
  y: (r: number, u: number, v: number) => number,
  col: (u: number, v: number) => RGB,
  nu: number,
  nv: number,
  tr: number,
  uv: (v: number) => number,
  twist = 0,
) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  b.grid(
    nu,
    nv,
    (u, v) => {
      const r = lerp(r0, r1, v);
      const k = (u * 2 - 1) * w(v);
      const h = y(r, u, v) + (u * 2 - 1) * twist * v;
      return [c * r - s * k, h, s * r + c * k];
    },
    col,
    Part.petal,
    tr,
    (_u, v) => uv(v),
    (_u, v) => lerp(r0, r1, v),
  );
}
const phi = (i: number) => i * 2.399963;

export function flowerMesh(sp: number, lod: number): FlowerMesh {
  const b = new B();
  const s = FLOWERS[sp]!;
  const R = new Rng(91 + sp * 17);
  const C = s.color;
  const hi = lod === 0;
  const mid = lod === 1;
  const k = s.k;
  const stem = (r0: number, r1: number, c0: RGB, c1: RGB) => {
    const nv = hi ? 9 : mid ? 5 : 2;
    const nu = hi ? 6 : mid ? 4 : 3;
    const o = b.n;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const a = (i / nu) * TAU;
        const t = j / nv;
        const r = lerp(r0, r1, t);
        b.v(Math.cos(a) * r, 0, Math.sin(a) * r, mix(c0, c1, t), Part.stem, 0, 0, t, 0.2, [
          Math.cos(a),
          0,
          Math.sin(a),
        ]);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = o + j * (nu + 1) + i;
        const c = a + nu + 1;
        b.ix.push(a, a + 1, c, a + 1, c + 1, c);
      }
  };
  /** Sapa bağlı yaprak; ölçüler boya oranlıdır. */
  const leaf = (
    t: number,
    a: number,
    len: number,
    wid: number,
    rise: number,
    droop: number,
    c: RGB,
    shape = 1,
    stalk = 0,
  ) => {
    if (lod === 2 && sp !== 4) return;
    const co = Math.cos(a);
    const si = Math.sin(a);
    const nv = stalk ? (hi ? 13 : mid ? 7 : 4) : hi ? 6 : 3;
    const at = (v: number) => {
      if (!stalk) return v;
      const n = hi ? 2 : 1;
      const j = Math.round(v * nv);
      return j <= n ? (stalk * j) / n : stalk + ((1 - stalk) * (j - n)) / (nv - n);
    };
    b.grid(
      hi ? (stalk ? 6 : 4) : 2,
      nv,
      (u, v0) => {
        const v = at(v0);
        const q = u * 2 - 1;
        const e = stalk ? clamp((v - stalk) / (1 - stalk)) : v;
        const blade = Math.sin(Math.PI * clamp(e ** shape * 0.97 + 0.02)) ** 0.8;
        const jag = stalk && hi ? 1 + 0.07 * Math.sin(v0 * nv * Math.PI) : 1;
        const w = (stalk && e <= 0 ? len * 0.018 : wid * blade * jag) * q;
        const l = len * v;
        const y =
          rise * v -
          droop * v * v +
          Math.abs(q) * wid * 0.22 * (stalk ? blade : 1 - v) +
          (stalk && hi ? 0.006 * Math.sin(v0 * 9 + q * 4) * blade : 0);
        return [
          co * l - si * w - (stalk && e > 0 && e < 0.25 ? co * Math.abs(q) * wid * 0.35 * (1 - e * 4) : 0),
          y,
          si * l + co * w - (stalk && e > 0 && e < 0.25 ? si * Math.abs(q) * wid * 0.35 * (1 - e * 4) : 0),
        ];
      },
      (u, v) => sc(c, 0.8 + 0.3 * v + (Math.abs(u - 0.5) < 0.1 ? 0.25 : 0)),
      Part.leaf,
      0.7,
      () => 0,
      () => 0,
      t,
    );
  };
  switch (s.key) {
    case 'clover': {
      stem(0.1, 0.085, GREEN, [0.1, 0.15, 0.04]);
      if (lod === 2) {
        b.ball(
          [0, 0, 0],
          [0.95, 0.88, 0.95],
          7,
          5,
          (u, v) =>
            sc(mix([0.8, 0.74, 0.74], [0.5, 0.36, 0.3], smooth(0.45, 1, v)), 0.75 + 0.35 * ((u * 7 + v * 5) % 1)),
          Part.petal,
          0.8,
        );
        break;
      }
      const n = hi ? 74 : 34;
      b.ball([0, 0, 0], [0.56, 0.5, 0.56], 8, 5, () => [0.22, 0.2, 0.09], Part.green);
      for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n;
        const q = Math.sqrt(1 - y * y);
        const a = phi(i) + R.range(-0.1, 0.1);
        const low = smooth(-0.1, -0.8, y);
        const d: P3 = [Math.cos(a) * q, y * 0.9 - low * 0.12, Math.sin(a) * q];
        const l = Math.hypot(...d);
        d[0] /= l;
        d[1] /= l;
        d[2] /= l;
        const up: P3 = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
        const sx = up[1] * d[2] - up[2] * d[1];
        const sy = up[2] * d[0] - up[0] * d[2];
        const sz = up[0] * d[1] - up[1] * d[0];
        const sl = Math.hypot(sx, sy, sz);
        const S: P3 = [sx / sl, sy / sl, sz / sl];
        const U: P3 = [d[1] * S[2] - d[2] * S[1], d[2] * S[0] - d[0] * S[2], d[0] * S[1] - d[1] * S[0]];
        const L = R.range(0.92, 1.03);
        const w0 = hi ? 0.115 : 0.17;
        const tipC = mix([0.86, 0.81, 0.8], [0.52, 0.34, 0.24], low * R.range(0.5, 1));
        const baseC = mix([0.5, 0.46, 0.24], [0.62, 0.3, 0.33], R.range(0.2, 0.9));
        b.grid(
          2,
          hi ? 3 : 1,
          (u, v) => {
            const r = lerp(0.42, L, v);
            const x = (u * 2 - 1) * w0 * (0.55 + 0.75 * Math.sin(Math.PI * clamp(v * 0.8 + 0.12)));
            const f = -Math.abs(u * 2 - 1) * 0.075 + 0.1 * v * v;
            const lift = f - low * 0.16 * v * v;
            return [
              d[0] * r + S[0] * x + U[0] * lift,
              d[1] * r + S[1] * x + U[1] * lift,
              d[2] * r + S[2] * x + U[2] * lift,
            ];
          },
          (_u, v) => mix(baseC, tipC, smooth(0.05, 0.7, v)),
          Part.petal,
          0.6,
          (_u, v) => v,
          () => 0,
        );
      }
      break;
    }
    case 'daisy': {
      stem(0.15, 0.12, GREEN, [0.1, 0.16, 0.035]);
      const D = s.dome;
      const n = hi ? 30 : mid ? 22 : 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + R.range(-0.05, 0.05);
        const L = R.range(0.9, 1);
        const lay = (i % 2) * 0.03;
        const dr = R.range(-0.05, 0.04);
        const w0 = lod === 2 ? 0.3 : hi ? 0.098 : 0.13;
        ray(
          b,
          a,
          D * 0.7,
          L,
          (v) => w0 * Math.sin(Math.PI * clamp(v * 0.86 + 0.1)) ** 0.45,
          (r, u, v) =>
            k * r * r + 0.02 + lay + dr * v * v - 0.02 * Math.cos((u - 0.5) * TAU * 2) * (hi ? smooth(0, 0.25, v) : 0),
          (u, v) =>
            sc(
              mix([0.6, 0.62, 0.36], C, smooth(0, 0.28, v)),
              (hi ? 0.84 + 0.16 * Math.cos((u - 0.5) * TAU * 2) : 0.9) * (0.9 + 0.1 * v),
            ),
          hi ? 6 : lod === 2 ? 1 : 2,
          hi ? 9 : lod === 2 ? 1 : 2,
          0.62,
          (v) => smooth(0.05, 0.3, v),
          R.range(-0.02, 0.02),
        );
      }
      b.ball(
        [0, 0.02, 0],
        [D, D * 0.62, D],
        hi ? 14 : 7,
        hi ? 5 : 3,
        (_u, v) => mix([0.8, 0.62, 0.04], [0.78, 0.42, 0.015], v),
        Part.core,
        0.05,
        0,
        0.52,
      );
      if (hi)
        for (let i = 0; i < 150; i++) {
          const q = Math.sqrt((i + 0.5) / 150);
          const a = phi(i);
          const r = q * D * 0.97;
          const y = 0.02 + D * 0.62 * Math.sqrt(1 - q * q * 0.94);
          const o = q > 0.45 ? 1 : 0;
          b.spike(
            [Math.cos(a) * r, y - 0.012, Math.sin(a) * r],
            [Math.cos(a) * r * 1.05, y + 0.018 + o * 0.016, Math.sin(a) * r * 1.05],
            0.017,
            o ? 0.02 : 0.01,
            4,
            [0.5, 0.25, 0.01],
            o ? [1, 0.72, 0.04] : [0.8, 0.72, 0.1],
            Part.core,
            0.05,
          );
        }
      b.ball([0, 0.0, 0], [D * 0.9, 0.16, D * 0.9], 8, 3, () => GREEN, Part.green, 0, 0.5, 1);
      leaf(0.12, 1, 0.2, 0.035, 0.08, 0.1, GREEN);
      leaf(0.05, 3.2, 0.24, 0.04, 0.06, 0.12, GREEN);
      leaf(0.3, 4.7, 0.12, 0.02, 0.08, 0.05, GREEN);
      break;
    }
    case 'lavender': {
      const G: RGB = [0.13, 0.17, 0.1];
      const L = s.len / 2;
      const spike = (x: number, z: number, hy: number, sc1: number, seed: number, q: number) => {
        // başın merkezine göre mutlak konum
        const W = q === 0 ? 13 : q === 1 ? 7 : 3;
        const F = q === 0 ? 8 : q === 1 ? 5 : 3;
        for (let w = 0; w < W; w++) {
          const t = w / (W - 1);
          const y0 = hy + lerp(-L, L * 0.96, t) * sc1;
          const rr0 = sc1 * lerp(0.66, 0.36, t * t) * (w === 0 ? 0.7 : 1);
          for (let i = 0; i < F; i++) {
            const a = (i / F) * TAU + w * 0.93 + seed + R.range(-0.22, 0.22);
            const y = y0 + R.range(-0.32, 0.32) * sc1;
            const rr = rr0 * R.range(0.72, 1.14);
            const dx = Math.cos(a);
            const dz = Math.sin(a);
            const bx = x + dx * rr * 0.45;
            const bz = z + dz * rr * 0.45;
            const ex = x + dx * rr * 1.75;
            const ez = z + dz * rr * 1.75;
            const y1 = y + (q === 2 ? 1.6 : 0.85) * sc1;
            const jit = R.range(0.8, 1.15);
            b.spike(
              [bx, y, bz],
              [ex, y1, ez],
              0.16 * sc1 * (q === 2 ? 2 : 1),
              0.25 * sc1 * (q === 2 ? 1.6 : q ? 1.35 : 1),
              q === 0 ? 5 : 3,
              [0.11, 0.085, 0.17],
              sc([0.34, 0.19, 0.6], jit),
              Part.petal,
              0.35,
            );
            if (q === 0 && R.chance(0.6))
              for (const sgn of [-1, 1]) {
                const px = -dz * sgn;
                const pz = dx * sgn;
                const o = b.n;
                const c0 = sc([0.36, 0.18, 0.7], jit);
                const c1 = sc([0.52, 0.34, 0.92], jit);
                b.v(ex, y1, ez, c0, Part.petal, 0, 0.6, 0, 0.6);
                b.v(ex + dx * 0.22 + px * 0.24, y1 + 0.2, ez + dz * 0.22 + pz * 0.24, c1, Part.petal, 0, 0.9, 0, 0.6);
                b.v(ex + dx * 0.42 + px * 0.07, y1 + 0.12, ez + dz * 0.42 + pz * 0.07, c1, Part.petal, 0, 0.9, 0, 0.6);
                b.ix.push(o, o + 1, o + 2);
              }
          }
        }
      };
      stem(0.13, 0.11, sc(G, 0.8), G);
      spike(0, 0, 0, 1, 0, lod); // çalı: yan başaklar yalnız görsel
      const n = hi ? 9 : mid ? 7 : 4;
      for (let i = 0; i < n; i++) {
        const a = phi(i) + 0.6;
        const d = 3 + (i % 5) * 1.7;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        const hy = -R.range(6, 14);
        const q = Math.min(2, lod + 1);
        spike(x, z, hy, 0.78, i, q);
        b.spike([x * 0.25, -34, z * 0.25], [x, hy - 3, z], 0.11, 0.09, 3, sc(G, 0.6), G, Part.petal);
      }
      if (lod < 2)
        for (let i = 0; i < (hi ? 26 : 12); i++) {
          const a = phi(i);
          const d = R.range(1.5, 6.5);
          const l = R.range(5, 9);
          const y0 = -R.range(26, 34);
          b.grid(
            1,
            2,
            (u, v) => [
              Math.cos(a) * (d + v * l * 0.45) - Math.sin(a) * (u - 0.5) * 0.7 * Math.sin(Math.PI * (v * 0.85 + 0.1)),
              y0 + v * l,
              Math.sin(a) * (d + v * l * 0.45) + Math.cos(a) * (u - 0.5) * 0.7 * Math.sin(Math.PI * (v * 0.85 + 0.1)),
            ],
            (_u, v) => sc(G, 0.6 + 0.6 * v),
            Part.petal,
            0.5,
            () => 0,
            () => 0,
          );
        }
      break;
    }
    case 'poppy': {
      stem(0.17, 0.12, GREEN, [0.12, 0.16, 0.05]);
      const n = 5;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * TAU;
        const inn = i % 2;
        const sd = i * 1.7;
        const nu = hi ? 10 : mid ? 5 : 2;
        const nv = hi ? 7 : mid ? 3 : 1;
        b.grid(
          nu,
          nv,
          (u, v) => {
            const q = u * 2 - 1;
            const r = lerp(0.05, 1, v) * (1 - 0.1 * q * q * v - 0.035 * Math.sin(q * 11 + sd) * v);
            const a = a0 + q * 0.84 * lerp(0.75, 1, v);
            const ru = v * v * (0.07 * Math.sin(q * 7 + sd * 2) + 0.035 * Math.sin(q * 17 + sd));
            return [Math.cos(a) * r, k * r * r + ru + inn * 0.05 * (0.4 + v) + 0.02, Math.sin(a) * r];
          },
          (u, v) => {
            const wr = 0.85 + 0.2 * Math.sin(u * 61 + sd) * Math.sin(v * 9);
            return v < 0.3 && Math.abs(u - 0.5) < 0.36
              ? mix([0.018, 0.008, 0.02], C, smooth(0.16, 0.3, v))
              : sc(mix(C, [0.78, 0.05, 0.012], v * 0.6), wr);
          },
          Part.petal,
          0.85,
          (_u, v) => smooth(0.28, 0.45, v),
          (_u, v) => v,
        );
      }
      const D = s.dome;
      b.ball(
        [0, 0.02 + D * 0.35, 0],
        [D * 0.62, D * 0.95, D * 0.62],
        hi ? 12 : 6,
        hi ? 7 : 3,
        (u, v) => (v < 0.22 ? (Math.floor(u * 20) % 2 ? [0.05, 0.03, 0.05] : [0.24, 0.27, 0.12]) : [0.2, 0.25, 0.11]),
        Part.green,
        0.1,
      );
      if (hi)
        for (let i = 0; i < 90; i++) {
          const a = phi(i);
          const r = R.range(0.15, 0.34);
          const y = 0.05 + R.range(0.09, 0.22);
          b.spike(
            [Math.cos(a) * 0.1, 0.03, Math.sin(a) * 0.1],
            [Math.cos(a) * r, y, Math.sin(a) * r],
            0.004,
            0.004,
            3,
            [0.03, 0.015, 0.04],
            [0.03, 0.015, 0.04],
            Part.core,
          );
          b.spike(
            [Math.cos(a) * r, y - 0.012, Math.sin(a) * r],
            [Math.cos(a) * r, y + 0.022, Math.sin(a) * r],
            0.013,
            0.009,
            4,
            [0.04, 0.03, 0.055],
            [0.1, 0.08, 0.12],
            Part.core,
            0.1,
          );
        }
      else b.ball([0, 0.1, 0], [0.3, 0.1, 0.3], 8, 3, () => [0.03, 0.02, 0.04], Part.core);
      leaf(0.18, 0.4, 0.2, 0.045, 0.1, 0.08, GREEN, 0.8);
      leaf(0.3, 2.6, 0.16, 0.035, 0.1, 0.06, GREEN, 0.8);
      leaf(0.1, 4.4, 0.22, 0.05, 0.08, 0.1, GREEN, 0.8);
      break;
    }
    case 'sunflower': {
      const Gs: RGB = [0.1, 0.15, 0.045];
      const disc = 0.6;
      stem(1.5, 1.05, sc(Gs, 0.8), Gs);
      const yd = (r: number) => k * r * r;
      for (let L = 0; L < 2; L++) {
        const n = lod === 2 ? 11 : 21;
        if (lod === 2 && L) break;
        for (let i = 0; i < n; i++) {
          const a = ((i + L * 0.5) / n) * TAU + R.range(-0.06, 0.06);
          const len = R.range(0.92, 1.02) - L * 0.03;
          const cu = R.range(-0.05, 0.1);
          const w0 = lod === 2 ? 0.16 : 0.088;
          ray(
            b,
            a,
            0.5,
            len,
            (v) => w0 * Math.sin(Math.PI * clamp(v ** 0.85 * 0.9 + 0.08)) ** 0.75,
            (r, u, v) => yd(r) - L * 0.022 + cu * v * v + 0.02 * Math.abs(u * 2 - 1) - 0.004,
            (u, v) => sc(mix([0.8, 0.27, 0.005], C, smooth(0, 0.35, v)), 0.9 + 0.12 * Math.cos((u - 0.5) * 20)),
            hi ? 4 : lod === 2 ? 1 : 2,
            hi ? 7 : lod === 2 ? 1 : 3,
            0.75,
            (v) => smooth(0.3, 0.6, v),
            R.range(-0.03, 0.03),
          );
        }
      }
      b.grid(
        hi ? 28 : mid ? 14 : 8,
        hi ? 5 : 2,
        (u, v) => {
          const a = u * TAU;
          const r = v * disc;
          return [Math.cos(a) * r, yd(r) + 0.032 - 0.02 * smooth(0.3, 0, v), Math.sin(a) * r];
        },
        (_u, v) =>
          hi
            ? [0.05, 0.026, 0.008]
            : v < 0.4
              ? [0.17, 0.15, 0.03]
              : v < 0.72
                ? [0.13, 0.06, 0.012]
                : [0.36, 0.15, 0.012],
        Part.core,
        0,
        (_u, v) => 0.1 * v,
        () => 0,
      );
      if (hi) {
        const n = 760;
        for (let i = 0; i < n; i++) {
          const q = Math.sqrt((i + 0.5) / n);
          const a = phi(i);
          const r = q * disc;
          const x = Math.cos(a) * r;
          const z = Math.sin(a) * r;
          const st = q < 0.42 ? 0 : q < 0.7 ? 1 : 2;
          const h = [0.03, 0.036, 0.05][st]!;
          const w = 0.0135;
          const y = yd(r) + 0.026 - 0.014 * smooth(0.3, 0, q);
          const j = R.range(0.8, 1.2);
          b.spike(
            [x, y, z],
            [x * (1 + 0.01 * st), y + h * j, z * (1 + 0.01 * st)],
            w * 0.75,
            w * [0.55, 0.8, 1.05][st]!,
            5,
            [
              [0.09, 0.1, 0.025],
              [0.07, 0.035, 0.01],
              [0.13, 0.055, 0.01],
            ][st] as P3,
            sc(
              [
                [0.24, 0.25, 0.06],
                [0.2, 0.085, 0.014],
                [0.8, 0.36, 0.012],
              ][st] as P3,
              j,
            ),
            Part.core,
            st === 2 ? 0.25 : 0.05,
          );
        }
      }
      b.grid(
        hi ? 24 : 10,
        hi ? 5 : 2,
        (u, v) => {
          const a = u * TAU;
          const r = lerp(0.64, 0.08, v);
          return [Math.cos(a) * r, yd(r) - 0.012 - 0.16 * Math.sin((v * Math.PI) / 2), Math.sin(a) * r];
        },
        (u) => sc(Gs, 0.8 + 0.2 * Math.sin(u * 60)),
        Part.green,
        0.1,
        () => 0,
        () => 0,
      );
      if (lod < 2)
        for (let i = 0; i < 26; i++) {
          const a = phi(i);
          const len = R.range(0.68, 0.84);
          ray(
            b,
            a,
            0.42,
            len,
            (v) => 0.075 * (1 - v) ** 0.7 + 0.004,
            (r, _u, v) => yd(r) - 0.05 - 0.05 * v * R.range(0.9, 1.1),
            (_u, v) => sc(Gs, 0.8 + 0.4 * v),
            2,
            3,
            0.4,
            () => 0,
          );
        }
      for (let i = 0; i < 7; i++)
        leaf(
          0.16 + i * 0.105,
          i * 2.3 + 0.5,
          (0.27 - i * 0.022) * 1,
          0.095 - i * 0.007,
          0.09,
          0.17,
          [0.07, 0.125, 0.028],
          0.62,
          0.24,
        );
      break;
    }
    case 'dandelion': {
      stem(0.17, 0.15, [0.13, 0.14, 0.05], [0.15, 0.17, 0.06]);
      const n = hi ? 210 : mid ? 60 : 14;
      const D = s.dome;
      const top = (r: number) => Math.max(r < D ? D * 0.62 * Math.sqrt(1 - (r / D) ** 2) : -1, k * r * r + 0.03);
      for (let i = 0; i < n; i++) {
        const q = Math.sqrt((i + 0.5) / n);
        const a = phi(i);
        const r = 0.12 + 0.88 * q;
        const w = lod === 2 ? 0.26 : hi ? 0.034 : 0.075;
        const y1 = top(r) + (hi ? R.range(-0.03, 0.04) : 0);
        const y0 = 0.02 * (1 - q);
        ray(
          b,
          a,
          r * 0.25,
          r,
          (v) => w * (0.6 + 0.4 * v),
          (_r, _u, v) =>
            lerp(y0, y1, v ** 0.75) + 0.04 * Math.sin(v * Math.PI) * q + (hi ? 0.012 * Math.abs(_u * 2 - 1) : 0),
          (u, v) =>
            sc(
              mix([0.72, 0.28, 0.004], C, v),
              (0.86 + 0.22 * ((i * 0.37) % 1)) * (hi ? 0.88 + 0.12 * Math.cos((u - 0.5) * TAU * 2) : 1),
            ),
          hi ? 2 : 1,
          hi ? 4 : 1,
          0.7,
          (v) => 0.2 + 0.8 * v * q,
          0.01,
        );
      }
      b.ball([0, -0.06, 0], [0.3, 0.3, 0.3], 8, 3, () => GREEN, Part.green, 0, 0.45, 1);
      for (let i = 0; i < 6; i++) leaf(0.01, i * 1.05 + 0.3, 0.62, 0.075, 0.18, 0.2, [0.065, 0.13, 0.025], 1.5);
      break;
    }
    case 'crocus': {
      stem(0.2, 0.26, [0.6, 0.58, 0.6], sc(C, 1.2));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const inn = i % 2;
        ray(
          b,
          a,
          0.02,
          1 - inn * 0.06,
          (v) => 0.4 * Math.sin(Math.PI * clamp(v ** 0.8 * 0.86 + 0.08)) ** 0.75,
          (r, u, v) => k * r * r + inn * 0.05 + 0.1 * (u - 0.5) ** 2 * v,
          (u, v) => {
            const vein = 0.75 + 0.25 * Math.cos((u - 0.5) * 34) * smooth(0, 0.4, v);
            return sc(mix([0.62, 0.58, 0.66], C, smooth(0.02, 0.35, v)), vein + 0.15 * (1 - v));
          },
          hi ? 6 : mid ? 3 : 1,
          hi ? 7 : mid ? 3 : 1,
          0.75,
          (v) => smooth(0.15, 0.5, v),
        );
      }
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + 0.5;
        b.spike(
          [0, 0, 0],
          [Math.cos(a) * 0.12, 0.4, Math.sin(a) * 0.12],
          0.02,
          0.05,
          4,
          [0.85, 0.4, 0.05],
          [0.92, 0.24, 0.005],
          Part.core,
          0.1,
        );
        if (lod < 2)
          b.spike(
            [Math.cos(a + 1) * 0.08, 0.1, Math.sin(a + 1) * 0.08],
            [Math.cos(a + 1) * 0.15, 0.32, Math.sin(a + 1) * 0.15],
            0.03,
            0.022,
            4,
            [0.85, 0.5, 0.03],
            [0.9, 0.55, 0.03],
            Part.core,
            0.1,
          );
      }
      for (let i = 0; i < 5; i++) leaf(0.01, i * 1.26, 0.55, 0.022, 0.75, 0.42, [0.05, 0.11, 0.025]);
      break;
    }
    case 'geranium': {
      stem(0.2, 0.16, GREEN, [0.12, 0.17, 0.05]);
      if (lod === 2) {
        b.ball(
          [0, 0, 0],
          [0.95, 0.85, 0.95],
          7,
          5,
          (u, v) => sc(C, 0.65 + 0.5 * ((u * 7 + v * 3.3) % 1)),
          Part.petal,
          0.8,
        );
        break;
      }
      const n = hi ? 34 : 20;
      for (let i = 0; i < n; i++) {
        const rk = R.range(0.7, 0.9);
        const y = 1 - (1.72 * (i + 0.5)) / n;
        const q = Math.sqrt(Math.max(0, 1 - y * y));
        const a = phi(i);
        const d: P3 = [Math.cos(a) * q, y * 0.9, Math.sin(a) * q];
        const up: P3 = Math.abs(d[1]) > 0.88 ? [1, 0, 0] : [0, 1, 0];
        const S: P3 = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]];
        const sl = Math.hypot(...S);
        S[0] /= sl;
        S[1] /= sl;
        S[2] /= sl;
        const U: P3 = [d[1] * S[2] - d[2] * S[1], d[2] * S[0] - d[0] * S[2], d[0] * S[1] - d[1] * S[0]];
        const cx = d[0] * rk;
        const cy = d[1] * rk;
        const cz = d[2] * rk;
        const tw = R.range(0, 1);
        b.spike(
          [d[0] * 0.1, d[1] * 0.1 - 0.05, d[2] * 0.1],
          [cx, cy, cz],
          0.018,
          0.03,
          3,
          GREEN,
          [0.2, 0.12, 0.05],
          Part.green,
        );
        for (let p = 0; p < 5; p++) {
          const pa = (p / 5) * TAU + tw;
          const c = Math.cos(pa);
          const z = Math.sin(pa);
          const ex: P3 = [S[0] * c + U[0] * z, S[1] * c + U[1] * z, S[2] * c + U[2] * z];
          const ey: P3 = [-S[0] * z + U[0] * c, -S[1] * z + U[1] * c, -S[2] * z + U[2] * c];
          b.grid(
            2,
            hi ? 3 : 1,
            (u, v) => {
              const l = v * 0.33;
              const w = (u * 2 - 1) * 0.135 * Math.sin(Math.PI * clamp(v * 0.72 + 0.12)) ** 0.8;
              const h = 0.05 + 0.1 * v - 0.12 * v * v;
              return [
                cx + ex[0] * l + ey[0] * w + d[0] * h,
                cy + ex[1] * l + ey[1] * w + d[1] * h,
                cz + ex[2] * l + ey[2] * w + d[2] * h,
              ];
            },
            (u, v) =>
              sc(
                mix([0.5, 0.12, 0.15], C, smooth(0, 0.3, v)),
                (0.5 + 0.55 * smooth(0.7, 0.9, rk)) * (0.86 + 0.2 * Math.cos((u - 0.5) * 9)),
              ),
            Part.petal,
            0.75,
            (_u, v) => v,
            () => 0,
          );
        }
        if (hi)
          b.spike(
            [cx + d[0] * 0.04, cy + d[1] * 0.04, cz + d[2] * 0.04],
            [cx + d[0] * 0.13, cy + d[1] * 0.13, cz + d[2] * 0.13],
            0.02,
            0.026,
            4,
            [0.6, 0.2, 0.1],
            [0.75, 0.42, 0.12],
            Part.core,
          );
      }
      for (let i = 0; i < 4; i++) leaf(0.25 + i * 0.12, i * 1.9, 0.24, 0.12, 0.08, 0.06, [0.06, 0.12, 0.03], 0.5);
      break;
    }
    default: {
      // sarmaşık
      stem(0.09, 0.08, [0.1, 0.12, 0.04], [0.14, 0.17, 0.05]);
      const n = hi ? 34 : mid ? 18 : 0;
      b.ball([0, 0, 0], [0.4, 0.36, 0.4], 6, 4, () => [0.12, 0.15, 0.04], Part.green);
      if (!n) {
        b.ball(
          [0, 0, 0],
          [0.95, 0.88, 0.95],
          6,
          4,
          (u, v) => sc(C, 0.6 + 0.6 * ((u * 6 + v * 4.4) % 1)),
          Part.core,
          0.3,
        );
        break;
      }
      for (let i = 0; i < n; i++) {
        const y = 1 - (1.9 * (i + 0.5)) / n;
        const q = Math.sqrt(1 - y * y);
        const a = phi(i);
        const d: P3 = [Math.cos(a) * q, y * 0.92, Math.sin(a) * q];
        b.spike(
          [d[0] * 0.2, d[1] * 0.2, d[2] * 0.2],
          [d[0] * 0.8, d[1] * 0.8, d[2] * 0.8],
          0.02,
          0.025,
          3,
          GREEN,
          [0.16, 0.2, 0.06],
          Part.green,
        );
        b.spike(
          [d[0] * 0.76, d[1] * 0.76, d[2] * 0.76],
          [d[0] * 0.94, d[1] * 0.94, d[2] * 0.94],
          0.06,
          0.085,
          hi ? 6 : 4,
          [0.2, 0.26, 0.06],
          mix(C, [0.6, 0.56, 0.12], R.next() * 0.5),
          Part.core,
          0.4,
        );
        if (hi)
          for (let p = 0; p < 5; p++) {
            const pa = (p / 5) * TAU;
            const ux = Math.cos(pa) * 0.1;
            const uz = Math.sin(pa) * 0.1;
            b.spike(
              [d[0] * 0.92 + ux * 0.6, d[1] * 0.92, d[2] * 0.92 + uz * 0.6],
              [d[0] * 1.02 + ux * 1.2, d[1] * 1.02 + 0.02, d[2] * 1.02 + uz * 1.2],
              0.008,
              0.018,
              3,
              [0.4, 0.42, 0.14],
              s.pc,
              Part.core,
              0.5,
            );
          }
      }
    }
  }
  return b.done();
}
void DARK;
