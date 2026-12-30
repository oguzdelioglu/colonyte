// Antennae on springs: the acceleration of the head throws them back, and while walking they feel the ground.
import { qEuler, smooth } from '../../engine/math.ts';
import { BONE, type Pose } from '../rig.ts';
import { Ch } from './channels.ts';
import { type Moment, wobble } from './moment.ts';
import type { Posture } from './posture.ts';

const STIFFNESS = 520;
const DAMPING = 24;
/** Per antenna: elevation, spread and bend, then their velocities. */
const STATE_SIZE = 6;
const VELOCITY = 3;

export class Antennae {
  private state = new Float32Array(2 * STATE_SIZE);

  update(pose: Pose, m: Moment, p: Posture, c: Float32Array) {
    const { time, motion, dt } = m;
    const { state } = this;
    const activity = p.antennaActivity;
    const tap = activity * 0.2;
    for (let k = 0; k < 2; k++) {
      const side = k ? -1 : 1;
      const offset = k * STATE_SIZE;
      const variant = k * 7;
      // One after the other is pulled through the front leg for cleaning.
      const pulled = p.cleanAntennae * smooth(0.1, 0.5, Math.sin(time * 2.6 + k * Math.PI));
      const elevation = c[Ch.antE]! + tap * wobble(time * (1.3 + activity * 0.9), variant + 1) + 0.7 * pulled;
      const spread =
        c[Ch.antS]! + 0.08 + tap * 0.9 * wobble(time * (1.1 + activity * 0.7), variant + 3) - 0.15 * pulled;
      const bend =
        c[Ch.antC]! + tap * 1.3 * wobble(time * (1.9 + activity), variant + 5) + 0.35 * pulled + 0.1 * motion.pace;
      this.spring(offset, elevation + -motion.thrust * 0.5, dt);
      this.spring(offset + 1, spread, dt);
      this.spring(offset + 2, bend + -motion.thrust * 0.7, dt);

      const bone = k ? BONE.antR : BONE.antL;
      const sideways = side * state[offset + 1]!;
      pose.rot(bone, qEuler(0, sideways, state[offset]!));
      pose.rot(bone + 1, qEuler(0, sideways * 0.5, state[offset + 2]! * 0.6));
      pose.rot(bone + 2, qEuler(0, sideways * 0.3, state[offset + 2]! * 0.75));
    }
  }

  private spring(i: number, target: number, dt: number) {
    const { state } = this;
    state[i + VELOCITY]! += ((target - state[i]!) * STIFFNESS - state[i + VELOCITY]! * DAMPING) * dt;
    state[i]! += state[i + VELOCITY]! * dt;
  }
}
