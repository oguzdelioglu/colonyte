import { Act, Mode } from '../../../../../shared/actions.ts';
import { clamp, TAU } from '../../../../../shared/rng.ts';
import { MothBone } from '../../critter-mesh/moth.ts';
import { combine, type Poser, pitchBy, rollBy, yawBy } from '../poser.ts';

const SCALE = 1.15;
const RADIUS = 2;
/** Wing beats per second in the air, as they are drawn. */
const BEAT_RATE = 14;
/** In the air the fore wings are spread to the sides and lie flat, and beat by this angle up and down (radians). */
const SPREAD = 1.2;
const FLAT = 0.5;
const SWEEP = 0.75;
/** The hind wings follow a little later, and not so far (radians, share). */
const HIND = { lag: 0.5, sweep: 0.85 } as const;

export function poseMoth(p: Poser) {
  if (p.state.mode === Mode.fly) poseInTheAir(p);
  else poseOnFoot(p);
}

function poseInTheAir(p: Poser) {
  const { beast, dt } = p;
  beast.wingPhase += dt * TAU * BEAT_RATE;
  const beat = Math.sin(beast.wingPhase);
  const body = p.bone(
    MothBone.body,
    p.flyLevel(SCALE, RADIUS, { lift: -0.12 * Math.cos(beast.wingPhase), pitch: 0.3, lean: 0.2 }),
  );
  const angle = 0.14 + SWEEP * beat;
  p.bone(MothBone.rightWing, body, combine(combine(rollBy(-angle), yawBy(SPREAD)), rollBy(-FLAT)));
  p.bone(MothBone.leftWing, body, combine(combine(rollBy(angle), yawBy(-SPREAD)), rollBy(FLAT)));
  const hindAngle = 0.04 + SWEEP * HIND.sweep * Math.sin(beast.wingPhase - HIND.lag);
  p.bone(MothBone.rightHind, body, rollBy(-hindAngle));
  p.bone(MothBone.leftHind, body, rollBy(hindAngle));
}

/** On the comb the wings close like a roof. */
function poseOnFoot(p: Poser) {
  const isEating = p.state.act === Act.clean;
  const { speed } = p;
  const root = p.stand(SCALE, RADIUS, 0.02 * p.swing(14) * (speed > 0.5 ? 1 : 0));
  const wingAngle = 0.03 + 0.1 * clamp(speed / 5) + (isEating ? 0.05 : 0);
  const body = p.bone(
    MothBone.body,
    root,
    combine(yawBy(0.07 * p.swing(isEating ? 17 : 9)), pitchBy(isEating ? -0.12 : 0)),
  );
  const flutter = wingAngle * (1 + p.swing(31));
  p.bone(MothBone.rightWing, body, combine(rollBy(-flutter), yawBy(wingAngle)));
  p.bone(MothBone.leftWing, body, combine(rollBy(flutter), yawBy(-wingAngle)));
  p.hideBones(MothBone.rightHind, 2);
}
