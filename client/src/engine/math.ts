// Small 3D math library. V3 and Color match the classes of the original bee scene and work in double precision,
// so that the generated anatomy is identical to the original, down to the last bit.

export const TAU = Math.PI * 2;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x));

/** Smooth step from 0 at `edge0` to 1 at `edge1`. The edges may be given in descending order. */
export const smooth = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/** Share of the remaining distance to cover in `dt`, so that an exponential approach does not depend on the frame rate. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Brings an angle into the range -PI..PI. */
export const wrapPi = (angle: number) => {
  const turned = (angle + Math.PI) % TAU;
  return (turned < 0 ? turned + TAU : turned) - Math.PI;
};

// ---- vectors and colours ----

/** Mutable vector. Methods change the vector itself and return it, except `clone`. */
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

  scale(factor: number) {
    this.x *= factor;
    this.y *= factor;
    this.z *= factor;
    return this;
  }

  addScaled(v: V3, factor: number) {
    this.x += v.x * factor;
    this.y += v.y * factor;
    this.z += v.z * factor;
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

  /** Reads the vector number `index` from a flat xyz list. */
  from(list: ArrayLike<number>, index: number) {
    const offset = index * 3;
    return this.set(list[offset]!, list[offset + 1]!, list[offset + 2]!);
  }

  /** Writes the vector as number `index` into a flat xyz list. */
  to(list: Float32Array | number[], index: number) {
    const offset = index * 3;
    list[offset] = this.x;
    list[offset + 1] = this.y;
    list[offset + 2] = this.z;
  }

  arr(): [number, number, number] {
    return [this.x, this.y, this.z];
  }
}

const srgbToLinear = (channel: number) =>
  channel < 0.04045 ? channel * 0.0773993808 : (channel * 0.9478672986 + 0.0521327014) ** 2.4;

/** A linear colour, set from an sRGB value such as 0xffd089. */
export class Color {
  r = 1;
  g = 1;
  b = 1;

  constructor(srgb = 0xffffff) {
    this.set(srgb);
  }

  set(srgb: number) {
    this.r = srgbToLinear(((srgb >> 16) & 255) / 255);
    this.g = srgbToLinear(((srgb >> 8) & 255) / 255);
    this.b = srgbToLinear((srgb & 255) / 255);
    return this;
  }

  copy(color: Color) {
    this.r = color.r;
    this.g = color.g;
    this.b = color.b;
    return this;
  }

  lerp(color: Color, t: number) {
    this.r += (color.r - this.r) * t;
    this.g += (color.g - this.g) * t;
    this.b += (color.b - this.b) * t;
    return this;
  }

  scale(factor: number) {
    this.r *= factor;
    this.g *= factor;
    this.b *= factor;
    return this;
  }

  arr(): [number, number, number] {
    return [this.r, this.g, this.b];
  }
}
export const hex = (srgb: number) => new Color(srgb).arr();

// ---- 4x4 matrices, column by column ----

export type Mat4 = Float32Array | number[];

export const mat4 = (): Float32Array => {
  const identity = new Float32Array(16);
  for (let diagonal = 0; diagonal < 16; diagonal += 5) identity[diagonal] = 1;
  return identity;
};

/** out = a * b. `out` must not be one of the operands. */
export function mul(a: Mat4, b: Mat4, out: Mat4 = new Array(16)): Mat4 {
  for (let column = 0; column < 4; column++) {
    const b0 = b[column * 4]!;
    const b1 = b[column * 4 + 1]!;
    const b2 = b[column * 4 + 2]!;
    const b3 = b[column * 4 + 3]!;
    for (let row = 0; row < 4; row++)
      out[column * 4 + row] = a[row]! * b0 + a[4 + row]! * b1 + a[8 + row]! * b2 + a[12 + row]! * b3;
  }
  return out;
}

/** Rotation in the Euler order 'XYZ' of three.js, followed by a translation. */
export function eulerMat(x: number, y: number, z: number, position: V3): number[] {
  const a = Math.cos(x);
  const b = Math.sin(x);
  const c = Math.cos(y);
  const d = Math.sin(y);
  const e = Math.cos(z);
  const f = Math.sin(z);
  // biome-ignore format: one column of the matrix per line
  return [
    c * e, a * f + b * e * d, b * f - a * e * d, 0,
    -c * f, a * e - b * f * d, b * e + a * f * d, 0,
    d, -b * c, a * c, 0,
    position.x, position.y, position.z, 1,
  ];
}

/** View matrix from the position of the eye and the viewing direction. */
export function lookMat(eye: V3, forward: V3, up = new V3(0, 1, 0)): number[] {
  const z = forward.clone().scale(-1).normalize();
  const x = new V3().crossVectors(up, z).normalize();
  const y = new V3().crossVectors(z, x);
  // biome-ignore format: one column of the matrix per line
  return [
    x.x, y.x, z.x, 0,
    x.y, y.y, z.y, 0,
    x.z, y.z, z.z, 0,
    -x.dot(eye), -y.dot(eye), -z.dot(eye), 1,
  ];
}

/** Perspective projection of an arbitrary window in the near plane. */
export function frustum(left: number, right: number, top: number, bottom: number, near: number, far: number): number[] {
  // biome-ignore format: one column of the matrix per line
  return [
    (2 * near) / (right - left), 0, 0, 0,
    0, (2 * near) / (top - bottom), 0, 0,
    (right + left) / (right - left), (top + bottom) / (top - bottom), -(far + near) / (far - near), -1,
    0, 0, (-2 * far * near) / (far - near), 0,
  ];
}

export function ortho(left: number, right: number, top: number, bottom: number, near: number, far: number): number[] {
  // biome-ignore format: one column of the matrix per line
  return [
    2 / (right - left), 0, 0, 0,
    0, 2 / (top - bottom), 0, 0,
    0, 0, -2 / (far - near), 0,
    -(right + left) / (right - left), -(top + bottom) / (top - bottom), -(far + near) / (far - near), 1,
  ];
}

export function perspective(fovY: number, aspect: number, near: number, far: number): number[] {
  const top = Math.tan(fovY / 2) * near;
  return frustum(-top * aspect, top * aspect, top, -top, near, far);
}

export function invert(m: Mat4, out: Mat4 = new Array(16)): Mat4 {
  const [a00, a01, a02, a03] = [m[0]!, m[1]!, m[2]!, m[3]!];
  const [a10, a11, a12, a13] = [m[4]!, m[5]!, m[6]!, m[7]!];
  const [a20, a21, a22, a23] = [m[8]!, m[9]!, m[10]!, m[11]!];
  const [a30, a31, a32, a33] = [m[12]!, m[13]!, m[14]!, m[15]!];
  // 2x2 determinants of the upper and the lower half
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
  const scale = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * scale;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * scale;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * scale;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * scale;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * scale;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * scale;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * scale;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * scale;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * scale;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * scale;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * scale;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * scale;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * scale;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * scale;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * scale;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * scale;
  return out;
}

// ---- quaternions as [x, y, z, w] ----

export type Quat = [number, number, number, number];

/** Above this cosine the angle is so small that a linear blend replaces the slerp. */
const NEARLY_PARALLEL = 0.9995;

export function qMul(a: ArrayLike<number>, b: ArrayLike<number>, out: Quat = [0, 0, 0, 1]): Quat {
  const ax = a[0]!;
  const ay = a[1]!;
  const az = a[2]!;
  const aw = a[3]!;
  const bx = b[0]!;
  const by = b[1]!;
  const bz = b[2]!;
  const bw = b[3]!;
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}

/** Rotation by `angle` about the unit axis x, y, z. */
export const qAxis = (x: number, y: number, z: number, angle: number): Quat => {
  const s = Math.sin(angle / 2);
  return [x * s, y * s, z * s, Math.cos(angle / 2)];
};

export function qNorm(q: Quat): Quat {
  const scale = 1 / (Math.hypot(q[0], q[1], q[2], q[3]) || 1);
  q[0] *= scale;
  q[1] *= scale;
  q[2] *= scale;
  q[3] *= scale;
  return q;
}

export function qSlerp(a: ArrayLike<number>, b: ArrayLike<number>, t: number, out: Quat = [0, 0, 0, 1]): Quat {
  let bx = b[0]!;
  let by = b[1]!;
  let bz = b[2]!;
  let bw = b[3]!;
  let cosine = a[0]! * bx + a[1]! * by + a[2]! * bz + a[3]! * bw;
  if (cosine < 0) {
    // q and -q are the same rotation: take the shorter way
    cosine = -cosine;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  let weightA = 1 - t;
  let weightB = t;
  if (cosine < NEARLY_PARALLEL) {
    const angle = Math.acos(cosine);
    const scale = 1 / Math.sin(angle);
    weightA = Math.sin((1 - t) * angle) * scale;
    weightB = Math.sin(t * angle) * scale;
  }
  out[0] = a[0]! * weightA + bx * weightB;
  out[1] = a[1]! * weightA + by * weightB;
  out[2] = a[2]! * weightA + bz * weightB;
  out[3] = a[3]! * weightA + bw * weightB;
  return qNorm(out);
}

/** Euler angles (XYZ) to a quaternion: the same rotation as `eulerMat`. */
export const qEuler = (x: number, y: number, z: number): Quat =>
  qMul(qMul(qAxis(1, 0, 0, x), qAxis(0, 1, 0, y)), qAxis(0, 0, 1, z));

/** Quaternion of the rotation matrix with the columns x, y and z. */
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
  out: Quat = [0, 0, 0, 1],
): Quat {
  // Divides by the largest component, which keeps the result exact for every rotation.
  const trace = xx + yy + zz;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    out[3] = s / 4;
    out[0] = (yz - zy) / s;
    out[1] = (zx - xz) / s;
    out[2] = (xy - yx) / s;
  } else if (xx > yy && xx > zz) {
    const s = Math.sqrt(1 + xx - yy - zz) * 2;
    out[3] = (yz - zy) / s;
    out[0] = s / 4;
    out[1] = (yx + xy) / s;
    out[2] = (zx + xz) / s;
  } else if (yy > zz) {
    const s = Math.sqrt(1 + yy - xx - zz) * 2;
    out[3] = (zx - xz) / s;
    out[0] = (yx + xy) / s;
    out[1] = s / 4;
    out[2] = (zy + yz) / s;
  } else {
    const s = Math.sqrt(1 + zz - xx - yy) * 2;
    out[3] = (xy - yx) / s;
    out[0] = (zx + xz) / s;
    out[1] = (zy + yz) / s;
    out[2] = s / 4;
  }
  return qNorm(out);
}

/** Rotates the vector x, y, z by the quaternion q. */
export function qRot(q: ArrayLike<number>, x: number, y: number, z: number, out: number[] = [0, 0, 0]): number[] {
  const qx = q[0]!;
  const qy = q[1]!;
  const qz = q[2]!;
  const qw = q[3]!;
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  out[0] = x + qw * tx + qy * tz - qz * ty;
  out[1] = y + qw * ty + qz * tx - qx * tz;
  out[2] = z + qw * tz + qx * ty - qy * tx;
  return out;
}
