import { Act } from '../../../../../shared/actions.ts';
import { clamp } from '../../../../../shared/rng.ts';
import { BEETLE_LEGS, BeetleBone } from '../../critter-mesh/beetle.ts';
import { combine, type Poser, pitchBy, yawBy } from '../poser.ts';

/** Larger than in nature, so that it is easy to find; lifted so that its feet still touch the comb. */
const SCALE = 1.5;
const LIFT = 0.07;
/** Between the jaws of a bee it kicks as if it were running at this speed, in cm per second. */
const KICKING = 5;

export function poseBeetle(p: Poser) {
  const { beast, state } = p;
  const isBreathless = state.act === Act.shiver;
  const pace = state.act === Act.struggle ? KICKING : p.speed;
  beast.gait += p.dt * pace * 5.2;
  const panting = isBreathless ? p.swing(24) : 0;
  const root = p.stand(SCALE, 1.5, LIFT + 0.025 * panting);
  const body = p.bone(BeetleBone.body, root, pitchBy(0.06 * panting));
  p.bone(BeetleBone.head, body, combine(pitchBy(isBreathless ? -0.25 : 0), yawBy(0.2 * p.swing(3.1))));
  p.walk(body, BEETLE_LEGS, BeetleBone.firstLeg, {
    footHeight: -0.17,
    // out of breath it lies flat, with its legs far apart
    reach: isBreathless ? 0.9 : 0.72,
    kneeAngle: isBreathless ? 0.4 : 0.75,
    walking: clamp(pace / 2),
    isDead: false,
    stride: 0.2,
    // two sets of three legs take turns
    phase: (leg, side) => beast.gait + ((leg + (side < 0 ? 1 : 0)) % 2) * Math.PI,
  });
}
