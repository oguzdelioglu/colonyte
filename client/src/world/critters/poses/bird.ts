import { Act } from '../../../../../shared/actions.ts';
import { clamp, lerp, smoothStep, TAU } from '../../../../../shared/rng.ts';
import { BirdBone } from '../../critter-mesh/bird.ts';
import { IDENTITY } from '../matrix.ts';
import { angleBetween, combine, type Poser, pitchBy, rollBy, yawBy } from '../poser.ts';

export function poseBird(p: Poser) {
  const { beast, state, dt, speed } = p;
  const forward: [number, number, number] =
    speed > 5 ? [state.vx / speed, state.vy / speed, state.vz / speed] : [state.hx, 0, state.hz];
  const yaw = Math.atan2(forward[2], forward[0]);
  const turn = angleBetween(beast.yaw, yaw);
  beast.yaw = yaw;
  if (dt > 0) beast.bank += (clamp((turn / dt) * 0.45, -1.1, 1.1) - beast.bank) * p.easing(4);

  const bankSin = Math.sin(beast.bank);
  const horizontal = Math.hypot(forward[0], forward[2]) || 1;
  const upX = (-forward[2] / horizontal) * bankSin;
  const upY = Math.cos(beast.bank);
  const upZ = (forward[0] / horizontal) * bankSin;
  const upLength = Math.hypot(upX, upY, upZ);
  p.setPlace(state.x, state.y, state.z, 20);
  const up = [upX / upLength, upY / upLength, upZ / upLength];
  const root = p.placeBody(state.x, state.y, state.z, forward, up, 1);

  // from time to time it glides instead of beating its wings
  const glide = smoothStep(0.1, 0.6, p.swing(0.9)) * smoothStep(0.35, 0, forward[1]);
  beast.wingPhase += dt * TAU * lerp(6.4, 2, glide);
  const beatStrength = 1 - 0.93 * glide;
  const innerBeat = Math.sin(beast.wingPhase);
  const outerBeat = Math.sin(beast.wingPhase - 1);
  const bite = state.act === Act.bite ? smoothStep(0.45, 0.1, state.actionTime) : 0;

  const body = p.bone(BirdBone.body, root, IDENTITY, 1, [0, -0.5 * innerBeat * beatStrength, 0]);
  const head = p.bone(BirdBone.head, body, combine(pitchBy(-0.08 - 0.3 * bite), rollBy(-beast.bank * 0.6)));
  p.bone(BirdBone.upperBeak, head, pitchBy(0.12 * bite));
  p.bone(BirdBone.lowerBeak, head, pitchBy(-0.4 * bite));
  for (const index of [0, 1]) {
    const side = index ? 1 : -1;
    const innerRoll = side * (0.14 + 0.62 * innerBeat * beatStrength);
    const outerRoll = side * (-0.1 + 0.55 * outerBeat * beatStrength);
    const innerSweep = side * 0.18 * beatStrength * Math.cos(beast.wingPhase);
    const outerSweep = side * (0.12 + 0.3 * Math.max(0, innerBeat) * beatStrength);
    const innerWing = p.bone(BirdBone.innerWing + index, body, combine(rollBy(innerRoll), yawBy(innerSweep)));
    p.bone(BirdBone.outerWing + index, innerWing, combine(rollBy(outerRoll), yawBy(outerSweep)));
  }
  const tailPitch = 0.06 + 0.05 * innerBeat * beatStrength;
  p.bone(BirdBone.tail, body, combine(pitchBy(tailPitch), rollBy(beast.bank * 0.3)));
}
