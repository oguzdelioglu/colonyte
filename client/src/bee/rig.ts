// The skeleton of a bee: 52 bones, their order in the data texture, and the pose of one animal.
// The original bee scene had one rigid node per leg; here every leg has 5 real joints.
import type { Quat } from '../engine/math.ts';

export type { Quat };

// ---- bones ----

/** First bone of every body part. */
export const BONE = {
  body: 0,
  head: 1,
  /** 2..7: the six rings of the abdomen, from front to back */
  abdomen: 2,
  /** antennae with 3 bones each */
  antL: 8,
  antR: 11,
  mandL: 14,
  mandR: 15,
  /** 16..18: the proboscis */
  proboscis: 16,
  /** six legs with 5 bones each */
  leg: 19,
  sting: 49,
  pollenL: 50,
  pollenR: 51,
} as const;
export const BONES = 52;

export const LEGS = 6;
export const LEG_JOINTS = 5;
export const ABDOMEN_RINGS = 6;

/** Order of the legs: 0 left front, 1 left middle, 2 left hind, 3 right front, 4 right middle, 5 right hind. */
export const legBone = (leg: number, joint: number) => BONE.leg + leg * LEG_JOINTS + joint;
export const HIND_L = 2;
export const HIND_R = 5;
/** Joint that carries the pollen basket. */
const TIBIA = 2;

function parentBones(): number[] {
  const parents: number[] = new Array(BONES).fill(BONE.body);
  parents[BONE.body] = -1;
  for (let ring = 1; ring < ABDOMEN_RINGS; ring++) parents[BONE.abdomen + ring] = BONE.abdomen + ring - 1;
  for (const antenna of [BONE.antL, BONE.antR]) {
    parents[antenna] = BONE.head;
    parents[antenna + 1] = antenna;
    parents[antenna + 2] = antenna + 1;
  }
  parents[BONE.mandL] = BONE.head;
  parents[BONE.mandR] = BONE.head;
  parents[BONE.proboscis] = BONE.head;
  parents[BONE.proboscis + 1] = BONE.proboscis;
  parents[BONE.proboscis + 2] = BONE.proboscis + 1;
  for (let leg = 0; leg < LEGS; leg++)
    for (let joint = 1; joint < LEG_JOINTS; joint++) parents[legBone(leg, joint)] = legBone(leg, joint - 1);
  parents[BONE.sting] = BONE.abdomen + ABDOMEN_RINGS - 1;
  parents[BONE.pollenL] = legBone(HIND_L, TIBIA);
  parents[BONE.pollenR] = legBone(HIND_R, TIBIA);
  return parents;
}

/** Parent of every bone, -1 for the body. A parent always comes before its children. */
export const PARENT: number[] = parentBones();

// ---- data texture ----

/** Layout of a row in the data texture, in texels: 3 per bone (a 3x4 matrix), then the parameters. */
export const ROW = { bones: 0, params: BONES * 3, width: BONES * 3 + 12 } as const;

/** Parameters of a bee, one texel (x, y, z, w) each. */
export const PARAM = {
  /** x: scale, y: length of the hairs, z: wear by age, w: wetness */
  body: 0,
  /** xyz: airflow in body space, w: inside the hive */
  air: 1,
  /** rgb: colour of the pollen, w: pollen dust on the body */
  dust: 2,
  /** rgb: factor for the body colour, w: flash of a hit */
  tint: 3,
  /** x: phase, y: range of phases within one frame, z: folded, w: amplitude of the beat */
  wing: 4,
  /** x: amplitude left, y: amplitude right, z: tilt of the stroke, w: frayed */
  wing2: 5,
  /** x: share of the pollen colour in the basket, yzw: that colour */
  basket: 6,
  /** x: swelling of the abdomen, y: glow of heat, z: number of the bee, w: visibility */
  misc: 7,
  /** x: wounds, y: strength of the aura, z: its colour (0 red, 1 honey), w: unused */
  ext: 8,
  /** what a player wears, 0 for nothing: x: shimmer of the wings, y: flower on the head; zw: unused */
  look: 9,
} as const;

/** In every species the material with this number belongs to the flower on the head, see parts/flower.ts. */
export const FLOWER_MATERIAL = 11;

// ---- skeleton and pose ----

/** Dimensions of a species, in body space and at rest. */
export interface Skeleton {
  /** pivot of every bone (xyz) */
  pivot: Float32Array;
  /** [leg][joint 0..5] = xyz */
  legs: number[][][];
  wings: { pos: [number, number, number]; hind: boolean; side: number }[];
  /** tip of the folded proboscis */
  probTip: [number, number, number];
}

/**
 * Combines rotation, scale and translation of a bone with the root and writes the 3x4 matrix as three rows.
 * Takes plain numbers, because reading them back from the 32-bit arrays would lose digits.
 */
function writeMatrix(
  out: Float32Array,
  offset: number,
  root: ArrayLike<number>,
  qx: number,
  qy: number,
  qz: number,
  qw: number,
  scale: number,
  x: number,
  y: number,
  z: number,
) {
  const xx = qx * qx;
  const yy = qy * qy;
  const zz = qz * qz;
  const xy = qx * qy;
  const xz = qx * qz;
  const yz = qy * qz;
  const wx = qw * qx;
  const wy = qw * qy;
  const wz = qw * qz;
  const m00 = (1 - 2 * (yy + zz)) * scale;
  const m01 = 2 * (xy - wz) * scale;
  const m02 = 2 * (xz + wy) * scale;
  const m10 = 2 * (xy + wz) * scale;
  const m11 = (1 - 2 * (xx + zz)) * scale;
  const m12 = 2 * (yz - wx) * scale;
  const m20 = 2 * (xz - wy) * scale;
  const m21 = 2 * (yz + wx) * scale;
  const m22 = (1 - 2 * (xx + yy)) * scale;
  for (let row = 0; row < 3; row++) {
    const a = root[row]!;
    const b = root[4 + row]!;
    const c = root[8 + row]!;
    const o = offset + row * 4;
    out[o] = a * m00 + b * m10 + c * m20;
    out[o + 1] = a * m01 + b * m11 + c * m21;
    out[o + 2] = a * m02 + b * m12 + c * m22;
    out[o + 3] = a * x + b * y + c * z + root[12 + row]!;
  }
}

/** The pose of one animal: a local rotation per bone, with an optional shift and scale. */
export class Pose {
  q = new Float32Array(BONES * 4);
  t = new Float32Array(BONES * 3);
  s = new Float32Array(BONES).fill(1);
  /** Absolute rotation, translation and scale in body space; valid after `solve`. */
  absQ = new Float32Array(BONES * 4);
  absT = new Float32Array(BONES * 3);
  absS = new Float32Array(BONES);

  constructor() {
    this.reset();
  }

  reset() {
    this.q.fill(0);
    for (let w = 3; w < this.q.length; w += 4) this.q[w] = 1;
    this.t.fill(0);
    this.s.fill(1);
  }

  rot(bone: number, q: ArrayLike<number>) {
    const i = bone * 4;
    this.q[i] = q[0]!;
    this.q[i + 1] = q[1]!;
    this.q[i + 2] = q[2]!;
    this.q[i + 3] = q[3]!;
  }

  move(bone: number, x: number, y: number, z: number) {
    const i = bone * 3;
    this.t[i] = x;
    this.t[i + 1] = y;
    this.t[i + 2] = z;
  }

  /**
   * Resolves the hierarchy and writes a 3x4 matrix (three rows) per bone to `out`, from `offset` on.
   * root: matrix to the world, relative to the camera, column by column.
   * absLeg: if given, the rotations of the legs in body space (from the inverse kinematics); the rotation of the
   * parent is not applied to them.
   */
  solve(
    skeleton: Skeleton,
    root: ArrayLike<number>,
    scale: number,
    out: Float32Array,
    offset: number,
    absLeg?: Float32Array,
  ) {
    for (let bone = 0; bone < BONES; bone++)
      this.solveBone(bone, skeleton.pivot, root, scale, out, offset + bone * 12, absLeg);
  }

  /** Calculates the absolute transformation of a bone, whose parent must be finished, and writes its matrix. */
  private solveBone(
    bone: number,
    pivots: Float32Array,
    root: ArrayLike<number>,
    rootScale: number,
    out: Float32Array,
    offset: number,
    absLeg?: Float32Array,
  ) {
    const { q, t, s, absQ, absT, absS } = this;
    const parent = PARENT[bone]!;
    const i4 = bone * 4;
    const i3 = bone * 3;
    const px = pivots[i3]!;
    const py = pivots[i3 + 1]!;
    const pz = pivots[i3 + 2]!;
    let qx = q[i4]!;
    let qy = q[i4 + 1]!;
    let qz = q[i4 + 2]!;
    let qw = q[i4 + 3]!;
    let scale = s[bone]!;
    // where the pivot ends up
    let ox = px + t[i3]!;
    let oy = py + t[i3 + 1]!;
    let oz = pz + t[i3 + 2]!;
    if (parent >= 0) {
      const p4 = parent * 4;
      const p3 = parent * 3;
      const ax = absQ[p4]!;
      const ay = absQ[p4 + 1]!;
      const az = absQ[p4 + 2]!;
      const aw = absQ[p4 + 3]!;
      const parentScale = absS[parent]!;
      // apply the transformation of the parent to the pivot
      const tx = 2 * (ay * oz - az * oy);
      const ty = 2 * (az * ox - ax * oz);
      const tz = 2 * (ax * oy - ay * ox);
      const rx = ox + aw * tx + ay * tz - az * ty;
      const ry = oy + aw * ty + az * tx - ax * tz;
      const rz = oz + aw * tz + ax * ty - ay * tx;
      ox = rx * parentScale + absT[p3]!;
      oy = ry * parentScale + absT[p3 + 1]!;
      oz = rz * parentScale + absT[p3 + 2]!;
      if (absLeg && bone >= BONE.leg && bone < BONE.leg + LEGS * LEG_JOINTS) {
        const i = (bone - BONE.leg) * 4;
        qx = absLeg[i]!;
        qy = absLeg[i + 1]!;
        qz = absLeg[i + 2]!;
        qw = absLeg[i + 3]!;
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
      scale *= parentScale;
    }
    absQ[i4] = qx;
    absQ[i4 + 1] = qy;
    absQ[i4 + 2] = qz;
    absQ[i4 + 3] = qw;
    absS[bone] = scale;
    // translation: moved pivot minus the rotated and scaled pivot
    const tx = 2 * (qy * pz - qz * py);
    const ty = 2 * (qz * px - qx * pz);
    const tz = 2 * (qx * py - qy * px);
    absT[i3] = ox - (px + qw * tx + qy * tz - qz * ty) * scale;
    absT[i3 + 1] = oy - (py + qw * ty + qz * tx - qx * tz) * scale;
    absT[i3 + 2] = oz - (pz + qw * tz + qx * ty - qy * tx) * scale;
    writeMatrix(
      out,
      offset,
      root,
      qx,
      qy,
      qz,
      qw,
      scale * rootScale,
      absT[i3]! * rootScale,
      absT[i3 + 1]! * rootScale,
      absT[i3 + 2]! * rootScale,
    );
  }

  /** Where a bone has carried a point of the body, in body space; valid after `solve`. */
  point(bone: number, x: number, y: number, z: number, out: number[] = [0, 0, 0]) {
    const { absQ, absT } = this;
    const i = bone * 4;
    const qx = absQ[i]!;
    const qy = absQ[i + 1]!;
    const qz = absQ[i + 2]!;
    const qw = absQ[i + 3]!;
    const scale = this.absS[bone]!;
    const tx = 2 * (qy * z - qz * y);
    const ty = 2 * (qz * x - qx * z);
    const tz = 2 * (qx * y - qy * x);
    out[0] = (x + qw * tx + qy * tz - qz * ty) * scale + absT[bone * 3]!;
    out[1] = (y + qw * ty + qz * tx - qx * tz) * scale + absT[bone * 3 + 1]!;
    out[2] = (z + qw * tz + qx * ty - qy * tx) * scale + absT[bone * 3 + 2]!;
    return out;
  }
}
