// Geometri: ağ, küre, merkezcil Catmull-Rom eğrisi, uzuv tüpü.
import { lerp, smooth, TAU, V3 } from './math.ts';

export class Geo {
  p: Float32Array;
  uv: Float32Array;
  ix: number[];
  n: Float32Array;
  c: Float32Array;
  constructor(p: ArrayLike<number>, uv: ArrayLike<number> | null, ix: number[], n?: ArrayLike<number>) {
    this.p = new Float32Array(p);
    this.uv = uv ? new Float32Array(uv) : new Float32Array((p.length / 3) * 2);
    this.ix = ix;
    this.c = new Float32Array(p.length).fill(1);
    this.n = n ? new Float32Array(n) : new Float32Array(p.length);
    if (!n) this.normals();
  }
  get count() {
    return this.p.length / 3;
  }
  normals() {
    const p = this.p;
    const n = (this.n = new Float32Array(p.length));
    const a = new V3();
    const b = new V3();
    const c = new V3();
    const v = new V3();
    for (let i = 0; i < this.ix.length; i += 3) {
      const I = this.ix[i]!;
      const J = this.ix[i + 1]!;
      const K = this.ix[i + 2]!;
      a.from(p, I);
      b.from(p, J);
      c.from(p, K).sub(b);
      a.sub(b);
      c.cross(a);
      v.from(n, I).add(c).to(n, I);
      v.from(n, J).add(c).to(n, J);
      v.from(n, K).add(c).to(n, K);
    }
    for (let i = 0; i < this.count; i++) v.from(n, i).normalize().to(n, i);
    return this;
  }
  /** 3x3 sütun öncelikli dönüşüm; normaller ters-devrik ile. */
  transform(m: number[]) {
    const [a, b, c, d, e, f, g, h, k] = m as [number, number, number, number, number, number, number, number, number];
    const v = new V3();
    const N = [
      e * k - f * h,
      f * g - d * k,
      d * h - e * g,
      c * h - b * k,
      a * k - c * g,
      b * g - a * h,
      b * f - c * e,
      c * d - a * f,
      a * e - b * d,
    ];
    const u = (q: V3, M: number[]) =>
      q.set(
        M[0]! * q.x + M[3]! * q.y + M[6]! * q.z,
        M[1]! * q.x + M[4]! * q.y + M[7]! * q.z,
        M[2]! * q.x + M[5]! * q.y + M[8]! * q.z,
      );
    for (let i = 0; i < this.count; i++) {
      u(v.from(this.p, i), m).to(this.p, i);
      u(v.from(this.n, i), N).normalize().to(this.n, i);
    }
    return this;
  }
  scale(x: number, y: number, z: number) {
    return this.transform([x, 0, 0, 0, y, 0, 0, 0, z]);
  }
  rotateX(t: number) {
    const c = Math.cos(t);
    const s = Math.sin(t);
    return this.transform([1, 0, 0, 0, c, s, 0, -s, c]);
  }
  rotateY(t: number) {
    const c = Math.cos(t);
    const s = Math.sin(t);
    return this.transform([c, 0, -s, 0, 1, 0, s, 0, c]);
  }
  rotateZ(t: number) {
    const c = Math.cos(t);
    const s = Math.sin(t);
    return this.transform([c, s, 0, -s, c, 0, 0, 0, 1]);
  }
  translate(x: number, y: number, z: number) {
    const p = this.p;
    for (let i = 0; i < p.length; i += 3) {
      p[i]! += x;
      p[i + 1]! += y;
      p[i + 2]! += z;
    }
    return this;
  }
  /** +x eksenini t birim vektörüne çevirir. */
  aim(t: V3) {
    let y = -t.z;
    let z = t.y;
    let w = t.x + 1;
    const l = 1 / Math.hypot(y, z, w);
    y *= l;
    z *= l;
    w *= l;
    return this.transform([
      1 - 2 * (y * y + z * z),
      2 * w * z,
      -2 * w * y,
      -2 * w * z,
      1 - 2 * z * z,
      2 * y * z,
      2 * w * y,
      2 * y * z,
      1 - 2 * y * y,
    ]);
  }
  displace(fn: (v: V3, i: number) => void) {
    const v = new V3();
    for (let i = 0; i < this.count; i++) {
      fn(v.from(this.p, i), i);
      v.to(this.p, i);
    }
    return this.normals();
  }
  flip() {
    const ix = this.ix;
    for (let i = 0; i < ix.length; i += 3) {
      const t = ix[i]!;
      ix[i] = ix[i + 1]!;
      ix[i + 1] = t;
    }
    return this;
  }
}

export function sphere(r: number, ws: number, hs: number) {
  const p: number[] = [];
  const n: number[] = [];
  const uv: number[] = [];
  const ix: number[] = [];
  const v = new V3();
  for (let j = 0; j <= hs; j++) {
    const t = j / hs;
    const o = j === 0 ? 0.5 / ws : j === hs ? -0.5 / ws : 0;
    for (let i = 0; i <= ws; i++) {
      const u = i / ws;
      v.set(
        -r * Math.cos(u * TAU) * Math.sin(t * Math.PI),
        r * Math.cos(t * Math.PI),
        r * Math.sin(u * TAU) * Math.sin(t * Math.PI),
      );
      p.push(v.x, v.y, v.z);
      v.normalize();
      n.push(v.x, v.y, v.z);
      uv.push(u + o, 1 - t);
    }
  }
  const k = ws + 1;
  for (let j = 0; j < hs; j++)
    for (let i = 0; i < ws; i++) {
      const a = j * k + i + 1;
      const b = j * k + i;
      const c = b + k;
      const d = a + k;
      if (j !== 0) ix.push(a, b, d);
      if (j !== hs - 1) ix.push(b, c, d);
    }
  return new Geo(p, uv, ix, n);
}

/** Merkezcil Catmull-Rom eğrisi, yay uzunluğuna göre örneklenir. */
export class Curve {
  n: V3[];
  len?: number[];
  constructor(n: V3[]) {
    this.n = n;
  }
  at(t: number) {
    const P = this.n;
    const l = P.length;
    const q = (l - 1) * t;
    let i = Math.floor(q);
    let w = q - i;
    if (w === 0 && i === l - 1) {
      i = l - 2;
      w = 1;
    }
    const p1 = P[i]!;
    const p2 = P[i + 1]!;
    const p0 = i > 0 ? P[i - 1]! : P[0]!.clone().sub(P[1]!).add(P[0]!);
    const p3 =
      i + 2 < l
        ? P[i + 2]!
        : P[l - 1]!.clone()
            .sub(P[l - 2]!)
            .add(P[l - 1]!);
    const d = (a: V3, b: V3) => {
      const x = a.x - b.x;
      const y = a.y - b.y;
      const z = a.z - b.z;
      return (x * x + y * y + z * z) ** 0.25;
    };
    let a = d(p0, p1);
    let b = d(p1, p2);
    let c = d(p2, p3);
    if (b < 1e-4) b = 1;
    if (a < 1e-4) a = b;
    if (c < 1e-4) c = b;
    const f = (x0: number, x1: number, x2: number, x3: number) => {
      const m = ((x1 - x0) / a - (x2 - x0) / (a + b) + (x2 - x1) / b) * b;
      const k = ((x2 - x1) / b - (x3 - x1) / (b + c) + (x3 - x2) / c) * b;
      return x1 + m * w + (-3 * x1 + 3 * x2 - 2 * m - k) * w * w + (2 * x1 - 2 * x2 + m + k) * w * w * w;
    };
    return new V3(f(p0.x, p1.x, p2.x, p3.x), f(p0.y, p1.y, p2.y, p3.y), f(p0.z, p1.z, p2.z, p3.z));
  }
  param(u: number) {
    if (!this.len) {
      this.len = [0];
      let s = 0;
      let a = this.at(0);
      for (let i = 1; i <= 200; i++) {
        const b = this.at(i / 200);
        s += b.clone().sub(a).length();
        this.len.push(s);
        a = b;
      }
    }
    const L = this.len;
    const h = u * L[200]!;
    let lo = 0;
    let hi = 200;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (L[m]! < h) lo = m + 1;
      else if (L[m]! > h) hi = m - 1;
      else {
        hi = m;
        break;
      }
    }
    if (L[hi] === h) return hi / 200;
    return (hi + (h - L[hi]!) / (L[hi + 1]! - L[hi]!)) / 200;
  }
  pointAt(u: number) {
    return this.at(this.param(u));
  }
  tangent(u: number) {
    const t = this.param(u);
    return this.at(Math.min(1, t + 1e-4))
      .sub(this.at(Math.max(0, t - 1e-4)))
      .normalize();
  }
  frames(seg: number) {
    const T: V3[] = [];
    const N: V3[] = [];
    const B: V3[] = [];
    for (let i = 0; i <= seg; i++) T.push(this.tangent(i / seg));
    const x = Math.abs(T[0]!.x);
    const y = Math.abs(T[0]!.y);
    const z = Math.abs(T[0]!.z);
    const n = new V3(1, 0, 0);
    let m = x;
    if (y <= m) {
      m = y;
      n.set(0, 1, 0);
    }
    if (z <= m) n.set(0, 0, 1);
    const v = new V3().crossVectors(T[0]!, n).normalize();
    N.push(new V3().crossVectors(T[0]!, v));
    B.push(new V3().crossVectors(T[0]!, N[0]!));
    for (let i = 1; i <= seg; i++) {
      const q = N[i - 1]!.clone();
      v.crossVectors(T[i - 1]!, T[i]!);
      if (v.length() > Number.EPSILON) {
        v.normalize();
        const a = Math.acos(Math.min(1, Math.max(-1, T[i - 1]!.dot(T[i]!))));
        const c = Math.cos(a);
        const s = Math.sin(a);
        const k = new V3().crossVectors(v, q);
        const d = v.dot(q) * (1 - c);
        q.scale(c).addScaled(k, s).addScaled(v, d);
      }
      N.push(q);
      B.push(new V3().crossVectors(T[i]!, q));
    }
    return { normals: N, binormals: B };
  }
}

/** Uçları kapanan yarıçap profili: a (kök), m (orta), b (uç). */
export const bulge = (a: number, m: number, b: number) => (t: number) => {
  const e = Math.sqrt(Math.max(0, 1 - Math.abs(t * 2 - 1) ** 7));
  return e * (t < 0.5 ? lerp(a, m, smooth(0, 0.5, t)) : lerp(m, b, smooth(0.5, 1, t))) + 0.0005;
};

/** Eğri boyunca tüp. Normaller her zaman dışarı bakar. */
export function limb(pts: V3[], rad: (t: number) => number, seg = 60, rs = 18, flat = 1) {
  const cv = new Curve(pts);
  const fr = cv.frames(seg);
  const P: number[] = [];
  const U: number[] = [];
  const I: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const c = cv.pointAt(t);
    const r = rad(t);
    for (let j = 0; j <= rs; j++) {
      const a = (j / rs) * Math.PI * 2;
      const v = c
        .clone()
        .addScaled(fr.normals[i]!, Math.cos(a) * r)
        .addScaled(fr.binormals[i]!, Math.sin(a) * r * flat);
      P.push(v.x, v.y, v.z);
      U.push(t * 0.6, (j / rs) * 0.3);
    }
  }
  for (let i = 0; i < seg; i++)
    for (let j = 0; j < rs; j++) {
      const a = i * (rs + 1) + j;
      const b = a + rs + 1;
      I.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new Geo(P, U, I);
  const k = Math.round(seg / 2) * (rs + 1);
  const n = new V3().from(g.n, k);
  const q = new V3().from(g.p, k).sub(cv.pointAt(Math.round(seg / 2) / seg));
  if (n.dot(q) < 0) g.flip().normals();
  return g;
}

// ---- orijinal sin tabanlı gürültü: yalnız görsel üretimde kullanılır (tarayıcılar arası eşitlik gerekmez) ----
export const h3 = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
export const noise = (x: number, y: number, z: number) => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  let f = x - i;
  let g = y - j;
  let h = z - k;
  f = f * f * (3 - 2 * f);
  g = g * g * (3 - 2 * g);
  h = h * h * (3 - 2 * h);
  const L = lerp;
  return L(
    L(L(h3(i, j, k), h3(i + 1, j, k), f), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), f), g),
    L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), f), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), f), g),
    h,
  );
};
export const fbm = (x: number, y: number, z: number) =>
  0.5 * noise(x, y, z) +
  0.25 * noise(x * 2.1, y * 2.1, z * 2.1) +
  0.125 * noise(x * 4.3, y * 4.3, z * 4.3) +
  0.0625 * noise(x * 8.7, y * 8.7, z * 8.7);
