import { Act } from '../../../../../shared/actions.ts';
import { clamp } from '../../../../../shared/rng.ts';
import { MothBone } from '../../critter-mesh/moth.ts';
import { combine, type Poser, pitchBy, rollBy, yawBy } from '../poser.ts';

const SCALE = 1.15;

export function poseMoth(p: Poser) {
  const isEating = p.state.act === Act.clean;
  const { speed } = p;
  const root = p.stand(SCALE, 2, 0.02 * p.swing(14) * (speed > 0.5 ? 1 : 0));
  const wingAngle = 0.03 + 0.1 * clamp(speed / 5) + (isEating ? 0.05 : 0);
  const body = p.bone(
    MothBone.body,
    root,
    combine(yawBy(0.07 * p.swing(isEating ? 17 : 9)), pitchBy(isEating ? -0.12 : 0)),
  );
  const flutter = wingAngle * (1 + p.swing(31));
  p.bone(MothBone.rightWing, body, combine(rollBy(-flutter), yawBy(wingAngle)));
  p.bone(MothBone.leftWing, body, combine(rollBy(flutter), yawBy(-wingAngle)));
}
