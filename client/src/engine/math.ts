// Küçük 3B matematik kütüphanesi. V3 ve Color, ari-saf-webgl.html'deki sınıfların aynısıdır;
// üretici kod (anatomi) birebir aynı sonucu versin diye çift duyarlıklı çalışır.
export const TAU = Math.PI * 2;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Kare hızından bağımsız üstel yaklaşma katsayısı. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const wrapPi = (a: number) => {
  a = (a + Math.PI) % TAU;
  return (a < 0 ? a + TAU : a) - Math.PI;
};

export class V3 {
  x: number;
  y: number;
  z: number;
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
  set(x: number, y: number, z: number) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }
  copy(v: V3) {
    return this.set(v.x, v.y, v.z);
  }
  clone() {
    return new V3(this.x, this.y, this.z);
  }
  add(v: V3) {
    this.x += v.x;
    this.y += v.y;
    this.z += v.z;
    return this;
  }
  sub(v: V3) {
    this.x -= v.x;
    this.y -= v.y;
    this.z -= v.z;
    return this;
  }
  scale(s: number) {
    this.x *= s;
    this.y *= s;
    this.z *= s;
    return this;
  }
  addScaled(v: V3, s: number) {
    this.x += v.x * s;
    this.y += v.y * s;
    this.z += v.z * s;
    return this;
  }
  dot(v: V3) {
    return this.x * v.x + this.y * v.y + this.z * v.z;
  }
  length() {
    return Math.sqrt(this.dot(this));
  }
  normalize() {
    return this.scale(1 / (this.length() || 1));
  }
  crossVectors(a: V3, b: V3) {
    return this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  }
  cross(v: V3) {
    return this.crossVectors(this, v);
  }
  lerp(v: V3, t: number) {
    this.x += (v.x - this.x) * t;
    this.y += (v.y - this.y) * t;
    this.z += (v.z - this.z) * t;
    return this;
  }
  from(d: ArrayLike<number>, i: number) {
    i *= 3;
    return this.set(d[i]!, d[i + 1]!, d[i + 2]!);
  }
  to(d: Float32Array | number[], i: number) {
    i *= 3;
    d[i] = this.x;
    d[i + 1] = this.y;
    d[i + 2] = this.z;
  }
  arr(): [number, number, number] {
    return [this.x, this.y, this.z];
  }
}

const toLinear = (c: number) => (c < 0.04045 ? c * 0.0773993808 : (c * 0.9478672986 + 0.0521327014) ** 2.4);
/** sRGB onaltılık değerden doğrusal renge. */
export class Color {
  r = 1;
  g = 1;
  b = 1;
  constructor(h = 0xffffff) {
    this.set(h);
  }
  set(h: number) {
    this.r = toLinear(((h >> 16) & 255) / 255);
    this.g = toLinear(((h >> 8) & 255) / 255);
    this.b = toLinear((h & 255) / 255);
    return this;
  }
  copy(c: Color) {
    this.r = c.r;
    this.g = c.g;
    this.b = c.b;
    return this;
  }
  lerp(c: Color, t: number) {
    this.r += (c.r - this.r) * t;
    this.g += (c.g - this.g) * t;
    this.b += (c.b - this.b) * t;
    return this;
  }
  scale(s: number) {
    this.r *= s;
    this.g *= s;
    this.b *= s;
    return this;
  }
  arr(): [number, number, number] {
    return [this.r, this.g, this.b];
  }
}
export const hex = (h: number) => new Color(h).arr();

// ---- 4x4 matris (sütun öncelikli) ----
export type Mat4 = Float32Array | number[];
export const mat4 = (): Float32Array => {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
};
export function mul(a: Mat4, b: Mat4, o: Mat4 = new Array(16)): Mat4 {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4]!;
    const b1 = b[c * 4 + 1]!;
    const b2 = b[c * 4 + 2]!;
    const b3 = b[c * 4 + 3]!;
    for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r]! * b0 + a[4 + r]! * b1 + a[8 + r]! * b2 + a[12 + r]! * b3;
  }
  return o;
}
/** three.js 'XYZ' Euler sırası + öteleme. */
export function eulerMat(x: number, y: number, z: number, p: V3): number[] {
  const a = Math.cos(x);
  const b = Math.sin(x);
  const c = Math.cos(y);
  const d = Math.sin(y);
  const e = Math.cos(z);
  const f = Math.sin(z);
  return [
    c * e,
    a * f + b * e * d,
    b * f - a * e * d,
    0,
    -c * f,
    a * e - b * f * d,
    b * e + a * f * d,
    0,
    d,
    -b * c,
    a * c,
    0,
    p.x,
    p.y,
    p.z,
    1,
  ];
}
/** Göz konumu ve ileri yönden görünüm matrisi. */
export function lookMat(eye: V3, fwd: V3, up = new V3(0, 1, 0)): number[] {
  const z = fwd.clone().scale(-1).normalize();
  const x = new V3().crossVectors(up, z).normalize();
  const y = new V3().crossVectors(z, x);
  return [x.x, y.x, z.x, 0, x.y, y.y, z.y, 0, x.z, y.z, z.z, 0, -x.dot(eye), -y.dot(eye), -z.dot(eye), 1];
}
export const frustum = (l: number, r: number, t: number, b: number, n: number, f: number): number[] => [
  (2 * n) / (r - l),
  0,
  0,
  0,
  0,
  (2 * n) / (t - b),
  0,
  0,
  (r + l) / (r - l),
  (t + b) / (t - b),
  -(f + n) / (f - n),
  -1,
  0,
  0,
  (-2 * f * n) / (f - n),
  0,
];
export const ortho = (l: number, r: number, t: number, b: number, n: number, f: number): number[] => [
  2 / (r - l),
  0,
  0,
  0,
  0,
  2 / (t - b),
  0,
  0,
  0,
  0,
  -2 / (f - n),
  0,
  -(r + l) / (r - l),
  -(t + b) / (t - b),
  -(f + n) / (f - n),
  1,
];
export function perspective(fovY: number, aspect: number, n: number, f: number): number[] {
  const t = Math.tan(fovY / 2) * n;
  return frustum(-t * aspect, t * aspect, t, -t, n, f);
}
export function invert(a: Mat4, o: Mat4 = new Array(16)): Mat4 {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a as number[] as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d;
  o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
  o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d;
  o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d;
  o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
  o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d;
  o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d;
  o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
  o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d;
  o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d;
  o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
  o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d;
  o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
  return o;
}

// ---- kuaterniyon [x,y,z,w] ----
export type Quat = [number, number, number, number];
export function qMul(a: ArrayLike<number>, b: ArrayLike<number>, o: Quat = [0, 0, 0, 1]): Quat {
  const ax = a[0]!;
  const ay = a[1]!;
  const az = a[2]!;
  const aw = a[3]!;
  const bx = b[0]!;
  const by = b[1]!;
  const bz = b[2]!;
  const bw = b[3]!;
  o[0] = aw * bx + ax * bw + ay * bz - az * by;
  o[1] = aw * by - ax * bz + ay * bw + az * bx;
  o[2] = aw * bz + ax * by - ay * bx + az * bw;
  o[3] = aw * bw - ax * bx - ay * by - az * bz;
  return o;
}
export const qAxis = (x: number, y: number, z: number, a: number): Quat => {
  const s = Math.sin(a / 2);
  return [x * s, y * s, z * s, Math.cos(a / 2)];
};
export function qNorm(q: Quat): Quat {
  const l = 1 / (Math.hypot(q[0], q[1], q[2], q[3]) || 1);
  q[0] *= l;
  q[1] *= l;
  q[2] *= l;
  q[3] *= l;
  return q;
}
export function qSlerp(a: ArrayLike<number>, b: ArrayLike<number>, t: number, o: Quat = [0, 0, 0, 1]): Quat {
  let bx = b[0]!;
  let by = b[1]!;
  let bz = b[2]!;
  let bw = b[3]!;
  let d = a[0]! * bx + a[1]! * by + a[2]! * bz + a[3]! * bw;
  if (d < 0) {
    d = -d;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  let s0 = 1 - t;
  let s1 = t;
  if (d < 0.9995) {
    const th = Math.acos(d);
    const s = 1 / Math.sin(th);
    s0 = Math.sin((1 - t) * th) * s;
    s1 = Math.sin(t * th) * s;
  }
  o[0] = a[0]! * s0 + bx * s1;
  o[1] = a[1]! * s0 + by * s1;
  o[2] = a[2]! * s0 + bz * s1;
  o[3] = a[3]! * s0 + bw * s1;
  return qNorm(o);
}
/** Euler (XYZ) → kuaterniyon; eulerMat ile aynı dönüşü verir. */
export const qEuler = (x: number, y: number, z: number): Quat =>
  qMul(qMul(qAxis(1, 0, 0, x), qAxis(0, 1, 0, y)), qAxis(0, 0, 1, z));
/** Sütunları x,y,z olan dönme matrisinden kuaterniyon. */
export function qBasis(
  xx: number,
  xy: number,
  xz: number,
  yx: number,
  yy: number,
  yz: number,
  zx: number,
  zy: number,
  zz: number,
  o: Quat = [0, 0, 0, 1],
): Quat {
  const tr = xx + yy + zz;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    o[3] = s / 4;
    o[0] = (yz - zy) / s;
    o[1] = (zx - xz) / s;
    o[2] = (xy - yx) / s;
  } else if (xx > yy && xx > zz) {
    const s = Math.sqrt(1 + xx - yy - zz) * 2;
    o[3] = (yz - zy) / s;
    o[0] = s / 4;
    o[1] = (yx + xy) / s;
    o[2] = (zx + xz) / s;
  } else if (yy > zz) {
    const s = Math.sqrt(1 + yy - xx - zz) * 2;
    o[3] = (zx - xz) / s;
    o[0] = (yx + xy) / s;
    o[1] = s / 4;
    o[2] = (zy + yz) / s;
  } else {
    const s = Math.sqrt(1 + zz - xx - yy) * 2;
    o[3] = (xy - yx) / s;
    o[0] = (zx + xz) / s;
    o[1] = (zy + yz) / s;
    o[2] = s / 4;
  }
  return qNorm(o);
}
export function qRot(q: ArrayLike<number>, x: number, y: number, z: number, o: number[] = [0, 0, 0]): number[] {
  const qx = q[0]!;
  const qy = q[1]!;
  const qz = q[2]!;
  const qw = q[3]!;
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  o[0] = x + qw * tx + qy * tz - qz * ty;
  o[1] = y + qw * ty + qz * tx - qx * tz;
  o[2] = z + qw * tz + qx * ty - qy * tx;
  return o;
}
