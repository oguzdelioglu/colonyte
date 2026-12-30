// Orijinal pose(t): 2,4 saniyelik asılı kalma döngüsü. Açılış sahnesinde aynen, oyunda ise temel katman olarak kullanılır.
import { eulerMat, qEuler, TAU, V3 } from '../engine/math.ts';
import { BONE, legBone, type Pose } from './rig.ts';

export const LOOP = 2.4,
  BEATS = 13;
const s = Math.sin;
const c = Math.cos;
/** Gövdenin salınımı: [x,y,z, rx,ry,rz] */
export function hoverRoot(t: number): [number, number, number, number, number, number] {
  const a = (TAU * t) / LOOP;
  return [
    0.03 * s(a) + 0.012 * s(2 * a + 1),
    0.055 * s(a + 0.6) + 0.018 * s(3 * a),
    0.03 * c(a),
    0.035 * s(a + 2),
    0.05 * s(a + 0.4) + 0.02,
    -0.27 + 0.025 * s(a + 1.3) + 0.008 * s(2 * a),
  ];
}
export function hoverBones(t: number, p: Pose) {
  const a = (TAU * t) / LOOP;
  p.rot(BONE.abd, qEuler(0, 0, -0.05 + 0.03 * s(a + 0.2) + 0.012 * s(2 * a)));
  p.rot(BONE.head, qEuler(0.02 * s(a + 3), 0.05 * s(a + 1), 0.22 + 0.03 * s(a + 4)));
  [BONE.antL, BONE.antR].forEach((b, i) => {
    p.rot(b, qEuler(0.05 * s(2 * a + i), 0.06 * s(a + i * 2), 0.07 * s(2 * a + i * 1.7)));
    p.rot(b + 1, qEuler(0, 0, 0.08 * s(3 * a + i * 2)));
  });
  for (let i = 0; i < 6; i++)
    p.rot(legBone(i, 0), qEuler(0.03 * s(a + i), 0, 0.045 * s(a + i * 1.1) + 0.015 * s(2 * a + i)));
}
export const hoverPhase = (t: number) => (TAU * BEATS * t) / LOOP;
export function hoverMatrix(t: number, cam: V3) {
  const r = hoverRoot(t);
  return eulerMat(r[3], r[4], r[5], new V3(r[0] - cam.x, r[1] - cam.y, r[2] - cam.z));
}
