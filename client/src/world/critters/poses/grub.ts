import { clamp } from '../../../../../shared/rng.ts';
import { GRUB_BONE_COUNT, GrubBone } from '../../critter-mesh/grub.ts';
import type { Point } from '../../critter-mesh/types.ts';
import { combine, type Poser, pitchBy, yawBy } from '../poser.ts';

/** Larger than in nature, so that it is easy to find; lifted so that it still lies on the ground. */
const SCALE = 1.6;
const LIFT = 0.3;

/** A wave runs through the body from the tail to the head. */
export function poseGrub(p: Poser) {
  const { beast, speed } = p;
  const walking = clamp(speed / 0.4);
  beast.gait += p.dt * (1.2 + speed * 5);
  let parent = p.stand(SCALE, 2.4 * SCALE, LIFT);
  for (let i = 0; i < GRUB_BONE_COUNT; i++) {
    const wave = Math.sin(beast.gait - i * 1.15);
    const pitch = (i === GrubBone.head ? 0.18 : 0.24) * wave * walking + 0.03 * Math.sin(p.time * 1.7 + i + beast.seed);
    const yaw = 0.09 * Math.sin(p.time * 0.8 + i * 0.7 + beast.seed);
    const lift: Point | null = i === GrubBone.tail ? [0, 0.05 * walking * Math.max(0, wave), 0] : null;
    const swelling = 1 + 0.03 * Math.sin(beast.gait - i);
    parent = p.bone(i, parent, combine(pitchBy(pitch), yawBy(yaw)), swelling, lift);
  }
}
