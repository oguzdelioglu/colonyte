import { clamp, lerp, smoothStep, TAU } from '../../../../../shared/rng.ts';
import { ButterflyBone } from '../../critter-mesh/butterfly.ts';
import { type Poser, rollBy } from '../poser.ts';

/** As large as a swallowtail: small ones are lost between the flowers. */
const SCALE = 1.45;
const RADIUS = 3.6;
/** Wing beats per second: when it flutters about, and when it flees. */
const BEAT_RATE = [7, 11.5] as const;
const FAST = 45;
/** Angle of the wings above the horizontal (radians): in the middle of a beat, how far they go from there, and gliding. */
const WINGS = { middle: 0.55, sweep: 0.85, gliding: 0.3 } as const;
/** Each beat lifts the light body (cm). */
const BOB = 0.34;

export function poseButterfly(p: Poser) {
  const { beast, state, dt } = p;
  const speed = clamp(Math.hypot(state.vx, state.vz) / FAST);
  // while nobody is after it, it glides for a moment now and then
  const glide = smoothStep(0.5, 0.85, p.swing(1.9)) * (1 - smoothStep(0.4, 0.75, speed));
  beast.wingPhase += dt * TAU * lerp(BEAT_RATE[0], BEAT_RATE[1], speed) * (1 - 0.85 * glide);
  const beat = Math.sin(beast.wingPhase);
  const root = p.flyLevel(SCALE, RADIUS, {
    lift: -BOB * Math.cos(beast.wingPhase) * (1 - glide),
    pitch: 0.3 - 0.2 * speed + 0.12 * beat * (1 - glide),
    lean: 0.16,
  });
  const body = p.bone(ButterflyBone.body, root);
  const angle = lerp(WINGS.middle + WINGS.sweep * beat, WINGS.gliding, glide);
  p.bone(ButterflyBone.rightWing, body, rollBy(-angle));
  p.bone(ButterflyBone.leftWing, body, rollBy(angle));
}
