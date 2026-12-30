// Arı iskeleti: 52 kemik. Orijinalde 6 rijit bacak düğümü vardı; burada her bacak 5 gerçek eklemden oluşur.
import type { Quat } from '../engine/math.ts';

export const BONE = {
  body: 0,
  head: 1,
  abd: 2 /* 2..7 karın halkaları */,
  antL: 8,
  antR: 11,
  mandL: 14,
  mandR: 15,
  prob: 16 /* 16..18 */,
  leg: 19 /* 6 × 5 */,
  sting: 49,
  pollenL: 50,
  pollenR: 51,
} as const;
export const BONES = 52;
/** Bacak sırası: 0 sol ön, 1 sol orta, 2 sol arka, 3 sağ ön, 4 sağ orta, 5 sağ arka. */
export const legBone = (leg: number, joint: number) => BONE.leg + leg * 5 + joint;
export const HIND_L = 2,
  HIND_R = 5;

export const PARENT: number[] = (() => {
  const p = new Array(BONES).fill(0);
  p[0] = -1;
  for (let i = 1; i < 6; i++) p[BONE.abd + i] = BONE.abd + i - 1;
  for (const a of [BONE.antL, BONE.antR]) {
    p[a] = BONE.head;
    p[a + 1] = a;
    p[a + 2] = a + 1;
  }
  p[BONE.mandL] = p[BONE.mandR] = p[BONE.prob] = BONE.head;
  p[BONE.prob + 1] = BONE.prob;
  p[BONE.prob + 2] = BONE.prob + 1;
  for (let l = 0; l < 6; l++) for (let j = 1; j < 5; j++) p[legBone(l, j)] = legBone(l, j - 1);
  p[BONE.sting] = BONE.abd + 5;
  p[BONE.pollenL] = legBone(HIND_L, 2);
  p[BONE.pollenR] = legBone(HIND_R, 2);
  return p;
})();

/** Veri dokusundaki satır düzeni: kemik başına 3 teksel, ardından arı parametreleri. */
export const ROW = { bones: 0, params: BONES * 3, width: BONES * 3 + 12 } as const;
export const PARAM = {
  /** x: ölçek, y: kıl boyu, z: yaş yıpranması, w: ıslaklık */ body: 0,
  /** xyz: gövde uzayında hava akımı, w: iç mekân (kovan) */ air: 1,
  /** rgb: polen rengi, w: üstteki polen tozu */ dust: 2,
  /** rgb: gövde renk çarpanı, w: darbe parlaması */ tint: 3,
  /** x: faz, y: poz süresinin faz aralığı, z: katlanma, w: vuruş genliği */ wing: 4,
  /** x: sol genlik, y: sağ genlik, z: vuruş düzlemi eğimi, w: yırtık */ wing2: 5,
  /** x: sepet polen rengi karışımı, yzw: sepet rengi */ basket: 6,
  /** x: karın şişmesi, y: ısı parıltısı, z: arı kimliği, w: görünürlük */ misc: 7,
  /** x: yara, y: çevre ışıltısının gücü, z: rengi (0 kızıl, 1 bal), w: boş */ ext: 8,
} as const;

export interface Skeleton {
  pivot: Float32Array; // kemik dayanak noktaları, gövde uzayı
  legs: number[][][]; // [bacak][eklem 0..5] = xyz, gövde uzayı (dinlenme)
  wings: { pos: [number, number, number]; hind: boolean; side: number }[];
  probTip: [number, number, number]; // kapalı hâlde
}

/** Tek arının pozu: kemik başına yerel dönüş, isteğe bağlı kaydırma ve ölçek. */
export class Pose {
  q = new Float32Array(BONES * 4);
  t = new Float32Array(BONES * 3);
  s = new Float32Array(BONES).fill(1);
  /** Gövde uzayında mutlak dönüş ve öteleme (solve sonrası). */
  absQ = new Float32Array(BONES * 4);
  absT = new Float32Array(BONES * 3);
  absS = new Float32Array(BONES);
  constructor() {
    this.reset();
  }
  reset() {
    this.q.fill(0);
    for (let i = 3; i < this.q.length; i += 4) this.q[i] = 1;
    this.t.fill(0);
    this.s.fill(1);
  }
  rot(b: number, q: ArrayLike<number>) {
    const i = b * 4;
    this.q[i] = q[0]!;
    this.q[i + 1] = q[1]!;
    this.q[i + 2] = q[2]!;
    this.q[i + 3] = q[3]!;
  }
  move(b: number, x: number, y: number, z: number) {
    const i = b * 3;
    this.t[i] = x;
    this.t[i + 1] = y;
    this.t[i + 2] = z;
  }

  /**
   * Hiyerarşiyi çözer ve 3x4 satırları out'a yazar. root: dünya (kamera göreli) matrisi, sütun öncelikli.
   * absLeg verilirse bacak dönüşleri gövde uzayında mutlaktır (IK çıktısı), ebeveyn dönüşü uygulanmaz.
   */
  solve(sk: Skeleton, root: ArrayLike<number>, scale: number, out: Float32Array, off: number, absLeg?: Float32Array) {
    const { q, t, s, absQ: Q, absT: T, absS: S } = this;
    const P = sk.pivot;
    for (let b = 0; b < BONES; b++) {
      const pa = PARENT[b]!;
      const i4 = b * 4;
      const i3 = b * 3;
      const px = P[i3]!;
      const py = P[i3 + 1]!;
      const pz = P[i3 + 2]!;
      let qx = q[i4]!;
      let qy = q[i4 + 1]!;
      let qz = q[i4 + 2]!;
      let qw = q[i4 + 3]!;
      let sc = s[b]!;
      let ox = px + t[i3]!;
      let oy = py + t[i3 + 1]!;
      let oz = pz + t[i3 + 2]!;
      if (pa >= 0) {
        const j4 = pa * 4;
        const j3 = pa * 3;
        const ax = Q[j4]!;
        const ay = Q[j4 + 1]!;
        const az = Q[j4 + 2]!;
        const aw = Q[j4 + 3]!;
        const as = S[pa]!;
        // ebeveynin dönüşümünü dayanak noktasına uygula
        const tx = 2 * (ay * oz - az * oy);
        const ty = 2 * (az * ox - ax * oz);
        const tz = 2 * (ax * oy - ay * ox);
        const rx = ox + aw * tx + ay * tz - az * ty;
        const ry = oy + aw * ty + az * tx - ax * tz;
        const rz = oz + aw * tz + ax * ty - ay * tx;
        ox = rx * as + T[j3]!;
        oy = ry * as + T[j3 + 1]!;
        oz = rz * as + T[j3 + 2]!;
        if (absLeg && b >= BONE.leg && b < BONE.leg + 30) {
          const l = (b - BONE.leg) * 4;
          qx = absLeg[l]!;
          qy = absLeg[l + 1]!;
          qz = absLeg[l + 2]!;
          qw = absLeg[l + 3]!;
        } else {
          const nx = aw * qx + ax * qw + ay * qz - az * qy;
          const ny = aw * qy - ax * qz + ay * qw + az * qx;
          const nz = aw * qz + ax * qy - ay * qx + az * qw;
          const nw = aw * qw - ax * qx - ay * qy - az * qz;
          qx = nx;
          qy = ny;
          qz = nz;
          qw = nw;
        }
        sc *= as;
      }
      Q[i4] = qx;
      Q[i4 + 1] = qy;
      Q[i4 + 2] = qz;
      Q[i4 + 3] = qw;
      S[b] = sc;
      // öteleme: dönmüş dayanak - dönüş*dayanak
      const tx = 2 * (qy * pz - qz * py);
      const ty = 2 * (qz * px - qx * pz);
      const tz = 2 * (qx * py - qy * px);
      T[i3] = ox - (px + qw * tx + qy * tz - qz * ty) * sc;
      T[i3 + 1] = oy - (py + qw * ty + qz * tx - qx * tz) * sc;
      T[i3 + 2] = oz - (pz + qw * tz + qx * ty - qy * tx) * sc;
      // kök ile birleştir
      const k = sc * scale;
      const xx = qx * qx;
      const yy = qy * qy;
      const zz = qz * qz;
      const xy = qx * qy;
      const xz = qx * qz;
      const yz = qy * qz;
      const wx = qw * qx;
      const wy = qw * qy;
      const wz = qw * qz;
      const m00 = (1 - 2 * (yy + zz)) * k;
      const m01 = 2 * (xy - wz) * k;
      const m02 = 2 * (xz + wy) * k;
      const m10 = 2 * (xy + wz) * k;
      const m11 = (1 - 2 * (xx + zz)) * k;
      const m12 = 2 * (yz - wx) * k;
      const m20 = 2 * (xz - wy) * k;
      const m21 = 2 * (yz + wx) * k;
      const m22 = (1 - 2 * (xx + yy)) * k;
      const X = T[i3]! * scale;
      const Y = T[i3 + 1]! * scale;
      const Z = T[i3 + 2]! * scale;
      let o = off + b * 12;
      for (let r = 0; r < 3; r++) {
        const a = root[r]!;
        const bb = root[4 + r]!;
        const c = root[8 + r]!;
        out[o++] = a * m00 + bb * m10 + c * m20;
        out[o++] = a * m01 + bb * m11 + c * m21;
        out[o++] = a * m02 + bb * m12 + c * m22;
        out[o++] = a * X + bb * Y + c * Z + root[12 + r]!;
      }
    }
  }
  /** Gövde uzayındaki bir noktanın kemikle taşınmış hâli (solve sonrası). */
  point(b: number, x: number, y: number, z: number, o: number[] = [0, 0, 0]) {
    const Q = this.absQ;
    const i = b * 4;
    const qx = Q[i]!;
    const qy = Q[i + 1]!;
    const qz = Q[i + 2]!;
    const qw = Q[i + 3]!;
    const s = this.absS[b]!;
    const T = this.absT;
    const tx = 2 * (qy * z - qz * y);
    const ty = 2 * (qz * x - qx * z);
    const tz = 2 * (qx * y - qy * x);
    o[0] = (x + qw * tx + qy * tz - qz * ty) * s + T[b * 3]!;
    o[1] = (y + qw * ty + qz * tx - qx * tz) * s + T[b * 3 + 1]!;
    o[2] = (z + qw * tz + qx * ty - qy * tx) * s + T[b * 3 + 2]!;
    return o;
  }
}
export type { Quat };
