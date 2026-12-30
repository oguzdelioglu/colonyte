// Doğanın öteki canlıları: örümcek, ağaç kurbağası ve arıkuşu. Gövdeler yumuşak birleşen SDF'lerden
// ağa çevrilir (surface nets), köşe başına iki kemik ağırlığıyla canlanır. Eksen: +x ileri, +y yukarı.
import { clamp, lerp, smooth, vnoise } from '../../../shared/rng.ts';

type P3 = [number, number, number];
/** a→b yönünde yarıçapı ra→rb değişen kapsül ya da elipsoit. bone: ait olduğu kemik. */
export interface Blob {
  bone: number;
  a: P3;
  b?: P3;
  ra: number;
  rb?: number /** elipsoit yarıçapları */;
  e?: P3 /** birleşme yumuşaklığı */;
  k?: number;
}
export interface Skin {
  pos: Float32Array;
  nrm: Float32Array;
  col: Float32Array;
  bone: Uint8Array;
  index: Uint32Array;
}
export interface Rig {
  pivot: P3[];
  parent: number[];
}

const sdBlob = (s: Blob, x: number, y: number, z: number): number => {
  if (s.e) {
    const X = x - s.a[0];
    const Y = y - s.a[1];
    const Z = z - s.a[2];
    const k0 = Math.hypot(X / s.e[0], Y / s.e[1], Z / s.e[2]);
    const k1 = Math.hypot(X / (s.e[0] * s.e[0]), Y / (s.e[1] * s.e[1]), Z / (s.e[2] * s.e[2]));
    return k1 < 1e-9 ? -Math.min(...s.e) : (k0 * (k0 - 1)) / k1;
  }
  const b = s.b ?? s.a;
  const bx = b[0] - s.a[0];
  const by = b[1] - s.a[1];
  const bz = b[2] - s.a[2];
  const X = x - s.a[0];
  const Y = y - s.a[1];
  const Z = z - s.a[2];
  const l = bx * bx + by * by + bz * bz;
  const t = l > 0 ? clamp((X * bx + Y * by + Z * bz) / l) : 0;
  return Math.hypot(X - bx * t, Y - by * t, Z - bz * t) - lerp(s.ra, s.rb ?? s.ra, t);
};
/** Parçanın sınır küresi: uzak parçanın birleşime etkisi yoktur, hesaplanmaz. */
const BALL = new WeakMap<Blob, [number, number, number, number]>();
const ball = (s: Blob) => {
  let q = BALL.get(s);
  if (!q) {
    const b = s.b ?? s.a;
    BALL.set(
      s,
      (q = [
        (s.a[0] + b[0]) / 2,
        (s.a[1] + b[1]) / 2,
        (s.a[2] + b[2]) / 2,
        Math.hypot(b[0] - s.a[0], b[1] - s.a[1], b[2] - s.a[2]) / 2 +
          (s.e ? Math.max(...s.e) * 1.35 : Math.max(s.ra, s.rb ?? 0)),
      ]),
    );
  }
  return q;
};
/** Yumuşak birleşim. */
function field(B: Blob[], x: number, y: number, z: number): number {
  let d = 1e9;
  for (const s of B) {
    const k = s.k ?? 0.2;
    const q = ball(s);
    const far = d + k + q[3];
    if (far > 0 && (x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2 > far * far) continue;
    const e = sdBlob(s, x, y, z);
    const h = Math.max(k - Math.abs(d - e), 0) / k;
    d = Math.min(d, e) - h * h * h * k * (1 / 6);
  }
  return d;
}

/** paint: [r,g,b,malzeme]. malzeme 0..1 pürüzlülük olarak kullanılır. */
export function skinMesh(
  B: Blob[],
  step: number,
  paint: (p: P3, n: P3, bone: number) => [number, number, number, number],
): Skin {
  const lo: P3 = [1e9, 1e9, 1e9];
  const hi: P3 = [-1e9, -1e9, -1e9];
  for (const s of B)
    for (const p of [s.a, s.b ?? s.a])
      for (let k = 0; k < 3; k++) {
        const r = (s.e ? s.e[k]! : Math.max(s.ra, s.rb ?? 0)) + step * 2;
        lo[k] = Math.min(lo[k]!, p[k]! - r);
        hi[k] = Math.max(hi[k]!, p[k]! + r);
      }
  const N = [0, 1, 2].map((k) => Math.ceil((hi[k]! - lo[k]!) / step) + 1) as P3;
  const [nx, ny, nz] = N;
  const F = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) F[at(i, j, k)] = field(B, lo[0] + i * step, lo[1] + j * step, lo[2] + k * step);
  const id = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const ix: number[] = [];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let n = 0;
        let x = 0;
        let y = 0;
        let z = 0;
        const v = (a: number, b: number, c: number) => F[at(i + a, j + b, k + c)]!;
        const edge = (a: P3, b: P3) => {
          const p = v(...a);
          const q = v(...b);
          if (p < 0 === q < 0) return;
          const t = p / (p - q);
          x += a[0] + (b[0] - a[0]) * t;
          y += a[1] + (b[1] - a[1]) * t;
          z += a[2] + (b[2] - a[2]) * t;
          n++;
        };
        for (let a = 0; a < 2; a++)
          for (let b = 0; b < 2; b++) {
            edge([0, a, b], [1, a, b]);
            edge([a, 0, b], [a, 1, b]);
            edge([a, b, 0], [a, b, 1]);
          }
        if (!n) continue;
        id[at(i, j, k)] = pos.length / 3;
        pos.push(lo[0] + (i + x / n) * step, lo[1] + (j + y / n) * step, lo[2] + (k + z / n) * step);
      }
  const quad = (a: number, b: number, c: number, d: number, f: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (f) ix.push(a, b, c, a, c, d);
    else ix.push(a, c, b, a, d, c);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const s = F[at(i, j, k)]! < 0;
        if (s !== F[at(i + 1, j, k)]! < 0)
          quad(id[at(i, j - 1, k - 1)]!, id[at(i, j, k - 1)]!, id[at(i, j, k)]!, id[at(i, j - 1, k)]!, s);
        if (s !== F[at(i, j + 1, k)]! < 0)
          quad(id[at(i - 1, j, k - 1)]!, id[at(i - 1, j, k)]!, id[at(i, j, k)]!, id[at(i, j, k - 1)]!, s);
        if (s !== F[at(i, j, k + 1)]! < 0)
          quad(id[at(i - 1, j - 1, k)]!, id[at(i, j - 1, k)]!, id[at(i, j, k)]!, id[at(i - 1, j, k)]!, s);
      }
  const n = pos.length / 3;
  const nrm = new Float32Array(n * 3);
  const col = new Float32Array(n * 4);
  const bone = new Uint8Array(n * 4);
  const e = step * 0.6;
  for (let q = 0; q < n; q++) {
    const x = pos[q * 3]!;
    const y = pos[q * 3 + 1]!;
    const z = pos[q * 3 + 2]!;
    let X = field(B, x + e, y, z) - field(B, x - e, y, z);
    let Y = field(B, x, y + e, z) - field(B, x, y - e, z);
    let Z = field(B, x, y, z + e) - field(B, x, y, z - e);
    const l = Math.hypot(X, Y, Z) || 1;
    X /= l;
    Y /= l;
    Z /= l;
    nrm.set([X, Y, Z], q * 3);
    // en yakın iki kemik; ağırlık uzaklık farkına göre
    const D = new Map<number, number>();
    for (const s of B) {
      const d = sdBlob(s, x, y, z);
      D.set(s.bone, Math.min(D.get(s.bone) ?? 1e9, d));
    }
    const S = [...D].sort((a, b) => a[1] - b[1]);
    const a = S[0]!;
    const b = S[1] ?? a;
    const w = a === b ? 1 : clamp(0.5 + (b[1] - a[1]) / (step * 5));
    bone.set([a[0], b[0], Math.round(w * 255), 0], q * 4);
    col.set(paint([x, y, z], [X, Y, Z], a[0]), q * 4);
  }
  return { pos: new Float32Array(pos), nrm, col, bone, index: new Uint32Array(ix) };
}
/** Birkaç parçayı tek ağda toplar. */
export function merge(S: Skin[]): Skin {
  let n = 0;
  let m = 0;
  for (const s of S) {
    n += s.pos.length / 3;
    m += s.index.length;
  }
  const o: Skin = {
    pos: new Float32Array(n * 3),
    nrm: new Float32Array(n * 3),
    col: new Float32Array(n * 4),
    bone: new Uint8Array(n * 4),
    index: new Uint32Array(m),
  };
  let v = 0;
  let i = 0;
  for (const s of S) {
    o.pos.set(s.pos, v * 3);
    o.nrm.set(s.nrm, v * 3);
    o.col.set(s.col, v * 4);
    o.bone.set(s.bone, v * 4);
    for (let k = 0; k < s.index.length; k++) o.index[i + k] = s.index[k]! + v;
    v += s.pos.length / 3;
    i += s.index.length;
  }
  return o;
}
/** Yassı yaprak: kanat ve kuyruk tüyleri. pts: arka kenar boyunca [x0,z0,x1,z1] kesitleri. */
export function sheet(
  rows: P3[][],
  thick: number,
  bones: (u: number) => [number, number, number],
  paint: (u: number, v: number, top: boolean) => [number, number, number, number],
): Skin {
  const U = rows.length - 1;
  const V = rows[0]!.length - 1;
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const bone: number[] = [];
  const ix: number[] = [];
  for (const side of [1, -1]) {
    const o = pos.length / 3;
    for (let i = 0; i <= U; i++)
      for (let j = 0; j <= V; j++) {
        const p = rows[i]![j]!;
        const a = rows[Math.min(U, i + 1)]![j]!;
        const b = rows[Math.max(0, i - 1)]![j]!;
        const c = rows[i]![Math.min(V, j + 1)]!;
        const d = rows[i]![Math.max(0, j - 1)]!;
        const ux = a[0] - b[0];
        const uy = a[1] - b[1];
        const uz = a[2] - b[2];
        const vx = c[0] - d[0];
        const vy = c[1] - d[1];
        const vz = c[2] - d[2];
        let x = uy * vz - uz * vy;
        let y = uz * vx - ux * vz;
        let z = ux * vy - uy * vx;
        const l = Math.hypot(x, y, z) || 1;
        const f = y < 0 ? -1 : 1;
        x *= f / l;
        y *= f / l;
        z *= f / l;
        const h = thick * side * Math.sin(Math.PI * clamp(j / V, 0.02, 0.98));
        pos.push(p[0] + x * h, p[1] + y * h, p[2] + z * h);
        nrm.push(x * side, y * side, z * side);
        col.push(...paint(i / U, j / V, side > 0));
        const w = bones(i / U);
        bone.push(w[0], w[1], Math.round(w[2] * 255), 0);
      }
    for (let i = 0; i < U; i++)
      for (let j = 0; j < V; j++) {
        const a = o + i * (V + 1) + j;
        const b = a + 1;
        const c = a + V + 1;
        const d = c + 1;
        if (side > 0) ix.push(a, b, c, b, d, c);
        else ix.push(a, c, b, b, c, d);
      }
  }
  return {
    pos: new Float32Array(pos),
    nrm: new Float32Array(nrm),
    col: new Float32Array(col),
    bone: new Uint8Array(bone),
    index: new Uint32Array(ix),
  };
}

export interface Leg {
  hip: P3;
  dir: number;
  len: P3;
}
type Col = [number, number, number, number];
/** Üç bölümlü bacaklar: her bölüm kendi ekseninde (+x) çizilir, yeri canlandırmada verilir. */
export function limbs(
  L: Leg[],
  first: number,
  rad: P3,
  paint: (t: number, j: number, i: number) => Col,
  seg = 7,
  bump = 0.29,
): Skin[] {
  const out: Skin[] = [];
  L.forEach((q, i) =>
    q.len.forEach((l, j) => {
      const r = rad[j]!;
      const rs = 7;
      const pos: number[] = [];
      const nrm: number[] = [];
      const col: number[] = [];
      const bone: number[] = [];
      const ix: number[] = [];
      for (let u = 0; u <= seg; u++)
        for (let v = 0; v <= rs; v++) {
          const t = u / seg;
          const a = (v / rs) * Math.PI * 2;
          const R = (r * (1 - 0.35 * t) + r * bump * Math.sin(Math.PI * t)) * (u === 0 || u === seg ? 0.75 : 1);
          pos.push(t * l, Math.cos(a) * R, Math.sin(a) * R);
          nrm.push(0, Math.cos(a), Math.sin(a));
          col.push(...paint(t, j, i));
          bone.push(first + i * 3 + j, 0, 255, 0);
        }
      for (let u = 0; u < seg; u++)
        for (let v = 0; v < rs; v++) {
          const a = u * (rs + 1) + v;
          ix.push(a, a + rs + 1, a + 1, a + 1, a + rs + 1, a + rs + 2);
        }
      out.push({
        pos: new Float32Array(pos),
        nrm: new Float32Array(nrm),
        col: new Float32Array(col),
        bone: new Uint8Array(bone),
        index: new Uint32Array(ix),
      });
    }),
  );
  return out;
}
/** Kırık çizgi boyunca ince çubuk: duyarga, sabit bacak. */
function wire(P: P3[], r0: number, r1: number, bone: number, c: Col): Skin {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const bn: number[] = [];
  const ix: number[] = [];
  const n = P.length - 1;
  const rs = 5;
  P.forEach((p, i) => {
    const a = P[Math.max(0, i - 1)]!;
    const b = P[Math.min(n, i + 1)]!;
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...(d as P3)) || 1;
    const x = d[0]! / l;
    const y = d[1]! / l;
    const z = d[2]! / l;
    let ux = -y * x;
    let uy = 1 - y * y;
    let uz = -y * z;
    if (uy < 0.02) {
      ux = 1;
      uy = 0;
      uz = 0;
    }
    const m = Math.hypot(ux, uy, uz);
    ux /= m;
    uy /= m;
    uz /= m;
    const vx = y * uz - z * uy;
    const vy = z * ux - x * uz;
    const vz = x * uy - y * ux;
    const R = lerp(r0, r1, i / n);
    for (let k = 0; k <= rs; k++) {
      const q = (k / rs) * Math.PI * 2;
      const C = Math.cos(q);
      const S = Math.sin(q);
      const X = ux * C + vx * S;
      const Y = uy * C + vy * S;
      const Z = uz * C + vz * S;
      pos.push(p[0] + X * R, p[1] + Y * R, p[2] + Z * R);
      nrm.push(X, Y, Z);
      col.push(...c);
      bn.push(bone, 0, 255, 0);
    }
  });
  for (let i = 0; i < n; i++)
    for (let k = 0; k < rs; k++) {
      const a = i * (rs + 1) + k;
      ix.push(a, a + rs + 1, a + 1, a + 1, a + rs + 1, a + rs + 2);
    }
  return {
    pos: new Float32Array(pos),
    nrm: new Float32Array(nrm),
    col: new Float32Array(col),
    bone: new Uint8Array(bn),
    index: new Uint32Array(ix),
  };
}
const fillRig = (pivot: P3[], parent: number[], n: number) => {
  while (pivot.length < n) {
    pivot.push([0, 0, 0]);
    parent.push(0);
  }
  return { pivot, parent };
};

// ---- bahçe örümceği (Araneus): gövde boyu 1,5 cm ----
/** Kemikler: 0 göğüs, 1 karın, 2+3n bacaklar (uyluk, kaval, ayak), 26-27 zehir çeneleri. */
export const SPIDER_LEGS: Leg[] = [];
for (const s of [1, -1])
  for (const [x, a, l] of [
    [0.24, 0.5, 1.25],
    [0.12, 1.15, 1.08],
    [-0.02, 1.95, 0.8],
    [-0.14, 2.62, 1.12],
  ] as const)
    SPIDER_LEGS.push({ hip: [x, 0.02, s * 0.2], dir: a * s, len: [0.62 * l, 0.6 * l, 0.62 * l] });
export function spider(q: number): { skin: Skin; rig: Rig } {
  const B: Blob[] = [
    { bone: 0, a: [0.1, 0, 0], ra: 0, e: [0.36, 0.2, 0.27], k: 0.1 },
    { bone: 0, a: [0.32, 0.05, 0], ra: 0, e: [0.2, 0.15, 0.17], k: 0.12 },
    { bone: 1, a: [-0.66, 0.12, 0], ra: 0, e: [0.58, 0.46, 0.5], k: 0.06 },
    { bone: 1, a: [-0.45, 0.3, 0.2], ra: 0.14, k: 0.18 },
    { bone: 1, a: [-0.45, 0.3, -0.2], ra: 0.14, k: 0.18 },
    { bone: 1, a: [-1.2, -0.02, 0], ra: 0.08, k: 0.12 },
  ];
  for (const s of [1, -1])
    B.push({
      bone: s > 0 ? 26 : 27,
      a: [0.46, -0.04, s * 0.07],
      b: [0.5, -0.24, s * 0.05],
      ra: 0.075,
      rb: 0.03,
      k: 0.04,
    });
  const body = skinMesh(B, 0.055 / q, (p, n, b) => {
    if (b === 1) {
      // haç deseni
      const x = p[0];
      const z = Math.abs(p[2]);
      const u = (x + 1.2) / 1.05;
      const w = vnoise(x * 9 + 40, p[2] * 9 + 40, 3);
      const fol = smooth(0.36, 0.24, z + 0.05 * Math.sin(u * 17)) * smooth(-0.1, 0.25, n[1]);
      const spot = (a: number, c: number, r: number) => smooth(r, r * 0.45, Math.hypot(x - a, z - c));
      const cross =
        Math.max(
          spot(-0.42, 0, 0.09),
          spot(-0.55, 0, 0.075),
          spot(-0.68, 0, 0.065),
          spot(-0.8, 0, 0.05),
          spot(-0.55, 0.13, 0.07),
          spot(-0.55, 0.24, 0.05),
          spot(-0.3, 0.12, 0.045),
        ) * smooth(0, 0.3, n[1]);
      const base: P3 = [lerp(0.3, 0.42, w), lerp(0.135, 0.21, w), lerp(0.045, 0.085, w)];
      const dark: P3 = [0.11, 0.045, 0.018];
      const o = [0, 1, 2].map((k) => lerp(lerp(base[k]!, dark[k]!, fol * 0.85), [0.86, 0.8, 0.66][k]!, cross)) as P3;
      return [o[0], o[1], o[2], 0.5];
    }
    if (b >= 26) return [0.05, 0.022, 0.012, 0.25];
    const eye = p[0] > 0.44 && p[1] > 0.08 ? 1 : 0;
    return eye
      ? [0.008, 0.007, 0.006, 0.12]
      : [lerp(0.2, 0.3, vnoise(p[0] * 12 + 9, p[2] * 12 + 9)), 0.13, 0.065, 0.55];
  });
  const parts: Skin[] = [body];
  const pivot: P3[] = [
    [0, 0, 0],
    [-0.22, 0.05, 0],
  ];
  const parent = [-1, 0]; // bacaklar: her bölüm kendi ekseninde (+x) çizilir, yeri canlandırmada verilir
  parts.push(
    ...limbs(SPIDER_LEGS, 2, [0.062, 0.045, 0.03], (t, j) => {
      const band = smooth(0.62, 0.8, t) * (j < 2 ? 1 : 0.3) + (j === 2 ? smooth(0.55, 1, t) * 0.7 : 0);
      return [lerp(0.44, 0.1, band), lerp(0.26, 0.045, band), lerp(0.105, 0.02, band), 0.5];
    }),
  );
  for (let i = 0; i < 24; i++) {
    pivot.push([0, 0, 0]);
    parent.push(0);
  }
  pivot.push([0.45, -0.02, 0.06], [0.45, -0.02, -0.06]);
  parent.push(0, 0);
  return { skin: merge(parts), rig: { pivot, parent } };
}

// ---- ağaç kurbağası: 5 cm, otururken ----
/** Kemikler: 0 gövde, 1 baş, 2 çene, 3-4 ön kollar, 5-6 ön ayaklar, 7-8 uyluk, 9-10 baldır, 11 dil, 12 dil ucu. */
export function frog(q: number): { skin: Skin; rig: Rig } {
  const B: Blob[] = [
    { bone: 0, a: [-0.7, 0.5, 0], b: [0.35, 1.25, 0], ra: 0.95, rb: 0.95, k: 0.5 },
    { bone: 0, a: [-1.3, 0.25, 0], ra: 0.7, k: 0.5 },
    { bone: 1, a: [1.1, 1.62, 0], ra: 0, e: [0.95, 0.5, 0.92], k: 0.35 },
    { bone: 2, a: [1.05, 1.28, 0], ra: 0, e: [0.88, 0.36, 0.84], k: 0.22 },
  ];
  for (const s of [1, -1]) {
    const i = s > 0 ? 0 : 1;
    B.push(
      { bone: 1, a: [1.02, 2.02, s * 0.62], ra: 0.36, k: 0.16 },
      { bone: 3 + i, a: [0.62, 0.9, s * 0.72], b: [0.5, 0.42, s * 1.15], ra: 0.27, rb: 0.2, k: 0.2 },
      { bone: 5 + i, a: [0.5, 0.42, s * 1.15], b: [0.98, -0.08, s * 0.98], ra: 0.19, rb: 0.13, k: 0.12 },
      { bone: 7 + i, a: [-1.15, 0.45, s * 0.62], b: [0.05, 0.42, s * 1.45], ra: 0.46, rb: 0.3, k: 0.28 },
      { bone: 9 + i, a: [0.02, 0.4, s * 1.45], b: [-1.15, 0.02, s * 1.3], ra: 0.3, rb: 0.17, k: 0.16 },
      { bone: 9 + i, a: [-1.1, -0.02, s * 1.3], b: [0.12, -0.1, s * 1.62], ra: 0.15, rb: 0.12, k: 0.12 },
    );
    for (const [a, l] of [
      [-0.5, 0.46],
      [0, 0.52],
      [0.5, 0.46],
    ] as const) {
      const x = 0.98 + Math.cos(a) * l;
      const z = s * (0.98 + Math.sin(a) * l * s * s);
      B.push(
        { bone: 5 + i, a: [0.98, -0.1, s * 0.98], b: [x, -0.12, z], ra: 0.07, rb: 0.05, k: 0.06 },
        { bone: 5 + i, a: [x, -0.12, z], ra: 0.115, k: 0.04 },
      );
      const X = 0.12 + Math.cos(a * 1.1 + 0.15) * l * 1.3;
      const Z = s * (1.62 + Math.sin(a * 1.1 + 0.15) * l * 1.3);
      B.push(
        { bone: 9 + i, a: [0.12, -0.1, s * 1.62], b: [X, -0.13, Z], ra: 0.075, rb: 0.05, k: 0.06 },
        { bone: 9 + i, a: [X, -0.13, Z], ra: 0.12, k: 0.04 },
      );
    }
  }
  const eye = (x: number, y: number, z: number) => Math.hypot(x - 1.02, y - 2.02, Math.abs(z) - 0.62);
  const body = skinMesh(B, 0.105 / q, (p, n, b) => {
    const [x, y, z] = p;
    const w = vnoise(x * 2.3 + 30, z * 2.3 + y * 1.7 + 30, 5);
    const f = vnoise(x * 7 + 30, z * 7 + y * 5 + 30, 6);
    const belly = smooth(0.05, -0.45, n[1] - 0.25 * smooth(0.9, 0.2, y));
    let c: P3 = [lerp(0.12, 0.2, w) * (0.82 + 0.36 * f), lerp(0.23, 0.34, w) * (0.82 + 0.36 * f), lerp(0.03, 0.055, w)];
    c = c.map((v, k) => lerp(v, [0.72, 0.7, 0.55][k]!, belly)) as P3;
    // gözden kalçaya koyu şerit
    const a = Math.abs(z);
    const line = lerp(1.62, 0.95, clamp((0.6 - x) / 1.7));
    const st =
      smooth(0.17, 0.08, Math.abs(y - line)) *
      smooth(-1.5, -0.9, x) *
      smooth(1.95, 1.4, x) *
      smooth(0.35, 0.6, a) *
      (b === 0 || b === 1 || b === 2 ? 1 : 0);
    c = c.map((v, k) => lerp(v, [0.05, 0.03, 0.02][k]!, st * 0.9)) as P3;
    const li =
      smooth(0.09, 0.04, Math.abs(y - line - 0.17)) *
      smooth(-1.4, -0.8, x) *
      smooth(1.8, 1.3, x) *
      smooth(0.35, 0.6, a) *
      (b < 2 ? 1 : 0);
    c = c.map((v, k) => lerp(v, [0.75, 0.68, 0.35][k]!, li * 0.6)) as P3;
    if (eye(x, y, z) < 0.42 && n[1] > -0.3 && Math.abs(z) > 0.62) {
      const h = Math.hypot(x - 1.02, (y - 2.04) * 2.1);
      const pupil = smooth(0.2, 0.15, h);
      const iris = smooth(0.34, 0.27, Math.hypot(x - 1.02, y - 2.03));
      c = c.map((v, k) => lerp(lerp(v, [0.72, 0.42, 0.06][k]!, iris), 0.004, pupil * iris)) as P3;
      return [c[0], c[1], c[2], iris > 0.5 ? 0.06 : 0.34];
    }
    return [c[0], c[1], c[2], 0.34];
  });
  const tongue = skinMesh(
    [
      { bone: 11, a: [1.7, 1.42, 0], b: [2.4, 1.42, 0], ra: 0.11, rb: 0.1, k: 0.05 },
      { bone: 12, a: [2.5, 1.42, 0], ra: 0, e: [0.22, 0.15, 0.19], k: 0.05 },
    ],
    0.055 / q,
    (p) => [0.78, 0.2 + 0.05 * vnoise(p[0] * 9, p[2] * 9 + 9), 0.21, 0.16],
  );
  return {
    skin: merge([body, tongue]),
    rig: {
      pivot: [
        [0, 0, 0],
        [0.55, 1.5, 0],
        [0.45, 1.42, 0],
        [0.62, 0.9, 0.72],
        [0.62, 0.9, -0.72],
        [0.5, 0.42, 1.15],
        [0.5, 0.42, -1.15],
        [-1.15, 0.45, 0.62],
        [-1.15, 0.45, -0.62],
        [0.02, 0.4, 1.45],
        [0.02, 0.4, -1.45],
        [1.7, 1.42, 0],
        [2.4, 1.42, 0],
      ],
      parent: [-1, 0, 1, 0, 0, 3, 4, 0, 0, 7, 8, 1, 1],
    },
  };
}

// ---- arıkuşu (Merops apiaster): kanat açıklığı ~38 cm ----
/** Kemikler: 0 gövde, 1 baş, 2 üst gaga, 3 alt gaga, 4-5 kol kanadı, 6-7 el kanadı, 8 kuyruk. */
export function bird(q: number): { skin: Skin; rig: Rig } {
  const B: Blob[] = [
    { bone: 0, a: [0, 0, 0], ra: 0, e: [5.2, 2.3, 2.3], k: 1.4 },
    { bone: 0, a: [-3.6, 0.35, 0], b: [-6, 0.6, 0], ra: 1.3, rb: 0.7, k: 1.4 },
    { bone: 0, a: [3, 0.6, 0], b: [4.8, 1.2, 0], ra: 1.75, rb: 1.5, k: 1.2 },
    { bone: 1, a: [5.6, 1.6, 0], ra: 0, e: [1.8, 1.5, 1.42], k: 0.9 },
    { bone: 2, a: [6.9, 1.55, 0], b: [10.6, 0.75, 0], ra: 0.42, rb: 0.06, k: 0.3 },
    { bone: 3, a: [6.8, 1.22, 0], b: [10.2, 0.6, 0], ra: 0.34, rb: 0.05, k: 0.1 },
  ];
  const mixc = (a: P3, b: P3, t: number): P3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const chest: P3 = [0.42, 0.14, 0.035];
  const gold: P3 = [0.72, 0.42, 0.09];
  const blue: P3 = [0.05, 0.42, 0.45];
  const green: P3 = [0.1, 0.27, 0.12];
  const black: P3 = [0.01, 0.01, 0.012];
  const body = skinMesh(B, 0.36 / q, (p, n, b) => {
    const [x, y, z] = p;
    const w = 0.82 + 0.36 * vnoise(x * 1.9 + 50, z * 2.6 + y * 2 + 50, 4);
    if (b >= 2) return [0.02, 0.018, 0.016, 0.3];
    const up = smooth(-0.25, 0.35, n[1]);
    const back = mixc(chest, gold, smooth(1, -3, x));
    let c = mixc(blue, back, up);
    if (x > 3.2) {
      const crown = smooth(1.6, 2.2, y);
      const throat = smooth(1.5, 0.9, y);
      c = mixc(chest, [0.8, 0.58, 0.03], throat);
      c = mixc(c, chest, crown);
      const band = smooth(0.34, 0.16, Math.abs(y - 1.62 + 0.09 * (x - 5.6))) * smooth(4, 4.7, x);
      c = mixc(c, black, band);
      c = mixc(c, black, smooth(0.3, 0.12, Math.abs(x - 3.7 - 0.25 * y)) * throat);
      c = mixc(c, [0.72, 0.68, 0.5], smooth(6.7, 7.1, x) * (1 - band));
      if (Math.hypot(x - 6, y - 1.72, Math.abs(z) - 1.3) < 0.3) return [0.3, 0.015, 0.01, 0.05];
    }
    if (x < -4.4) c = mixc(c, green, 0.6);
    return [c[0] * w, c[1] * w, c[2] * w, 0.62];
  });
  const parts = [body];
  for (const s of [1, -1]) {
    const i = s > 0 ? 0 : 1;
    const U = 14;
    const V = 7;
    const rows: P3[][] = [];
    for (let u = 0; u <= U; u++) {
      const t = u / U;
      const span = t * 18.5;
      const z = s * (1.6 + span);
      const lead = 2.6 - 0.4 * t - 5.2 * t * t;
      const chord = lerp(6.6, 1.0, t ** 1.5) * (1 + 0.05 * Math.sin(u * 1.9));
      const r: P3[] = [];
      for (let v = 0; v <= V; v++)
        r.push([
          lead - (chord * v) / V,
          0.9 + 0.55 * Math.sin((v / V) * Math.PI) * (1 - t) + 0.02 * Math.sin(v * 9 + u * 5),
          z,
        ]);
      rows.push(r);
    }
    parts.push(
      sheet(
        rows,
        0.12,
        (t) => (t < 0.42 ? [4 + i, 0, smooth(0, 0.1, t) * 0.6 + 0.4] : [6 + i, 4 + i, smooth(0.36, 0.52, t)]),
        (t, v, top) => {
          const fe = 0.86 + 0.14 * Math.sin((t * 34 + v * 2) * Math.PI);
          const tip = smooth(0.72, 0.98, v) * smooth(0.1, 0.3, t);
          let c = top
            ? mixc(mixc(chest, gold, smooth(0.35, 0.75, v) * (1 - t)), [0.08, 0.36, 0.36], smooth(0.28, 0.55, t))
            : mixc([0.55, 0.34, 0.18], [0.3, 0.3, 0.27], t);
          c = mixc(c, black, tip * 0.9);
          return [c[0] * fe, c[1] * fe, c[2] * fe, 0.6];
        },
      ),
    );
  }
  {
    const U = 10;
    const V = 6;
    const rows: P3[][] = [];
    for (let u = 0; u <= U; u++) {
      const t = u / U;
      const r: P3[] = [];
      for (let v = 0; v <= V; v++) {
        const c = (v / V) * 2 - 1;
        const L = 8.2 + 3.2 * smooth(0.35, 0, Math.abs(c));
        r.push([-5.4 - t * L, 0.62 + 0.12 * t, c * lerp(0.75, 1.75, t)]);
      }
      rows.push(r);
    }
    parts.push(
      sheet(
        rows,
        0.1,
        (t) => [8, 0, smooth(0, 0.25, t)],
        (t, v, top) => {
          const fe = 0.86 + 0.14 * Math.sin(v * 5 * Math.PI);
          const c = top ? mixc(green, [0.06, 0.2, 0.18], t) : mixc([0.3, 0.26, 0.2], [0.16, 0.16, 0.15], t);
          return [c[0] * fe, c[1] * fe, c[2] * fe, 0.6];
        },
      ),
    );
  }
  return {
    skin: merge(parts),
    rig: {
      pivot: [
        [0, 0, 0],
        [4.6, 1.2, 0],
        [6.8, 1.5, 0],
        [6.8, 1.3, 0],
        [1, 0.9, 1.7],
        [1, 0.9, -1.7],
        [0.4, 1.1, 9.4],
        [0.4, 1.1, -9.4],
        [-5.4, 0.62, 0],
      ],
      parent: [-1, 0, 1, 1, 0, 0, 4, 5, 0],
    },
  };
}

// ---- yengeç örümceği (Misumena): gövde 1 cm, çiçeğin rengine bürünür ----
/** Kemikler bahçe örümceğiyle aynıdır; ön iki çift bacak uzundur. */
export const CRAB_LEGS: Leg[] = [];
for (const s of [1, -1])
  for (const [x, a, l] of [
    [0.24, 0.62, 1.02],
    [0.16, 1.02, 0.98],
    [0.02, 1.95, 0.56],
    [-0.08, 2.5, 0.6],
  ] as const)
    CRAB_LEGS.push({ hip: [x, 0, s * 0.17], dir: a * s, len: [0.62 * l, 0.56 * l, 0.5 * l] });
export function crab(q: number): { skin: Skin; rig: Rig } {
  const B: Blob[] = [
    { bone: 0, a: [0.14, 0, 0], ra: 0, e: [0.27, 0.17, 0.25], k: 0.1 },
    { bone: 1, a: [-0.36, 0.08, 0], ra: 0, e: [0.36, 0.27, 0.34], k: 0.06 },
    { bone: 1, a: [-0.5, 0.07, 0.17], ra: 0.25, k: 0.2 },
    { bone: 1, a: [-0.5, 0.07, -0.17], ra: 0.25, k: 0.2 },
  ];
  for (const s of [1, -1])
    B.push({
      bone: s > 0 ? 26 : 27,
      a: [0.38, -0.03, s * 0.055],
      b: [0.42, -0.16, s * 0.04],
      ra: 0.055,
      rb: 0.022,
      k: 0.03,
    });
  const body = skinMesh(B, 0.042 / q, (p, n, b) => {
    const w = 0.9 + 0.12 * vnoise(p[0] * 11 + 30, p[2] * 11 + 30, 3);
    const z = Math.abs(p[2]);
    if (b === 1) {
      const st =
        smooth(0.055, 0.02, Math.abs(z - 0.3 - 0.05 * p[0])) *
        smooth(-0.75, -0.55, p[0]) *
        smooth(-0.12, -0.24, p[0]) *
        smooth(0, 0.3, n[1]);
      return [lerp(0.64, 0.5, st) * w, lerp(0.64, 0.07, st) * w, lerp(0.62, 0.08, st) * w, 0.42];
    }
    const eye = [
      [0.375, 0.075, 0.05],
      [0.36, 0.1, 0.13],
      [0.3, 0.13, 0.17],
    ].some((e) => Math.hypot(p[0] - e[0]!, p[1] - e[1]!, z - e[2]!) < 0.034);
    if (eye) return [0.01, 0.008, 0.008, 0.1];
    const mask = smooth(0.12, 0.2, z) * smooth(0, 0.4, n[1]);
    return [lerp(0.6, 0.4, mask) * w, lerp(0.6, 0.3, mask) * w, lerp(0.57, 0.18, mask) * w, 0.45];
  });
  const legs = limbs(
    CRAB_LEGS,
    2,
    [0.055, 0.042, 0.026],
    (t, j, i) => {
      const b = i % 4 < 2 && j < 2 ? smooth(0.72, 0.86, t) * smooth(1, 0.92, t) * 0.5 : 0;
      return [lerp(0.6, 0.4, b), lerp(0.6, 0.18, b), lerp(0.57, 0.1, b), 0.42];
    },
    5,
  );
  return {
    skin: merge([body, ...legs]),
    rig: fillRig(
      [
        [0, 0, 0],
        [-0.08, 0.02, 0],
      ],
      [-1, 0],
      28,
    ),
  };
}

// ---- peygamberdevesi: 6 cm ----
/** Kemikler: 0 göğüs, 1 karın, 2+3n dört bacak, 14 uzun ön göğüs, 15 baş, 16-18 ve 19-21 yakalayıcı kollar, 22-23 kanatlar. */
export const MANTIS_LEGS: Leg[] = [];
for (const s of [1, -1])
  for (const [x, a, l] of [
    [0.15, 0.95, 1.5],
    [-0.3, 2.35, 1.95],
  ] as const)
    MANTIS_LEGS.push({ hip: [x, -0.05, s * 0.16], dir: a * s, len: [0.6 * l, 0.62 * l, 0.3 * l] });
export const MANTIS_ARMS: Leg[] = [1, -1].map((s) => ({
  hip: [1.42, -0.1, s * 0.13] as P3,
  dir: 0,
  len: [0.72, 0.92, 0.66] as P3,
}));
export function mantis(q: number): { skin: Skin; rig: Rig } {
  const B: Blob[] = [
    { bone: 0, a: [-0.3, 0, 0], b: [0.25, 0.02, 0], ra: 0.23, rb: 0.2, k: 0.15 },
    { bone: 1, a: [-0.7, -0.03, 0], b: [-1.9, -0.12, 0], ra: 0.28, rb: 0.27, k: 0.2 },
    { bone: 1, a: [-1.9, -0.12, 0], b: [-2.7, -0.08, 0], ra: 0.24, rb: 0.1, k: 0.2 },
    { bone: 14, a: [0.3, 0, 0], b: [1.65, 0, 0], ra: 0.13, rb: 0.17, k: 0.12 },
    { bone: 14, a: [1.42, 0, 0], ra: 0, e: [0.28, 0.14, 0.24], k: 0.1 },
    { bone: 15, a: [1.95, 0.02, 0], ra: 0, e: [0.13, 0.2, 0.24], k: 0.08 },
    { bone: 15, a: [2.02, -0.16, 0], ra: 0.07, k: 0.1 },
  ];
  for (const s of [1, -1]) B.push({ bone: 15, a: [1.94, 0.13, s * 0.26], ra: 0.125, k: 0.05 });
  const G: P3 = [0.24, 0.42, 0.07];
  const L: P3 = [0.52, 0.62, 0.2];
  const body = skinMesh(B, 0.06 / q, (p, n, b) => {
    const w = vnoise(p[0] * 5 + 30, p[2] * 7 + p[1] * 5 + 30, 4);
    const under = smooth(0.1, -0.5, n[1]);
    if (b === 15 && Math.hypot(p[0] - 1.94, p[1] - 0.13, Math.abs(p[2]) - 0.26) < 0.135) {
      const d = Math.hypot(p[1] - 0.14, p[0] - 2.03);
      return d < 0.045 ? [0.01, 0.01, 0.01, 0.08] : [0.5, 0.56, 0.2, 0.1];
    }
    const ring = b === 1 ? smooth(0.05, 0, Math.abs(((((p[0] * 3.4) % 1) + 1) % 1) - 0.5) - 0.4) * 0.25 : 0;
    return [
      lerp(G[0], L[0], under) * (0.8 + 0.4 * w) * (1 - ring),
      lerp(G[1], L[1], under) * (0.8 + 0.4 * w) * (1 - ring),
      lerp(G[2], L[2], under) * (0.8 + 0.4 * w),
      0.4,
    ];
  });
  const legs = limbs(
    MANTIS_LEGS,
    2,
    [0.07, 0.045, 0.028],
    (t, j) => (j === 2 ? [0.3, 0.32, 0.1, 0.5] : [0.26 + 0.1 * t, 0.42, 0.09, 0.45]),
    6,
    0.12,
  );
  const arms = limbs(
    MANTIS_ARMS,
    16,
    [0.06, 0.095, 0.042],
    (t, j) => {
      const spot = j === 1 ? smooth(0.12, 0.05, Math.abs(t - 0.32)) : 0;
      const tooth = j > 0 ? 0.12 * Math.max(0, Math.sin(t * 60)) : 0;
      return [lerp(0.2 + tooth, 0.03, spot), lerp(0.36, 0.03, spot), lerp(0.06, 0.04, spot), 0.4];
    },
    9,
    0.4,
  );
  const parts: Skin[] = [body, ...legs, ...arms];
  for (const s of [1, -1]) {
    const rows: P3[][] = [];
    for (let u = 0; u <= 10; u++) {
      const t = u / 10;
      const r: P3[] = [];
      for (let v = 0; v <= 5; v++) {
        const c = v / 5;
        const wd = 0.34 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.8)) + 0.05;
        r.push([-0.1 - t * 2.55, 0.26 - 0.1 * t - 0.16 * c * c, s * (0.02 + c * wd)]);
      }
      rows.push(r);
    }
    parts.push(
      sheet(
        rows,
        0.02,
        () => [s > 0 ? 22 : 23, 0, 1],
        (t, v, top) => {
          const vein = 0.85 + 0.15 * Math.sin(v * 24 + t * 3);
          return top ? [0.2 * vein, 0.42 * vein, 0.08, 0.42] : [0.5, 0.3, 0.16, 0.5];
        },
      ),
    );
  }
  for (const s of [1, -1])
    parts.push(
      wire(
        [
          [2.02, 0.16, s * 0.07],
          [2.4, 0.5, s * 0.16],
          [3, 0.72, s * 0.34],
          [3.5, 0.72, s * 0.5],
        ],
        0.016,
        0.006,
        15,
        [0.3, 0.32, 0.1, 0.5],
      ),
    );
  const pivot: P3[] = [
    [0, 0, 0],
    [-0.4, 0, 0],
  ];
  const parent = [-1, 0];
  const rig = fillRig(pivot, parent, 24);
  pivot[14] = [0.2, 0, 0];
  pivot[15] = [1.82, 0, 0];
  parent[15] = 14;
  pivot[22] = [-0.1, 0.24, 0.04];
  pivot[23] = [-0.1, 0.24, -0.04];
  return { skin: merge(parts), rig };
}

// ---- yusufçuk (Anax): 7 cm ----
/** Kemikler: 0 göğüs, 1-2 karın, 3 baş, 4-5 ön kanatlar, 6-7 arka kanatlar, 8 bacak sepeti. Kanatlar ayrı ağdır: saydam çizilir. */
export function dragonfly(q: number): { skin: Skin; rig: Rig; wing: Skin } {
  const B: Blob[] = [
    { bone: 0, a: [0, 0, 0], ra: 0, e: [0.78, 0.58, 0.48], k: 0.2 },
    { bone: 0, a: [0.4, 0.12, 0], ra: 0.42, k: 0.25 },
    { bone: 1, a: [-0.7, 0.08, 0], ra: 0.32, k: 0.25 },
    { bone: 1, a: [-0.9, 0.08, 0], b: [-2.7, 0.12, 0], ra: 0.24, rb: 0.16, k: 0.1 },
    { bone: 2, a: [-2.75, 0.12, 0], b: [-4.7, 0.05, 0], ra: 0.17, rb: 0.15, k: 0.06 },
    { bone: 2, a: [-4.8, 0.05, 0.08], b: [-5.2, 0.05, 0.14], ra: 0.05, rb: 0.03, k: 0.05 },
    { bone: 2, a: [-4.8, 0.05, -0.08], b: [-5.2, 0.05, -0.14], ra: 0.05, rb: 0.03, k: 0.05 },
    { bone: 3, a: [1.02, 0.02, 0], ra: 0, e: [0.24, 0.3, 0.34], k: 0.08 },
  ];
  for (const s of [1, -1]) B.push({ bone: 3, a: [1, 0.12, s * 0.27], ra: 0, e: [0.32, 0.33, 0.27], k: 0.05 });
  const body = skinMesh(B, 0.075 / q, (p, n, b) => {
    const w = 0.85 + 0.3 * vnoise(p[0] * 5 + 40, p[2] * 6 + p[1] * 5 + 40, 4);
    const z = Math.abs(p[2]);
    if (b === 3) {
      const eye = z > 0.1 && p[1] > -0.12;
      return eye ? [0.03 + 0.05 * smooth(0.1, 0.4, p[1]), 0.2, 0.3, 0.06] : [0.42, 0.46, 0.1, 0.3];
    }
    if (b === 0) {
      const st =
        smooth(0.09, 0.03, Math.abs(p[0] * 0.8 + p[1] * 0.4 - 0.15)) +
        smooth(0.09, 0.03, Math.abs(p[0] * 0.8 + p[1] * 0.4 + 0.4));
      return [lerp(0.2, 0.03, st) * w, lerp(0.42, 0.05, st) * w, lerp(0.1, 0.04, st) * w, 0.32];
    }
    const f = ((((p[0] + 0.7) / 0.52) % 1) + 1) % 1;
    const seg = smooth(0.12, 0.04, Math.min(f, 1 - f));
    const back = smooth(0.12, 0.02, z) * smooth(0, 0.4, n[1]);
    return [
      lerp(0.04, 0.012, Math.max(seg, back)) * w,
      lerp(0.26, 0.02, Math.max(seg, back)) * w,
      lerp(0.52, 0.03, Math.max(seg, back)) * w,
      0.24,
    ];
  });
  const legs: Skin[] = [];
  for (const s of [1, -1])
    for (const [x, l] of [
      [0.55, 0.7],
      [0.3, 0.85],
      [0.05, 1],
    ] as const)
      legs.push(
        wire(
          [
            [x, -0.4, s * 0.16],
            [x + 0.35 * l, -0.62 * l - 0.1, s * 0.5],
            [x + 0.6 * l, -1.05 * l, s * 0.24],
          ],
          0.045,
          0.02,
          8,
          [0.03, 0.028, 0.02, 0.35],
        ),
      );
  const W: Skin[] = [];
  for (const s of [1, -1])
    for (const hind of [0, 1]) {
      const rows: P3[][] = [];
      const L = hind ? 4.4 : 4.7;
      for (let u = 0; u <= 16; u++) {
        const t = u / 16;
        const ch =
          (hind ? 1.42 * (1 - 0.35 * t) : 1.08) * Math.sin(Math.PI * Math.min(1, 0.2 + 0.8 * t ** 0.8) * 0.94 + 0.12);
        const lead = (hind ? -0.36 : 0.3) - 0.12 * t * t;
        const r: P3[] = [];
        for (let v = 0; v <= 5; v++)
          r.push([lead - (v / 5) * ch, 0.48 + 0.02 * Math.sin(v * 2.6 + t * 9), s * (0.2 + t * L)]);
        rows.push(r);
      }
      W.push(
        sheet(
          rows,
          0.004,
          () => [(hind ? 6 : 4) + (s > 0 ? 0 : 1), 0, 1],
          (t, v) => [t, v, hind, 1],
        ),
      );
    }
  return {
    skin: merge([body, ...legs]),
    wing: merge(W),
    rig: {
      pivot: [
        [0, 0, 0],
        [-0.7, 0.08, 0],
        [-2.72, 0.12, 0],
        [0.72, 0.05, 0],
        [0.1, 0.48, 0.2],
        [0.1, 0.48, -0.2],
        [-0.5, 0.48, 0.2],
        [-0.5, 0.48, -0.2],
        [0.3, -0.4, 0],
      ],
      parent: [-1, 0, 1, 0, 0, 0, 0, 0, 0],
    },
  };
}

// ---- çayır kertenkelesi (Lacerta): 15 cm ----
/** Kemikler: 0 göğüs, 1 kalça, 2 baş, 3 çene, 4-7 kuyruk, 8-9 kollar, 10-11 ön ayaklar, 12-13 uyluklar, 14-15 arka ayaklar. */
export function lizard(q: number): { skin: Skin; rig: Rig } {
  const B: Blob[] = [
    { bone: 0, a: [0.4, 0, 0], b: [2.2, 0.05, 0], ra: 0.78, rb: 0.62, k: 0.5 },
    { bone: 1, a: [-1.8, -0.02, 0], b: [0, 0, 0], ra: 0.6, rb: 0.78, k: 0.5 },
    { bone: 0, a: [2.2, 0.08, 0], b: [3, 0.14, 0], ra: 0.55, rb: 0.52, k: 0.4 },
    { bone: 2, a: [3.6, 0.2, 0], ra: 0, e: [0.85, 0.42, 0.6], k: 0.3 },
    { bone: 2, a: [4.3, 0.14, 0], ra: 0, e: [0.52, 0.25, 0.34], k: 0.25 },
    { bone: 3, a: [3.85, -0.08, 0], ra: 0, e: [0.85, 0.18, 0.42], k: 0.1 },
    { bone: 4, a: [-2.1, -0.05, 0], b: [-4.2, -0.18, 0], ra: 0.55, rb: 0.36, k: 0.4 },
    { bone: 5, a: [-4.2, -0.18, 0], b: [-6.4, -0.3, 0], ra: 0.36, rb: 0.24, k: 0.2 },
    { bone: 6, a: [-6.4, -0.3, 0], b: [-8.6, -0.42, 0], ra: 0.24, rb: 0.15, k: 0.15 },
    { bone: 7, a: [-8.6, -0.42, 0], b: [-11, -0.52, 0], ra: 0.15, rb: 0.07, k: 0.1 },
  ];
  for (const s of [1, -1]) {
    const i = s > 0 ? 0 : 1;
    B.push(
      { bone: 8 + i, a: [2.05, -0.15, s * 0.45], b: [1.75, -0.12, s * 1.35], ra: 0.3, rb: 0.19, k: 0.2 },
      { bone: 10 + i, a: [1.75, -0.12, s * 1.35], b: [2.2, -0.7, s * 1.65], ra: 0.19, rb: 0.13, k: 0.1 },
      { bone: 12 + i, a: [-1.6, -0.15, s * 0.4], b: [-0.9, -0.02, s * 1.45], ra: 0.4, rb: 0.24, k: 0.25 },
      { bone: 14 + i, a: [-0.9, -0.02, s * 1.45], b: [-1.75, -0.66, s * 1.75], ra: 0.24, rb: 0.14, k: 0.12 },
    );
    for (const a of [-0.7, -0.2, 0.3, 0.8]) {
      B.push(
        {
          bone: 10 + i,
          a: [2.2, -0.74, s * 1.65],
          b: [2.2 + Math.cos(a) * 0.55, -0.78, s * (1.65 + Math.sin(a) * 0.55)],
          ra: 0.075,
          rb: 0.04,
          k: 0.05,
        },
        {
          bone: 14 + i,
          a: [-1.75, -0.7, s * 1.75],
          b: [-1.75 + Math.cos(a) * 0.85, -0.78, s * (1.75 + Math.sin(a) * 0.7)],
          ra: 0.08,
          rb: 0.04,
          k: 0.05,
        },
      );
    }
  }
  const skin = skinMesh(B, 0.135 / q, (p, n, b) => {
    const [x, y, z] = p;
    const a = Math.abs(z);
    const w = vnoise(x * 3.2 + 40, z * 4 + y * 3 + 40, 5);
    const sc = 0.82 + 0.3 * vnoise(x * 11 + 60, z * 11 + y * 9 + 60, 6);
    const up = smooth(-0.1, 0.45, n[1]);
    const belly = smooth(-0.35, -0.75, n[1]);
    if ((b === 2 || b === 3) && Math.hypot(x - 3.72, y - 0.34, a - 0.5) < 0.16)
      return Math.hypot(x - 3.73, y - 0.35) < 0.07 ? [0.005, 0.005, 0.005, 0.05] : [0.5, 0.3, 0.05, 0.08];
    let c: P3 = [lerp(0.14, 0.27, up), lerp(0.36, 0.2, up), lerp(0.06, 0.09, up)];
    const spot = smooth(0.52, 0.66, w) * smooth(4, 2.6, x) * up;
    const stripe = smooth(0.1, 0.03, Math.abs(a - 0.42)) * up * smooth(3, 2, x) * smooth(-7, -4, x);
    c = c.map((v, k) => lerp(lerp(v, [0.05, 0.035, 0.02][k]!, spot * 0.85), [0.6, 0.56, 0.3][k]!, stripe * 0.6)) as P3;
    c = c.map((v, k) => lerp(v, [0.68, 0.66, 0.36][k]!, belly)) as P3;
    const mouth = b === 3 && n[1] > 0.6 ? 1 : 0;
    return mouth ? [0.6, 0.2, 0.18, 0.3] : [c[0] * sc, c[1] * sc, c[2] * sc, 0.42];
  });
  return {
    skin,
    rig: {
      pivot: [
        [0.2, 0, 0],
        [0.2, 0, 0],
        [2.95, 0.12, 0],
        [3.1, 0, 0],
        [-2, -0.05, 0],
        [-4.2, -0.18, 0],
        [-6.4, -0.3, 0],
        [-8.6, -0.42, 0],
        [2.05, -0.15, 0.45],
        [2.05, -0.15, -0.45],
        [1.75, -0.12, 1.35],
        [1.75, -0.12, -1.35],
        [-1.6, -0.15, 0.4],
        [-1.6, -0.15, -0.4],
        [-0.9, -0.02, 1.45],
        [-0.9, -0.02, -1.45],
      ],
      parent: [-1, 0, 0, 2, 1, 4, 5, 6, 0, 0, 8, 9, 1, 1, 12, 13],
    },
  };
}

// ---- mum güvesi (Galleria): 1,5 cm ----
/** Kemikler: 0 gövde, 1-2 çatı gibi kapanan kanatlar. */
export function moth(q: number): { skin: Skin; rig: Rig } {
  const body = skinMesh(
    [
      { bone: 0, a: [-0.7, 0, 0], b: [0.25, 0.04, 0], ra: 0.12, rb: 0.17, k: 0.1 },
      { bone: 0, a: [0.46, 0.04, 0], ra: 0.12, k: 0.08 },
      { bone: 0, a: [0.6, 0.02, 0], b: [0.76, 0.06, 0], ra: 0.05, rb: 0.03, k: 0.05 },
    ],
    0.05 / q,
    (p) => {
      const w = 0.8 + 0.4 * vnoise(p[0] * 12 + 30, p[2] * 12 + 30);
      return Math.hypot(p[0] - 0.5, p[1] - 0.06, Math.abs(p[2]) - 0.1) < 0.05
        ? [0.02, 0.015, 0.01, 0.1]
        : [0.24 * w, 0.17 * w, 0.1 * w, 0.8];
    },
  );
  const parts = [body];
  for (const s of [1, -1]) {
    const rows: P3[][] = [];
    for (let u = 0; u <= 12; u++) {
      const t = u / 12;
      const r: P3[] = [];
      for (let v = 0; v <= 6; v++) {
        const c = v / 6;
        const wd = lerp(0.14, 0.5, smooth(0, 0.75, t)) * (t > 0.9 ? 1 - (t - 0.9) * 2 : 1);
        r.push([
          0.38 - t * 1.5 - 0.08 * c * t,
          0.22 - 0.02 * t - 0.36 * c * smooth(0, 0.3, t + 0.15),
          s * (0.01 + c * wd),
        ]);
      }
      rows.push(r);
    }
    parts.push(
      sheet(
        rows,
        0.012,
        () => [s > 0 ? 1 : 2, 0, 1],
        (t, v) => {
          const w = vnoise(t * 14 + 20, v * 9 + 20, 7);
          const dark = smooth(0.55, 0.75, w) * 0.6 + smooth(0.8, 0.95, t) * 0.5;
          const inner = smooth(0.35, 0.1, v) * smooth(0.3, 0.6, t);
          return [
            lerp(lerp(0.2, 0.27, inner), 0.06, dark),
            lerp(lerp(0.155, 0.19, inner), 0.045, dark),
            lerp(lerp(0.11, 0.11, inner), 0.032, dark),
            0.85,
          ];
        },
      ),
    );
    parts.push(
      wire(
        [
          [0.52, 0.1, s * 0.05],
          [0.72, 0.24, s * 0.2],
          [0.98, 0.26, s * 0.42],
        ],
        0.012,
        0.005,
        0,
        [0.32, 0.25, 0.17, 0.7],
      ),
    );
    for (const x of [0.3, 0.12, -0.08])
      parts.push(
        wire(
          [
            [x, -0.05, s * 0.1],
            [x + 0.05, -0.12, s * 0.34],
            [x - 0.06, -0.3, s * 0.46],
          ],
          0.026,
          0.012,
          0,
          [0.36, 0.28, 0.19, 0.7],
        ),
      );
  }
  return {
    skin: merge(parts),
    rig: {
      pivot: [
        [0, 0, 0],
        [0.34, 0.2, 0.02],
        [0.34, 0.2, -0.02],
      ],
      parent: [-1, 0, 0],
    },
  };
}

/** Taşınan çöp: koyu mum kırıntısı ve koza artığı. */
export function crumb(q: number): { skin: Skin; rig: Rig } {
  const B: Blob[] = [
    { bone: 0, a: [-0.12, 0, 0.02], b: [0.12, 0.03, -0.03], ra: 0.11, rb: 0.09, k: 0.05 },
    { bone: 0, a: [0.05, -0.08, 0.1], ra: 0, e: [0.13, 0.05, 0.09], k: 0.03 },
    { bone: 0, a: [-0.08, 0.07, -0.08], ra: 0, e: [0.08, 0.05, 0.1], k: 0.02 },
  ];
  return {
    skin: skinMesh(B, 0.04 / q, (p) => {
      const w = vnoise(p[0] * 16 + 30, p[2] * 16 + p[1] * 9 + 30, 4);
      const d = smooth(0.45, 0.6, w);
      return [lerp(0.2, 0.46, d), lerp(0.1, 0.27, d), lerp(0.035, 0.08, d), 0.75];
    }),
    rig: { pivot: [[0, 0, 0]], parent: [-1] },
  };
}

// ---- orman karıncası (Formica): 8 mm ----
/** Kemikler: 0 göğüs, 1 karın, 2 baş, 3+3n altı bacak, 21-22 çeneler, 23 taşınan bal damlası. */
export const ANT_LEGS: Leg[] = [];
for (const s of [1, -1])
  for (const [x, a, l] of [
    [0.14, 0.75, 0.78],
    [0, 1.6, 0.84],
    [-0.1, 2.4, 0.98],
  ] as const)
    ANT_LEGS.push({ hip: [x, -0.02, s * 0.06], dir: a * s, len: [0.42 * l, 0.42 * l, 0.36 * l] });
export function ant(q: number): { skin: Skin; rig: Rig } {
  const B: Blob[] = [
    { bone: 0, a: [0.14, 0.03, 0], ra: 0, e: [0.13, 0.1, 0.09], k: 0.05 },
    { bone: 0, a: [-0.06, 0.01, 0], ra: 0, e: [0.14, 0.08, 0.07], k: 0.06 },
    { bone: 0, a: [-0.21, 0.02, 0], ra: 0.045, k: 0.04 },
    { bone: 1, a: [-0.45, 0.03, 0], ra: 0, e: [0.22, 0.17, 0.17], k: 0.03 },
    { bone: 2, a: [0.38, 0.05, 0], ra: 0, e: [0.14, 0.11, 0.13], k: 0.04 },
  ];
  for (const s of [1, -1])
    B.push({ bone: s > 0 ? 21 : 22, a: [0.48, 0.02, s * 0.06], b: [0.6, 0, s * 0.025], ra: 0.025, rb: 0.012, k: 0.02 });
  const body = skinMesh(B, 0.03 / q, (p, _n, b) => {
    const w = 0.85 + 0.3 * vnoise(p[0] * 22 + 30, p[2] * 22 + 30);
    if (b === 1) return [0.035 * w, 0.025 * w, 0.022 * w, 0.3];
    if (b === 2 && Math.hypot(p[0] - 0.4, p[1] - 0.09, Math.abs(p[2]) - 0.11) < 0.03) return [0.01, 0.01, 0.01, 0.1];
    return b === 2 ? [0.16 * w, 0.045 * w, 0.02 * w, 0.32] : [0.3 * w, 0.075 * w, 0.025 * w, 0.32];
  });
  const parts = [body, ...limbs(ANT_LEGS, 3, [0.024, 0.018, 0.012], () => [0.13, 0.04, 0.02, 0.4], 3, 0.1)];
  for (const s of [1, -1])
    parts.push(
      wire(
        [
          [0.48, 0.1, s * 0.05],
          [0.6, 0.24, s * 0.14],
          [0.86, 0.16, s * 0.2],
        ],
        0.012,
        0.009,
        2,
        [0.14, 0.04, 0.02, 0.4],
      ),
    );
  parts.push(skinMesh([{ bone: 23, a: [0.72, 0.04, 0], ra: 0.12, k: 0.02 }], 0.045 / q, () => [0.95, 0.5, 0.06, 0.05]));
  const pivot: P3[] = [
    [0, 0, 0],
    [-0.23, 0.02, 0],
    [0.26, 0.04, 0],
  ];
  const rig = fillRig(pivot, [-1, 0, 0], 24);
  pivot[21] = [0.48, 0.02, 0.06];
  pivot[22] = [0.48, 0.02, -0.06];
  pivot[23] = [0.72, 0.04, 0];
  return { skin: merge(parts), rig };
}

// ---- tırtıl: 2,5 cm ----
/** Kemikler: arkadan öne altı bölüm; 5 baş. */
export function grub(q: number): { skin: Skin; rig: Rig } {
  const B: Blob[] = [];
  const X = (i: number) => -1.1 + i * 0.27;
  for (let i = 0; i < 9; i++)
    B.push({
      bone: Math.min(4, Math.floor(i / 1.8)),
      a: [X(i), 0, 0],
      ra: 0.2 + 0.05 * Math.sin((i / 8) * Math.PI),
      k: 0.07,
    });
  B.push({ bone: 5, a: [1.3, 0, 0], ra: 0.17, k: 0.05 });
  for (let i = 0; i < 9; i += 1)
    for (const s of [1, -1])
      if (i !== 5)
        B.push({
          bone: Math.min(4, Math.floor(i / 1.8)),
          a: [X(i), -0.18, s * 0.1],
          b: [X(i), -0.27, s * 0.12],
          ra: 0.055,
          rb: 0.035,
          k: 0.04,
        });
  const skin = skinMesh(B, 0.06 / q, (p, n, b) => {
    if (b === 5)
      return Math.hypot(p[0] - 1.4, p[1] - 0.05, Math.abs(p[2]) - 0.1) < 0.045
        ? [0.01, 0.01, 0.01, 0.1]
        : [0.32, 0.16, 0.05, 0.25];
    const w = 0.86 + 0.28 * vnoise(p[0] * 9 + 30, p[2] * 9 + 30);
    const z = Math.abs(p[2]);
    const st = smooth(0.05, 0.02, Math.abs(z - 0.14)) * smooth(0, 0.4, n[1]);
    const back = smooth(0.04, 0.015, z) * smooth(0.4, 0.8, n[1]);
    return [
      lerp(0.34, 0.84, st) * w * (1 - 0.6 * back),
      lerp(0.58, 0.86, st) * w * (1 - 0.35 * back),
      lerp(0.16, 0.5, st) * w * (1 - 0.6 * back),
      0.45,
    ];
  });
  return {
    skin,
    rig: {
      pivot: [
        [-0.95, 0, 0],
        [-0.45, 0, 0],
        [0.05, 0, 0],
        [0.5, 0, 0],
        [0.9, 0, 0],
        [1.16, 0, 0],
      ],
      parent: [-1, 0, 1, 2, 3, 4],
    },
  };
}
