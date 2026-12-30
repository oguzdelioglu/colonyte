// Bacak ters kinematiği. Beş parça: koksa, uyluk, baldır, bazitarsus, tarsus.
// Ayak ucu verilen noktaya basar; tarsus yüzeye yatar, diz yukarı ve dışa bakar.

import { type Quat, qBasis } from '../engine/math.ts';
import type { Skeleton } from './rig.ts';

type V = [number, number, number];
const sub = (a: ArrayLike<number>, b: ArrayLike<number>): V => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: ArrayLike<number>, b: ArrayLike<number>): V => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];
const norm = (a: V): V => {
  const l = 1 / (Math.hypot(a[0], a[1], a[2]) || 1);
  a[0] *= l;
  a[1] *= l;
  a[2] *= l;
  return a;
};
const mad = (a: ArrayLike<number>, b: ArrayLike<number>, s: number): V => [
  a[0]! + b[0]! * s,
  a[1]! + b[1]! * s,
  a[2]! + b[2]! * s,
];

export interface LegRest {
  hip: V;
  len: number[];
  dir: V[];
  plane: V;
  restBasis: Quat[];
  bend: V;
  reach: number;
  out: V;
}

const basisQ = (x: V, plane: V): Quat => {
  const d = dot(x, plane);
  const y = norm([plane[0] - x[0] * d, plane[1] - x[1] * d, plane[2] - x[2] * d]);
  const z = cross(x, y);
  return qBasis(x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]);
};
const conj = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
const qm = (a: Quat, b: Quat, o: Float32Array, i: number) => {
  o[i] = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1];
  o[i + 1] = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0];
  o[i + 2] = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3];
  o[i + 3] = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2];
};

export function legRest(sk: Skeleton): LegRest[] {
  return sk.legs.map((J, i) => {
    const dir: V[] = [];
    const len: number[] = [];
    for (let k = 0; k < 5; k++) {
      const d = sub(J[k + 1]!, J[k]!);
      len.push(Math.hypot(...d));
      dir.push(norm(d));
    }
    const side = i < 3 ? 1 : -1;
    const bend = norm(cross(dir[1]!, dir[2]!));
    if (bend[2] * side < 0) {
      bend[0] *= -1;
      bend[1] *= -1;
      bend[2] *= -1;
    }
    // Ayakta duruşta düzlem normali e × n yönündedir; dinlenme düzlemi ona en yakın işaretle seçilir.
    const plane: V = [...bend];
    const foot = J[5]!;
    const hip = J[0]!;
    const e = norm([foot[0]! - hip[0]!, 0, foot[2]! - hip[2]!]);
    const stand = cross(e, [0, 1, 0]);
    if (dot(plane, stand) < 0) {
      plane[0] *= -1;
      plane[1] *= -1;
      plane[2] *= -1;
    }
    return {
      hip: [hip[0]!, hip[1]!, hip[2]!],
      len,
      dir,
      plane,
      restBasis: dir.map((d) => conj(basisQ(d, plane))),
      bend,
      reach: len.reduce((a, b) => a + b, 0),
      out: norm([dir[0]![0] * 0.6, 0, side * 0.8]),
    };
  });
}

/**
 * foot ve n gövde uzayındadır. Beş parçanın mutlak dönüşünü out[o..o+20] içine yazar.
 * flat: tarsusun yüzeye yatma oranı (0 havada, 1 yerde).
 */
/** Döndürdüğü değer: kalça-ayak uzaklığının erişime oranı (1'e yaklaşınca ayak kaldırılmalıdır). */
export function solveLeg(
  r: LegRest,
  foot: ArrayLike<number>,
  n: ArrayLike<number>,
  flat: number,
  out: Float32Array,
  o: number,
): number {
  const L = r.len as [number, number, number, number, number];
  const h = r.hip;
  let d = sub(foot, h);
  const far = Math.hypot(...d);
  const max = r.reach * 0.97;
  const F: V = far > max ? mad(h, d, max / far) : [foot[0]!, foot[1]!, foot[2]!];
  d = sub(F, h);
  const dn = dot(d, n);
  let e: V = [d[0] - n[0]! * dn, d[1] - n[1]! * dn, d[2] - n[2]! * dn];
  const el = Math.hypot(...e);
  e = el < 0.05 ? norm(mad(e, r.out, 0.05)) : norm(e);
  // Yakın ayakta tarsus dikleşir, uzakta yatar.
  const spread = Math.min(1, el / (r.reach * 0.62));
  const a = (0.95 - 0.55 * spread) * (1 - flat) + (0.5 - 0.22 * spread) * flat;
  const b = 1.25 - 0.45 * spread;
  const p4 = mad(mad(F, e, -L[4] * Math.cos(a)), n, L[4] * Math.sin(a));
  let p3 = mad(mad(p4, e, -L[3] * Math.cos(b)), n, L[3] * Math.sin(b));
  const c0 = r.dir[0]!;
  const cd = norm([
    c0[0] * 0.55 + e[0] * 0.6 - n[0]! * 0.18,
    c0[1] * 0.55 + e[1] * 0.6 - n[1]! * 0.18,
    c0[2] * 0.55 + e[2] * 0.6 - n[2]! * 0.18,
  ]);
  const p1 = mad(h, cd, L[0]);
  let w = sub(p3, p1);
  let D = Math.hypot(...w);
  const lim = (L[1] + L[2]) * 0.995;
  const low = Math.abs(L[1] - L[2]) + 0.02;
  if (D > lim || D < low) {
    const t = Math.min(lim, Math.max(low, D));
    p3 = mad(p1, w, t / D);
    w = sub(p3, p1);
    D = t;
  }
  w = norm(w);
  const A = (L[1] * L[1] - L[2] * L[2] + D * D) / (2 * D);
  const H = Math.sqrt(Math.max(0, L[1] * L[1] - A * A));
  const pole: V = [n[0]! + e[0] * 0.3, n[1]! + e[1] * 0.3, n[2]! + e[2] * 0.3];
  const pd = dot(pole, w);
  const pp = norm([pole[0] - w[0] * pd, pole[1] - w[1] * pd, pole[2] - w[2] * pd]);
  const p2 = mad(mad(p1, w, A), pp, H);
  // p3 kaydıysa bazitarsus ve tarsusu ayağa yeniden bağla (iki kemik daha).
  let q4 = p4;
  const g = sub(F, p3);
  const G = Math.hypot(...g);
  const gl = L[3] + L[4];
  if (Math.abs(Math.hypot(...sub(p4, p3)) - L[3]) > 1e-3) {
    const T = Math.min(gl * 0.999, Math.max(Math.abs(L[3] - L[4]) + 0.01, G));
    const u = norm(g);
    const x = (L[3] * L[3] - L[4] * L[4] + T * T) / (2 * T);
    const y = Math.sqrt(Math.max(0, L[3] * L[3] - x * x));
    const q: V = [n[0]! - e[0] * 0.4, n[1]! - e[1] * 0.4, n[2]! - e[2] * 0.4];
    const z = dot(q, u);
    q4 = mad(mad(p3, u, x), norm([q[0] - u[0] * z, q[1] - u[1] * z, q[2] - u[2] * z]), y);
  }
  const P: V[] = [h, p1, p2, p3, q4, F];
  const pl = norm(cross(e, n));
  // Sezgisel duruş ayağa tam yetişmediyse (uçta ya da çok yakında) zinciri FABRIK ile kapat: basan ayak kaymaz.
  if (Math.abs(Math.hypot(...sub(F, q4)) - L[4]) > 5e-4)
    for (let it = 0; it < 24; it++) {
      P[5] = F;
      for (let k = 4; k > 0; k--) P[k] = mad(P[k + 1]!, norm(sub(P[k]!, P[k + 1]!)), L[k]!);
      for (let k = 0; k < 5; k++) P[k + 1] = mad(P[k]!, norm(sub(P[k + 1]!, P[k]!)), L[k]!);
      if (Math.hypot(...sub(P[5]!, F)) < 1e-3) break;
    }
  for (let k = 0; k < 5; k++) qm(basisQ(norm(sub(P[k + 1]!, P[k]!)), pl), r.restBasis[k]!, out, o + k * 4);
  return far / r.reach;
}
