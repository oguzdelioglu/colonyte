import { Act } from '../../../../../shared/actions.ts';
import { clamp, smoothStep } from '../../../../../shared/rng.ts';
import { SIDES } from '../../critter-mesh/helpers.ts';
import { LizardBone } from '../../critter-mesh/lizard.ts';
import type { BoneMatrices } from '../matrix.ts';
import { combine, type Poser, pitchBy, rollBy, yawBy } from '../poser.ts';

const SCALE = 1.06;
const RADIUS = 12;
const TAIL_BONES = 4;

/** Body in the air, turned into the direction of the leap. */
function placeLeaping(p: Poser) {
  const { x, y, z, hx, hz, vy } = p.state;
  const pitch = clamp(vy / 80, -0.7, 0.8);
  const forward = [hx * Math.cos(pitch), Math.sin(pitch), hz * Math.cos(pitch)];
  const up = [-hx * Math.sin(pitch), Math.cos(pitch), -hz * Math.sin(pitch)];
  p.setPlace(x, y, z, RADIUS);
  return p.placeBody(x, y, z, forward, up, SCALE);
}

export function poseLizard(p: Poser) {
  const { beast, state } = p;
  const speed = Math.hypot(state.vx, state.vz);
  const walking = clamp(speed / 16);
  const isLeaping = state.act === Act.bite && Math.abs(state.vy) > 6;
  const guard = p.updateGuard(7);
  const strike = p.strike(0.5);
  beast.gait += p.dt * Math.min(speed, 42) * 0.62;
  const { gait } = beast;
  const root = isLeaping ? placeLeaping(p) : p.stand(SCALE, RADIUS);

  // the whole body bends like an S while walking
  const bend = 0.2 * walking;
  const breath = 1 + 0.012 * p.swing(3.1);
  const chestPitch = 0.07 * guard + 0.03 * p.swing(0.7) * (1 - walking);
  const chest = p.bone(LizardBone.chest, root, combine(yawBy(bend * Math.sin(gait)), pitchBy(chestPitch)), breath);
  const hipTurn = combine(yawBy(-2 * bend * Math.sin(gait + 0.4)), pitchBy(-0.05 * guard));
  const hip = p.bone(LizardBone.hip, chest, hipTurn);

  // at rest it looks around now and then
  const lookTime = smoothStep(0.3, 0.8, Math.sin(p.time * 0.27 + beast.seed * 2));
  const look = 0.4 * p.swing(0.45) * lookTime * (1 - guard) * (1 - walking);
  const headPitch = 0.16 + 0.12 * guard - 0.16 * strike;
  const head = p.bone(LizardBone.head, chest, combine(yawBy(-bend * Math.sin(gait) + look), pitchBy(headPitch)));
  p.bone(LizardBone.jaw, head, pitchBy(-0.62 * strike - 0.04 * (1 + Math.sin(p.time * 3.1))));

  poseTail(p, hip, bend, guard);
  poseLegs(p, chest, hip, walking, isLeaping);
}

/** The tail follows the bend of the body; on guard its tip whips. */
function poseTail(p: Poser, hip: BoneMatrices, bend: number, guard: number) {
  const { gait, seed } = p.beast;
  let parent = hip;
  for (let i = 0; i < TAIL_BONES; i++) {
    const isTip = i === TAIL_BONES - 1;
    const whip = isTip ? 0.12 + 0.35 * guard : 0.06;
    const whipSpeed = guard > 0.3 ? 11 : 1.1;
    const yaw = -bend * 1.1 * Math.sin(gait - 0.9 * (i + 1)) + whip * Math.sin(p.time * whipSpeed - i * 0.9 + seed);
    parent = p.bone(LizardBone.tail + i, parent, combine(yawBy(yaw), pitchBy(i === 0 ? 0.03 : 0)));
  }
}

/** Diagonal pairs of legs move together. */
function poseLegs(p: Poser, chest: BoneMatrices, hip: BoneMatrices, walking: number, isLeaping: boolean) {
  SIDES.forEach((side, index) => {
    const swingAt = (phase: number) => side * (0.55 * walking * Math.cos(phase)) + (isLeaping ? side * 0.8 : 0);
    const raiseAt = (phase: number) => -side * 0.32 * walking * Math.max(0, Math.sin(phase));
    const frontPhase = p.beast.gait + (index ? Math.PI : 0);
    const hindPhase = frontPhase + Math.PI;
    const upperArm = p.bone(
      LizardBone.upperArm + index,
      chest,
      combine(yawBy(swingAt(frontPhase)), rollBy(raiseAt(frontPhase))),
    );
    p.bone(LizardBone.forefoot + index, upperArm, yawBy(-swingAt(frontPhase) * 0.6));
    const thigh = p.bone(
      LizardBone.thigh + index,
      hip,
      combine(yawBy(swingAt(hindPhase) * 1.1), rollBy(raiseAt(hindPhase))),
    );
    p.bone(LizardBone.hindFoot + index, thigh, yawBy(-swingAt(hindPhase) * 0.7));
  });
}
