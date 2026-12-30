// Bones of abdomen, sting, head, mouthparts and pollen baskets.
import { clamp, damp, qEuler, TAU } from '../../engine/math.ts';
import { ABDOMEN_RINGS, BONE, type Pose } from '../rig.ts';
import { Ch } from './channels.ts';
import { type Moment, wobble } from './moment.ts';
import type { Posture } from './posture.ts';
import { type RootPose, WAGGLE_HZ } from './root.ts';

/** The abdomen swings after the body. */
export class Abdomen {
  private lagYaw = 0;
  private lagPitch = 0;

  update(pose: Pose, m: Moment, p: Posture, c: Float32Array, root: RootPose) {
    const { motion, time } = m;
    const share = damp(10, m.dt);
    this.lagYaw += (clamp(-motion.yawRate * 0.055, -0.3, 0.3) - this.lagYaw) * share;
    const wantedPitch = clamp(motion.accelerationUp / 1500, -0.16, 0.16) + clamp(motion.thrust * 0.1, -0.1, 0.1);
    this.lagPitch += (wantedPitch - this.lagPitch) * share;
    const { lagYaw, lagPitch } = this;

    const breath = Math.sin(time * TAU * p.pumpHz) * p.pump;
    const yaw = c[Ch.abdY]! + lagYaw * 0.5 + root.waggleSwing * 0.12;
    const pitch = c[Ch.abdP]! - (m.flying ? 0 : 0.02) + lagPitch + root.hover * 0.03 * Math.sin(time * 2.6 + 0.2);
    pose.rot(BONE.abdomen, qEuler(0, yaw, pitch));
    for (let ring = 1; ring < ABDOMEN_RINGS; ring++) {
      const waggle = p.waggle * 0.085 * Math.sin(time * TAU * WAGGLE_HZ - ring * 0.5);
      pose.rot(BONE.abdomen + ring, qEuler(0, lagYaw * 0.16 + waggle, c[Ch.abdC]! + lagPitch * 0.12));
      pose.move(BONE.abdomen + ring, breath * 0.0065 + c[Ch.abdX]! * 0.01, 0, 0);
    }
    pose.move(BONE.sting, c[Ch.sting]! * 0.2, -c[Ch.sting]! * 0.07, 0);
  }
}

/** The head keeps the gaze steady: it takes back a part of the tilt of the body. */
export function poseHead(pose: Pose, m: Moment, c: Float32Array, root: RootPose) {
  const { time, flying } = m;
  const roll = -root.roll * (flying ? 0.55 : 0.15) + c[Ch.headR]! + 0.03 * wobble(time * 0.7, 4);
  const yaw = c[Ch.headY]! + 0.07 * wobble(time * 0.8, 1) * (1 + root.stepping);
  const pitch = 0.05 + (flying ? -root.pitch * 0.62 : 0) + c[Ch.headP]! + 0.03 * wobble(time * 0.9, 2);
  pose.rot(BONE.head, qEuler(roll, yaw, pitch));
}

export function poseMouth(pose: Pose, time: number, c: Float32Array) {
  pose.rot(BONE.mandL, qEuler(-0.42 * c[Ch.mand]!, 0, 0));
  pose.rot(BONE.mandR, qEuler(0.42 * c[Ch.mand]!, 0, 0));
  const stretched = c[Ch.prob]!;
  const lick = stretched * 0.09 * Math.sin(time * 15);
  pose.rot(BONE.proboscis, qEuler(0, 0, -0.5 * stretched));
  pose.rot(BONE.proboscis + 1, qEuler(0, 0, -0.72 * stretched + lick));
  pose.rot(BONE.proboscis + 2, qEuler(0, 0, -0.5 * stretched - lick));
  pose.move(BONE.proboscis, 0, -0.06 * stretched, 0);
}

/** The scale of the baskets shows the load of pollen; empty ones almost disappear. */
export function poseBaskets(pose: Pose, pollen: number) {
  const scale = pollen > 0.01 ? 0.35 + 0.95 * Math.cbrt(clamp(pollen)) : 0.001;
  pose.s[BONE.pollenL] = scale;
  pose.s[BONE.pollenR] = scale;
}
