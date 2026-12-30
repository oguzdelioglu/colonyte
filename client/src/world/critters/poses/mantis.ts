import { Mode } from '../../../../../shared/actions.ts';
import { clamp, lerp } from '../../../../../shared/rng.ts';
import { MANTIS_ARMS, MANTIS_LEGS, MantisBone } from '../../critter-mesh/mantis.ts';
import type { Leg, Point } from '../../critter-mesh/types.ts';
import type { BoneMatrices } from '../matrix.ts';
import { combine, type Poser, pitchBy, rollBy, yawBy } from '../poser.ts';

const SCALE = 1.45;

/** Second axis of the arm segments: they bend up and down. */
const ARM_UP: Point = [0, 0.02, 1];

/** Value between at ease, on guard and striking. */
const blend = (atEase: number, onGuard: number, striking: number, guard: number, strike: number) =>
  lerp(lerp(atEase, onGuard, guard), striking, strike);

export function poseMantis(p: Poser) {
  const { beast, isDead } = p;
  const isFlying = p.state.mode === Mode.fly;
  const guard = p.updateGuard(6);
  const strike = p.strike(0.34);
  const sway = p.swing(1.5) * (1 - strike) * (0.05 + 0.05 * guard);
  beast.gait += p.dt * p.speed * 1.5;
  const root = p.stand(SCALE, 6, isFlying ? 0.8 : 0.05 * p.swing(1.5));
  const chestPitch = 0.1 + 0.14 * guard - 0.12 * strike;
  const chest = p.bone(MantisBone.chest, root, combine(pitchBy(chestPitch), rollBy(sway)));
  p.bone(MantisBone.abdomen, chest, pitchBy(-0.12 + 0.2 * guard + 0.03 * p.swing(2.1)));
  p.walk(chest, MANTIS_LEGS, MantisBone.firstLeg, {
    footHeight: isFlying ? -0.5 : -1.1,
    reach: isFlying ? 0.45 : 0.74,
    kneeAngle: 0.75,
    walking: clamp(p.speed / 4) * (isFlying ? 0 : 1),
    isDead,
    stride: 0.16,
    phase: (leg, side) => beast.gait + (leg % 2) * Math.PI + (side > 0 ? 0 : Math.PI),
  });
  const neckPitch = isDead ? 0.1 : lerp(0.66, 0.5, strike) + 0.2 * guard * (1 - strike);
  const neck = p.bone(MantisBone.neck, chest, combine(pitchBy(neckPitch), yawBy(sway * 1.4)));
  const headTilt = 0.35 * p.swing(0.6) * (1 - guard);
  p.bone(MantisBone.head, neck, combine(pitchBy(-neckPitch * 0.75 - 0.25), rollBy(headTilt)));
  MANTIS_ARMS.forEach((arm, index) => {
    poseArm(p, neck, arm, index, guard, strike);
  });
  poseWings(p, chest, isFlying, guard, strike);
}

/** Folded at ease, spread on guard, stretched forwards in the strike. */
function poseArm(p: Poser, neck: BoneMatrices, arm: Leg, index: number, guard: number, strike: number) {
  const side = index ? -1 : 1;
  const spread = blend(0.12, 0.85, 0.16, guard, strike);
  const outX = Math.cos(spread);
  const outZ = Math.sin(spread) * side;
  const angles = [
    blend(-1.05, 0.5, -0.15, guard, strike),
    blend(1.05, 1.45, -0.3, guard, strike),
    blend(3.95, 3.3, -0.45, guard, strike),
  ];
  let start = arm.hip;
  angles.forEach((angle, segment) => {
    const length = arm.len[segment]!;
    const end: Point = [
      start[0] + Math.cos(angle) * length * outX,
      start[1] + Math.sin(angle) * length,
      start[2] + Math.cos(angle) * length * outZ,
    ];
    p.rod(MantisBone.firstArm + index * 3 + segment, neck, start, end, ARM_UP);
    start = end;
  });
}

/** On guard it threatens with open wings. */
function poseWings(p: Poser, chest: BoneMatrices, isFlying: boolean, guard: number, strike: number) {
  const open = isFlying ? 1 : clamp(guard * 1.15 - 0.15) * (1 - 0.6 * strike);
  const flap = isFlying ? p.swing(58) * 0.75 : 0.06 * Math.sin(p.time * 24) * open;
  const lift = 0.55 * open + flap;
  p.bone(MantisBone.rightWing, chest, combine(rollBy(-lift), yawBy(1.2 * open)));
  p.bone(MantisBone.leftWing, chest, combine(rollBy(lift), yawBy(-1.2 * open)));
}
