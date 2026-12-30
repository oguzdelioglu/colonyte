import { clamp, lerp } from '../../../../../shared/rng.ts';
import { CRAB_LEGS } from '../../critter-mesh/crab.ts';
import { SpiderBone } from '../../critter-mesh/spider.ts';
import type { Point } from '../../critter-mesh/types.ts';
import { type Poser, pitchBy, rollBy } from '../poser.ts';

const SCALE = 1.25;

const RIGHT_FANG_PIVOT: Point = [0.4, -0.02, 0.05];
const LEFT_FANG_PIVOT: Point = [0.4, -0.02, -0.05];

/** The two long pairs in front grab the prey. */
const isGrabbingLeg = (leg: number) => leg % 4 < 2;

export function poseCrab(p: Poser) {
  const { beast, isDead } = p;
  const guard = p.updateGuard(6);
  const strike = p.strike(0.28);
  beast.gait += p.dt * p.speed * 3;
  const root = p.stand(SCALE, 2.2, 0.02 * p.swing(1.7));
  const lunge: Point = [0.35 * strike, 0.12 * strike, 0];
  const chest = p.bone(SpiderBone.chest, root, pitchBy(0.2 * guard - 0.1 * strike), 1, lunge);
  p.bone(SpiderBone.abdomen, chest, pitchBy(0.04 * p.swing(1.1) - 0.12 * guard));
  // the arms open on guard and close around the prey
  const armSpread = lerp(lerp(1, 1.25, guard), 0.3, strike);
  p.walk(chest, CRAB_LEGS, SpiderBone.firstLeg, {
    footHeight: -0.24,
    reach: 0.8,
    kneeAngle: 0.55,
    walking: clamp(p.speed / 1.2),
    isDead,
    stride: 0.12,
    phase: (leg, side) => beast.gait + (leg % 2) * Math.PI + (side > 0 ? 0 : Math.PI / 2),
    raise: (leg) => {
      if (!isGrabbingLeg(leg) || isDead) return 0;
      return 0.12 + 0.62 * guard * (1 - strike) + 0.05 * Math.sin(p.time * 5 + leg) * guard;
    },
    aim: (leg, direction) => (isGrabbingLeg(leg) ? direction * armSpread : direction),
  });
  const fangAngle = 0.05 + 0.5 * strike;
  p.bone(SpiderBone.rightFang, chest, rollBy(fangAngle), 1, null, RIGHT_FANG_PIVOT);
  p.bone(SpiderBone.leftFang, chest, rollBy(-fangAngle), 1, null, LEFT_FANG_PIVOT);
}
