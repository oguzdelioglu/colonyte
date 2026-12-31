import { Act } from '../../../../../shared/actions.ts';
import { clamp } from '../../../../../shared/rng.ts';
import { ANT_LEGS, AntBone } from '../../critter-mesh/ant.ts';
import { IDENTITY } from '../matrix.ts';
import { combine, type Poser, pitchBy, yawBy } from '../poser.ts';

/** Larger than in nature, so that it is easy to find; lifted so that its feet still touch the ground. */
const SCALE = 1.5;
const LIFT = 0.12;

export function poseAnt(p: Poser) {
  const { beast } = p;
  const guard = p.updateGuard(12);
  const strike = p.strike(0.3);
  beast.gait += p.dt * p.speed * 5.2;
  const root = p.stand(SCALE, 2.7, LIFT);
  const chest = p.bone(AntBone.chest, root, pitchBy(0.16 * guard));
  p.bone(AntBone.abdomen, chest, pitchBy(-0.35 * guard + 0.05 * p.swing(2)));
  const headTurn = combine(pitchBy(0.2 * guard - 0.3 * strike), yawBy(0.2 * p.swing(3.3) * (1 - guard)));
  const head = p.bone(AntBone.head, chest, headTurn);
  p.walk(chest, ANT_LEGS, AntBone.firstLeg, {
    footHeight: -0.19,
    reach: 0.72,
    kneeAngle: 0.85,
    walking: clamp(p.speed / 2),
    isDead: p.isDead,
    stride: 0.17,
    // two sets of three legs take turns
    phase: (leg, side) => beast.gait + ((leg + (side < 0 ? 1 : 0)) % 2) * Math.PI,
  });
  const jawAngle = 0.12 + 0.55 * guard * (1 - strike);
  p.bone(AntBone.rightJaw, head, yawBy(-jawAngle));
  p.bone(AntBone.leftJaw, head, yawBy(jawAngle));
  if (p.state.act === Act.carry) p.bone(AntBone.drop, head, IDENTITY, 1 + 0.06 * Math.sin(p.time * 9));
  else p.hideBones(AntBone.drop, 1);
}
