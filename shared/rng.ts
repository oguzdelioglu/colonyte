// Tamsayı karmasına dayalı rastgelelik: her tarayıcıda ve sunucuda aynı sonucu verir.
export const hash = (x: number, y = 0, z = 0, s = 0): number => {
  let h =
    Math.imul(x | 0, 0x9e3779b1) ^
    Math.imul(y | 0, 0x85ebca77) ^
    Math.imul(z | 0, 0xc2b2ae3d) ^
    Math.imul((s | 0) + 1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
};
export const rand = (x: number, y = 0, z = 0, s = 0) => hash(x, y, z, s) / 4294967296;

export class Rng {
  s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) {
    return a + (b - a) * this.next();
  }
  int(n: number) {
    return Math.floor(this.next() * n);
  }
  pick<T>(a: readonly T[]): T {
    return a[this.int(a.length)]!;
  }
  chance(p: number) {
    return this.next() < p;
  }
}

/** Değer gürültüsü, 0..1. */
export function vnoise(x: number, z: number, s = 0): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  let f = x - i;
  let g = z - j;
  f = f * f * f * (f * (f * 6 - 15) + 10);
  g = g * g * g * (g * (g * 6 - 15) + 10);
  const a = rand(i, j, 0, s);
  const b = rand(i + 1, j, 0, s);
  const c = rand(i, j + 1, 0, s);
  const d = rand(i + 1, j + 1, 0, s);
  return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g;
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2;
export const wrapPi = (a: number) => {
  a = (a + Math.PI) % TAU;
  return (a < 0 ? a + TAU : a) - Math.PI;
};
