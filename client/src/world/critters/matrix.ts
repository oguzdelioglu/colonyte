// Matrices of the bones: 3 rows with 4 numbers each, as the vertex shader reads them.
import type { Quat } from '../../engine/math.ts';
import type { Point } from '../critter-mesh/types.ts';

/** Most bones of an animal. */
export const MAX_BONES = 28;

/** Numbers per bone. */
export const BONE_FLOATS = 12;

/** One or several matrices, one after the other. */
export type BoneMatrices = Float32Array;

export const IDENTITY: Quat = [0, 0, 0, 1];

/** The matrix of one bone, as a view into the matrices of the animal. */
export const boneMatrix = (matrices: BoneMatrices, bone: number): BoneMatrices =>
  matrices.subarray(bone * BONE_FLOATS, bone * BONE_FLOATS + BONE_FLOATS);

const rotation = new Float64Array(9);

function setRotation([x, y, z, w]: Quat) {
  rotation[0] = 1 - 2 * (y * y + z * z);
  rotation[1] = 2 * (x * y - w * z);
  rotation[2] = 2 * (x * z + w * y);
  rotation[3] = 2 * (x * y + w * z);
  rotation[4] = 1 - 2 * (x * x + z * z);
  rotation[5] = 2 * (y * z - w * x);
  rotation[6] = 2 * (x * z - w * y);
  rotation[7] = 2 * (y * z + w * x);
  rotation[8] = 1 - 2 * (x * x + y * y);
}

/** One coordinate of the place to which a bone moves the origin. */
function shiftedOrigin(axis: number, pivot: ArrayLike<number>, scale: number, shift: ArrayLike<number> | null) {
  const row = axis * 3;
  const turnedPivot = rotation[row]! * pivot[0]! + rotation[row + 1]! * pivot[1]! + rotation[row + 2]! * pivot[2]!;
  return pivot[axis]! + (shift ? shift[axis]! : 0) - scale * turnedPivot;
}

/** Writes the matrix of a bone that turns and scales around its pivot and then moves by `shift`. */
export function setBone(
  out: BoneMatrices,
  parent: BoneMatrices,
  pivot: ArrayLike<number>,
  turn: Quat,
  scale: number,
  shift: ArrayLike<number> | null,
) {
  setRotation(turn);
  const x = shiftedOrigin(0, pivot, scale, shift);
  const y = shiftedOrigin(1, pivot, scale, shift);
  const z = shiftedOrigin(2, pivot, scale, shift);
  for (let row = 0; row < 3; row++) {
    const a = parent[row * 4]!;
    const b = parent[row * 4 + 1]!;
    const c = parent[row * 4 + 2]!;
    const offset = row * 4;
    for (let column = 0; column < 3; column++)
      out[offset + column] = (a * rotation[column]! + b * rotation[3 + column]! + c * rotation[6 + column]!) * scale;
    out[offset + 3] = a * x + b * y + c * z + parent[row * 4 + 3]!;
  }
}

/**
 * Writes the matrix of a rod from `from` to `to`: its x axis runs along the rod, its y axis is as close to `up` as
 * possible. lengthScale: scale along the rod, thickness: across it.
 */
export function setRod(
  out: BoneMatrices,
  from: ArrayLike<number>,
  to: ArrayLike<number>,
  up: Point,
  lengthScale = 1,
  thickness = 1,
) {
  let x = to[0]! - from[0]!;
  let y = to[1]! - from[1]!;
  let z = to[2]! - from[2]!;
  const length = Math.hypot(x, y, z) || 1;
  x /= length;
  y /= length;
  z /= length;
  let sideX = y * up[2] - z * up[1];
  let sideY = z * up[0] - x * up[2];
  let sideZ = x * up[1] - y * up[0];
  const sideLength = Math.hypot(sideX, sideY, sideZ) || 1;
  sideX /= sideLength;
  sideY /= sideLength;
  sideZ /= sideLength;
  const upX = sideY * z - sideZ * y;
  const upY = sideZ * x - sideX * z;
  const upZ = sideX * y - sideY * x;
  out[0] = x * lengthScale;
  out[1] = upX * thickness;
  out[2] = sideX * thickness;
  out[3] = from[0]!;
  out[4] = y * lengthScale;
  out[5] = upY * thickness;
  out[6] = sideY * thickness;
  out[7] = from[1]!;
  out[8] = z * lengthScale;
  out[9] = upZ * thickness;
  out[10] = sideZ * thickness;
  out[11] = from[2]!;
}

/** out = a · b */
export function setProduct(out: BoneMatrices, a: BoneMatrices, b: BoneMatrices) {
  for (let row = 0; row < 3; row++) {
    const x = a[row * 4]!;
    const y = a[row * 4 + 1]!;
    const z = a[row * 4 + 2]!;
    for (let column = 0; column < 4; column++) {
      const translation = column === 3 ? a[row * 4 + 3]! : 0;
      out[row * 4 + column] = x * b[column]! + y * b[4 + column]! + z * b[8 + column]! + translation;
    }
  }
}
