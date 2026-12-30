import { Act } from '../../../../../shared/actions.ts';
import { clamp } from '../../../../../shared/rng.ts';
import { SPIDER_LEGS, SpiderBone } from '../../critter-mesh/spider.ts';
import { combine, type Poser, pitchBy, rollBy, yawBy } from '../poser.ts';

const SCALE = 1.18;

export function poseSpider(p: Poser) {
  const { beast, state } = p;
  const onGuard = state.act === Act.guard;
  const root = p.stand(SCALE, 2.6, 0.3 + (onGuard ? 0.1 : 0) + 0.015 * p.swing(1.7));
  beast.gait += p.dt * p.speed * 2.4;
  const chest = p.bone(SpiderBone.chest, root, pitchBy(onGuard ? 0.16 : 0));
  p.bone(SpiderBone.abdomen, chest, combine(pitchBy(0.05 * p.swing(1.1)), yawBy(0.05 * Math.sin(p.time * 0.7))));
  p.walk(chest, SPIDER_LEGS, SpiderBone.firstLeg, {
    footHeight: -0.26,
    reach: 0.7,
    kneeAngle: 0.95,
    walking: clamp(p.speed / 1.2),
    isDead: p.isDown,
    stride: 0.13,
    phase: (leg, side) => beast.gait + (leg % 2) * Math.PI + (side > 0 ? 0 : Math.PI / 2),
    // on guard it lifts its front legs
    raise: (leg) => (leg % 4 === 0 && onGuard ? 0.75 + 0.12 * Math.sin(p.time * 7 + leg) : 0),
  });
  const biting = state.act === Act.bite;
  const fangAngle = biting ? 0.35 + 0.35 * Math.sin(p.time * 22) : 0.05;
  p.bone(SpiderBone.rightFang, chest, rollBy(fangAngle));
  p.bone(SpiderBone.leftFang, chest, rollBy(-fangAngle));
}
