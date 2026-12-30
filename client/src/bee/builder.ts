// Parçaları tek iskeletli ağda, kılları tek örnek listesinde birleştiren üretici.

import type { Geo } from '../engine/geo.ts';
import { Color, V3 } from '../engine/math.ts';
import { BONES, type Skeleton } from './rig.ts';

/** [kemik A, kemik B, B ağırlığı] */
export type Skin = [number, number, number];
export type SkinFn = number | ((v: V3, i: number) => Skin);
export interface HairSpec {
  l: number;
  w: number;
  c: Color;
  comb?: V3;
  curl?: number;
  j?: number;
}

export interface MeshData {
  pos: Float32Array;
  nrm: Int16Array;
  uv: Float32Array;
  col: Uint16Array;
  skin: Uint8Array;
  index: Uint32Array;
  solid: number;
}
export interface HairData {
  count: number;
  a: Float32Array /* P3 N3 D3 B3 C3 S4 = 19 */;
  skin: Uint8Array;
}
export interface BeeModel {
  mesh: MeshData;
  hair: HairData | null;
  sk: Skeleton;
  materials: number[][] /* [pürüz, vernik, vernikP, cevre, kabartiK, katman] */;
}
export const HAIR_STRIDE = 19;

export class Builder {
  private seed = 7;
  rnd = () => {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  };
  pick = <T>(a: T[]): T => a[Math.floor(this.rnd() * a.length)]!;
  private parts: { g: Geo; mat: number; skin: SkinFn; off: V3; dbl: boolean }[] = [];
  private H: number[] = [];
  private HS: number[] = [];
  materials: number[][] = [];
  sk: Skeleton = { pivot: new Float32Array(BONES * 3), legs: [], wings: [], probTip: [0, 0, 0] };
  q: number;
  hairScale: number;
  /** q: ağ ayrıntısı (1 = orijinal). hairs=false ise kıl üretilmez (alt LOD'lar kılı üst LOD'dan alır). */
  constructor(q: number, hairScale: number) {
    this.q = q;
    this.hairScale = hairScale;
  }
  /** Bölüm sayısını ayrıntıya göre ölçekler. */
  seg = (n: number, min = 6) => Math.max(min, Math.round(n * this.q));
  material(rough: number, coat: number, coatR: number, env: number, bump: number, layer: number) {
    this.materials.push([rough, coat, coatR, env, bump, layer]);
    return this.materials.length - 1;
  }
  pivot(b: number, x: number, y: number, z: number) {
    this.sk.pivot.set([x, y, z], b * 3);
  }
  color(g: Geo, fn: (v: V3, k: Color, i: number) => void) {
    const v = new V3();
    const k = new Color();
    for (let i = 0; i < g.count; i++) {
      fn(v.from(g.p, i), k, i);
      g.c[i * 3] = k.r;
      g.c[i * 3 + 1] = k.g;
      g.c[i * 3 + 2] = k.b;
    }
    return g;
  }
  add(g: Geo, mat: number, skin: SkinFn, off = new V3(), dbl = false) {
    this.parts.push({ g, mat, skin, off, dbl });
    return g;
  }

  /** Yüzeye alan ağırlıklı dağıtılmış kıllar. Rastgele sayı sırası orijinalle aynıdır. */
  hairs(geo: Geo, count: number, off: V3, skin: SkinFn, fn: (p: V3, n: V3) => HairSpec | null) {
    if (!this.hairScale) return;
    count = Math.round(count * this.hairScale);
    const p = geo.p;
    const n = geo.n;
    const ix = geo.ix;
    const T = ix.length / 3;
    const cum = new Float32Array(T);
    const rnd = this.rnd;
    let s = 0;
    const a = new V3();
    const b = new V3();
    const c = new V3();
    for (let i = 0; i < T; i++) {
      a.from(p, ix[i * 3]!);
      b.from(p, ix[i * 3 + 1]!).sub(a);
      c.from(p, ix[i * 3 + 2]!).sub(a);
      s += b.cross(c).length();
      cum[i] = s;
    }
    const na = new V3();
    const q = new V3();
    const nn = new V3();
    const d = new V3();
    const be = new V3();
    for (let k = 0; k < count; k++) {
      const r = rnd() * s;
      let lo = 0;
      let hi = T - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (cum[m]! < r) lo = m + 1;
        else hi = m;
      }
      let u = rnd();
      let v = rnd();
      if (u + v > 1) {
        u = 1 - u;
        v = 1 - v;
      }
      const w = 1 - u - v;
      const i = lo * 3;
      q.set(0, 0, 0);
      nn.set(0, 0, 0);
      for (const [j, z] of [
        [i, w],
        [i + 1, u],
        [i + 2, v],
      ] as const) {
        q.addScaled(na.from(p, ix[j]!), z);
        nn.addScaled(na.from(n, ix[j]!), z);
      }
      nn.normalize();
      const o = fn(q, nn);
      if (!o) continue;
      const j = o.j ?? 0.35;
      d.copy(nn);
      if (o.comb) d.add(o.comb);
      d.x += (rnd() - 0.5) * 2 * j;
      d.y += (rnd() - 0.5) * 2 * j;
      d.z += (rnd() - 0.5) * 2 * j;
      d.normalize();
      if (d.dot(nn) < 0.12) d.addScaled(nn, 0.3).normalize();
      be.set(rnd() - 0.5, rnd() - 0.62, rnd() - 0.5);
      if (o.comb) be.addScaled(o.comb, 0.6);
      const sk = typeof skin === 'number' ? ([skin, skin, 0] as Skin) : skin(q, ix[i]!);
      this.H.push(
        q.x + off.x,
        q.y + off.y,
        q.z + off.z,
        nn.x,
        nn.y,
        nn.z,
        d.x,
        d.y,
        d.z,
        be.x,
        be.y,
        be.z,
        o.c.r,
        o.c.g,
        o.c.b,
        o.l * (0.6 + 0.6 * rnd()),
        o.w,
        o.curl ?? 0.6,
        rnd(),
      );
      this.HS.push(sk[0], sk[1], Math.round(sk[2] * 255), 0);
    }
  }

  build(): BeeModel {
    const parts = this.parts.slice().sort((a, b) => +a.dbl - +b.dbl);
    let nv = 0;
    let ni = 0;
    for (const { g } of parts) {
      nv += g.count;
      ni += g.ix.length;
    }
    const m: MeshData = {
      pos: new Float32Array(nv * 3),
      nrm: new Int16Array(nv * 4),
      uv: new Float32Array(nv * 2),
      col: new Uint16Array(nv * 4),
      skin: new Uint8Array(nv * 4),
      index: new Uint32Array(ni),
      solid: 0,
    };
    let v0 = 0;
    let i0 = 0;
    const v = new V3();
    for (const { g, mat, skin, off, dbl } of parts) {
      for (let i = 0; i < g.count; i++) {
        const o = v0 + i;
        const sk = typeof skin === 'number' ? null : skin(v.from(g.p, i), i);
        m.pos[o * 3] = g.p[i * 3]! + off.x;
        m.pos[o * 3 + 1] = g.p[i * 3 + 1]! + off.y;
        m.pos[o * 3 + 2] = g.p[i * 3 + 2]! + off.z;
        for (let k = 0; k < 3; k++) {
          m.nrm[o * 4 + k] = Math.round(g.n[i * 3 + k]! * 32767);
          m.col[o * 4 + k] = Math.round(Math.min(1, g.c[i * 3 + k]!) * 65535);
        }
        const rep = this.materials[mat]![5] === 1 ? [9, 13] : [6, 4];
        m.uv[o * 2] = g.uv[i * 2]! * rep[0]!;
        m.uv[o * 2 + 1] = g.uv[i * 2 + 1]! * rep[1]!;
        m.skin[o * 4] = sk ? sk[0] : (skin as number);
        m.skin[o * 4 + 1] = sk ? sk[1] : (skin as number);
        m.skin[o * 4 + 2] = sk ? Math.round(sk[2] * 255) : 0;
        m.skin[o * 4 + 3] = mat;
      }
      for (let i = 0; i < g.ix.length; i++) m.index[i0 + i] = g.ix[i]! + v0;
      v0 += g.count;
      i0 += g.ix.length;
      if (!dbl) m.solid = i0;
    }
    let hair: HairData | null = null;
    if (this.H.length) {
      // LOD için karıştır: ilk K kıl her zaman gövdeye eşit dağılmış bir alt kümedir.
      const n = this.H.length / HAIR_STRIDE;
      const perm = new Uint32Array(n);
      for (let i = 0; i < n; i++) perm[i] = i;
      let s = 12345;
      for (let i = n - 1; i > 0; i--) {
        s = (Math.imul(s, 1103515245) + 12345) >>> 0;
        const j = s % (i + 1);
        const t = perm[i]!;
        perm[i] = perm[j]!;
        perm[j] = t;
      }
      const a = new Float32Array(n * HAIR_STRIDE);
      const sk = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) {
        const o = perm[i]!;
        for (let k = 0; k < HAIR_STRIDE; k++) a[i * HAIR_STRIDE + k] = this.H[o * HAIR_STRIDE + k]!;
        for (let k = 0; k < 4; k++) sk[i * 4 + k] = this.HS[o * 4 + k]!;
      }
      hair = { count: n, a, skin: sk };
    }
    return { mesh: m, hair, sk: this.sk, materials: this.materials };
  }
}
