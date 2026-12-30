import { clamp, TAU } from '../../../../../shared/rng.ts';
import { DragonflyBone } from '../../critter-mesh/dragonfly.ts';
import { angleBetween, combine, type Poser, pitchBy, rollBy, yawBy } from '../poser.ts';

const SCALE = 1.05;

/** Wing beats per second, as they are drawn. */
const BEAT_RATE = 15;

export function poseDragonfly(p: Poser) {
  const { beast, state, dt, isDead } = p;
  const yaw = Math.atan2(state.hz, state.hx);
  const turn = angleBetween(beast.yaw, yaw);
  beast.yaw = yaw;
  if (dt > 0) beast.bank += (clamp((turn / dt) * 0.22, -0.8, 0.8) - beast.bank) * p.easing(6);
  const guard = p.updateGuard(8);
  const strike = p.strike(0.4);
  const groundSpeed = Math.hypot(state.vx, state.vz);
  const pitch = clamp(state.vy / 90, -0.7, 0.5) - 0.1 * clamp(groundSpeed / 90) + 0.22 * guard;

  const bankSin = Math.sin(beast.bank);
  const forward = [state.hx * Math.cos(pitch), Math.sin(pitch), state.hz * Math.cos(pitch)];
  const up = isDead ? [0, -1, 0] : [-state.hz * bankSin, Math.cos(beast.bank), state.hx * bankSin];
  p.setPlace(state.x, state.y, state.z, 7);
  const hover = 0.12 * p.swing(9);
  const root = p.placeBody(state.x, state.y + hover, state.z, forward, up, SCALE);

  const chest = p.bone(DragonflyBone.chest, root);
  const abdomenBend = 0.05 * p.swing(2.3);
  const abdomenYaw = clamp((-turn / Math.max(dt, 0.01)) * 0.05, -0.25, 0.25);
  const abdomen = p.bone(DragonflyBone.abdomen, chest, combine(pitchBy(abdomenBend + 0.12 * guard), yawBy(abdomenYaw)));
  p.bone(DragonflyBone.abdomenEnd, abdomen, pitchBy(abdomenBend * 1.4 + 0.3 * guard + 0.5 * strike));
  p.bone(DragonflyBone.head, chest, combine(rollBy(-beast.bank * 0.7), pitchBy(-pitch * 0.5)));
  p.bone(DragonflyBone.legs, chest, pitchBy(0.9 * Math.max(guard, strike) - 0.5));

  beast.wingPhase += dt * TAU * (isDead ? 0 : BEAT_RATE);
  for (let index = 0; index < 4; index++) {
    const isHind = index > 1;
    const side = index % 2 ? -1 : 1;
    const beat = Math.sin(beast.wingPhase + (isHind ? 2.4 : 0)) * (isHind ? 0.5 : 0.56) + 0.12;
    const sweep = side * (isHind ? 0.14 : -0.16) + side * 0.1 * Math.cos(beast.wingPhase);
    p.bone(DragonflyBone.foreWing + index, chest, combine(rollBy(-side * beat), yawBy(sweep)));
  }
}
