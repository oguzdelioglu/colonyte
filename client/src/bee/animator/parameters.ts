// Beat of the wings and the parameters of an animal in the data texture.
import { Act } from '../../../../shared/actions.ts';
import { clamp, lerp, TAU } from '../../engine/math.ts';
import { PARAM, ROW } from '../rig.ts';
import { Ch } from './channels.ts';
import type { Moment } from './moment.ts';
import type { Posture } from './posture.ts';

const beatsWings = (m: Moment) => m.flying || m.input.act === Act.fan;

/** Beats per second in relation to those of the species. */
function beatFactor({ flying, motion, input }: Moment): number {
  if (flying) return 0.92 + 0.16 * motion.pace + 0.1 * Math.max(0, motion.thrust);
  return input.act === Act.fan ? 1.15 : 1.4;
}

export const nextWingPhase = (phase: number, m: Moment) => (phase + TAU * (m.plan.wingHz * beatFactor(m)) * m.dt) % TAU;

/** Writes the parameters of one animal; its row in the texture begins at `row`. */
export function writeParameters(
  data: Float32Array,
  row: number,
  m: Moment,
  p: Posture,
  c: Float32Array,
  wingPhase: number,
) {
  const { input, motion, plan } = m;
  const [red, green, blue] = input.pollenColor;
  const write = (param: number, x: number, y: number, z: number, w: number) => {
    const offset = row + (ROW.params + param) * 4;
    data[offset] = x;
    data[offset + 1] = y;
    data[offset + 2] = z;
    data[offset + 3] = w;
  };
  write(PARAM.body, plan.scale, 1, clamp(input.age), clamp(input.wet));
  // airflow in body space, against the direction of movement
  const airflow = 0.62 / plan.cruise;
  write(
    PARAM.air,
    clamp(motion.forward * airflow, -0.4, 1.1),
    clamp(-motion.up * airflow, -0.6, 0.6),
    clamp(-motion.left * airflow, -0.6, 0.6),
    input.inside,
  );
  write(PARAM.dust, red, green, blue, clamp(input.dust));
  write(PARAM.tint, input.tint[0], input.tint[1], input.tint[2], input.hurt);
  writeWings(write, m, p, c, wingPhase);
  const hasColor = Math.max(red, green, blue) > 0;
  write(PARAM.basket, hasColor ? 1 : 0, red, green, blue);
  write(PARAM.misc, clamp(input.nectar), clamp(input.heat), input.id, 1);
  write(PARAM.ext, clamp(input.wound), input.rim, input.rimK, 0);
  write(PARAM.look, input.shimmer, input.flower, 0, 0);
}

function writeWings(
  write: (param: number, x: number, y: number, z: number, w: number) => void,
  m: Moment,
  { buzz }: Posture,
  c: Float32Array,
  phase: number,
) {
  const flutter = buzz && !m.flying ? 0.05 * Math.sin(m.time * 9) * buzz : 0;
  const fold = clamp(c[Ch.fold]! + flutter);
  const folded = fold > 0.97 && buzz < 0.05;
  // The more the wings are folded, the shorter is the blurred part of the beat.
  const blur = folded ? 0 : lerp(2.6, 1.2, fold);
  const amplitude = beatsWings(m) ? c[Ch.amp]! : 0.2 + 0.4 * buzz;
  write(PARAM.wing, phase, blur, fold * (1 - 0.28 * buzz * (m.flying ? 0 : 1)), amplitude);
  const asymmetry = clamp(-m.motion.yawRate * 0.05 - c[Ch.roll]! * 0.05, -0.22, 0.22);
  write(PARAM.wing2, 1 + asymmetry, 1 - asymmetry, c[Ch.tilt]!, clamp(m.input.wear));
}
