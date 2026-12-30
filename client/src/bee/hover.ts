// The original pose of the bee scene: a hovering loop of 2.4 seconds. The start screen shows it unchanged,
// in the game it is the base layer of the flight.
import { eulerMat, qEuler, TAU, V3 } from '../engine/math.ts';
import { BONE, LEGS, legBone, type Pose } from './rig.ts';

/** Length of the loop in seconds. */
export const LOOP = 2.4;
/** Beats of the wings within the loop. */
export const BEATS = 13;

const { sin, cos } = Math;
const loopAngle = (t: number) => (TAU * t) / LOOP;

/** Movement of the body: [x, y, z, angle x, angle y, angle z]. */
export function hoverRoot(t: number): [number, number, number, number, number, number] {
  const a = loopAngle(t);
  return [
    0.03 * sin(a) + 0.012 * sin(2 * a + 1),
    0.055 * sin(a + 0.6) + 0.018 * sin(3 * a),
    0.03 * cos(a),
    0.035 * sin(a + 2),
    0.05 * sin(a + 0.4) + 0.02,
    -0.27 + 0.025 * sin(a + 1.3) + 0.008 * sin(2 * a),
  ];
}

/** Movement of abdomen, head, antennae and legs. */
export function hoverBones(t: number, pose: Pose) {
  const a = loopAngle(t);
  pose.rot(BONE.abdomen, qEuler(0, 0, -0.05 + 0.03 * sin(a + 0.2) + 0.012 * sin(2 * a)));
  pose.rot(BONE.head, qEuler(0.02 * sin(a + 3), 0.05 * sin(a + 1), 0.22 + 0.03 * sin(a + 4)));
  [BONE.antL, BONE.antR].forEach((antenna, i) => {
    pose.rot(antenna, qEuler(0.05 * sin(2 * a + i), 0.06 * sin(a + i * 2), 0.07 * sin(2 * a + i * 1.7)));
    pose.rot(antenna + 1, qEuler(0, 0, 0.08 * sin(3 * a + i * 2)));
  });
  for (let leg = 0; leg < LEGS; leg++)
    pose.rot(legBone(leg, 0), qEuler(0.03 * sin(a + leg), 0, 0.045 * sin(a + leg * 1.1) + 0.015 * sin(2 * a + leg)));
}

/** Phase of the wing beat. */
export const hoverPhase = (t: number) => (TAU * BEATS * t) / LOOP;

/** Matrix of the body relative to the camera. */
export function hoverMatrix(t: number, cam: V3) {
  const [x, y, z, angleX, angleY, angleZ] = hoverRoot(t);
  return eulerMat(angleX, angleY, angleZ, new V3(x - cam.x, y - cam.y, z - cam.z));
}
