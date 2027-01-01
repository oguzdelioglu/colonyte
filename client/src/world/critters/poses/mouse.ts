import { Act } from '../../../../../shared/actions.ts';
import { clamp, smoothStep } from '../../../../../shared/rng.ts';
import { SIDES } from '../../critter-mesh/helpers.ts';
import { MouseBone } from '../../critter-mesh/mouse.ts';
import type { BoneMatrices } from '../matrix.ts';
import { combine, type Poser, pitchBy, rollBy, yawBy } from '../poser.ts';

const SCALE = 1;
const RADIUS = 11;
const TAIL_BONES = 5;
/** Speed at which the legs take their full steps (cm/s), and radians of a step per cm. */
const FULL_STEP_SPEED = 9;
const STEP = 1.15;

/** What the mouse is doing, each from 0 to 1. */
interface Doing {
  walking: number;
  /** rises on its hind legs to threaten */
  guard: number;
  strike: number;
  eating: number;
  leaping: number;
}

export function poseMouse(p: Poser) {
  const { beast, state } = p;
  const { act } = state;
  const isLeaping = act === Act.carry;
  const doing: Doing = {
    walking: isLeaping ? 0 : clamp(p.speed / FULL_STEP_SPEED),
    guard: p.updateGuard(9),
    strike: p.strike(0.4),
    eating: act === Act.clean ? smoothStep(0, 0.25, state.actionTime) : 0,
    leaping: isLeaping ? 1 : 0,
  };
  const { walking, guard, strike, eating, leaping } = doing;
  if (!isLeaping) beast.gait += p.dt * Math.min(p.speed, 30) * STEP;
  const { gait } = beast;
  const root = p.stand(SCALE, RADIUS, 0.07 * walking * Math.sin(gait * 2));

  // a small animal breathes fast
  const breath = 1 + 0.014 * p.swing(13) * (1 - walking);
  const chestPitch = 0.72 * guard - 0.3 * strike + leaping * steepness(p) + 0.05 * walking * Math.sin(gait * 2 + 0.6);
  const chest = p.bone(MouseBone.chest, root, pitchBy(chestPitch), breath);
  // the hind part stays on the ground when it rises
  const hip = p.bone(
    MouseBone.hip,
    chest,
    combine(yawBy(0.1 * walking * Math.sin(gait)), pitchBy(-0.5 * guard + 0.2 * leaping - 0.08 * eating)),
  );

  poseHead(p, chest, doing);
  poseTail(p, hip, doing);
  poseLegs(p, chest, hip, doing);
}

/** How steeply it goes up or down in a leap, seen from the surface it has left. */
function steepness({ state: { vx, vy, vz, nx, ny, nz } }: Poser): number {
  const away = vx * nx + vy * ny + vz * nz;
  const along = Math.hypot(vx - nx * away, vy - ny * away, vz - nz * away);
  return clamp(Math.atan2(away, along + 4), -0.9, 0.9) * 0.7;
}

/** The nose never rests. Eating it bends down to the wax, and at ease it looks around now and then. */
function poseHead(p: Poser, chest: BoneMatrices, { walking, guard, strike, eating, leaping }: Doing) {
  const isCalm = (1 - guard) * (1 - walking) * (1 - eating) * (1 - leaping);
  const lookTime = smoothStep(0.2, 0.7, p.swing(0.5));
  const look = 0.45 * p.swing(1.1) * lookTime * isCalm;
  const sniffing = 0.025 * p.swing(27) * (1 - strike);
  const gnawing = Math.sin(p.time * 24);
  const pitch = 0.14 * isCalm - 0.42 * guard - 0.18 * strike - eating * (0.42 + 0.07 * gnawing) + sniffing;
  const head = p.bone(MouseBone.head, chest, combine(yawBy(look), pitchBy(pitch)));
  const open = 0.7 * strike + 0.28 * guard + eating * (0.16 + 0.14 * gnawing);
  p.bone(MouseBone.jaw, head, pitchBy(-open));
  SIDES.forEach((side, index) => {
    const twitch = 0.16 * Math.max(0, Math.sin(p.time * 2.3 + index * 2.1 + p.beast.seed)) ** 12;
    // angry or in a hurry it lays them back
    const laidBack = 0.75 * Math.max(guard * 0.8, strike, leaping) + 0.25 * walking;
    p.bone(MouseBone.ear + index, head, combine(pitchBy(laidBack + twitch), rollBy(-side * (0.1 * guard + twitch))));
  });
}

/** The tail follows in waves; it stretches in a leap and whips on guard. */
function poseTail(p: Poser, hip: BoneMatrices, { walking, guard, leaping }: Doing) {
  const { gait, seed } = p.beast;
  let parent = hip;
  for (let i = 0; i < TAIL_BONES; i++) {
    const wave = (0.1 + 0.1 * walking) * Math.sin(p.time * 1.4 + gait * 0.5 - i * 0.8 + seed);
    const whip = 0.22 * guard * Math.sin(p.time * 10 - i * 0.7);
    const lift = 0.3 * guard * (i ? 0.2 : 1) + 0.1 * leaping * p.swing(7);
    parent = p.bone(
      MouseBone.tail + i,
      parent,
      combine(yawBy((wave + whip) * (1 - 0.7 * leaping)), pitchBy(i === 0 ? -lift : -lift * 0.3)),
    );
  }
}

/** Diagonal pairs of legs move together. The forepaws hang in front of the chest when it rises, and hold the food. */
function poseLegs(p: Poser, chest: BoneMatrices, hip: BoneMatrices, doing: Doing) {
  const { walking, guard, strike, eating, leaping } = doing;
  SIDES.forEach((side, index) => {
    const frontPhase = p.beast.gait + (index ? Math.PI : 0);
    const hindPhase = frontPhase + Math.PI;
    const swingAt = (phase: number) => 0.75 * walking * Math.cos(phase);
    const raiseAt = (phase: number) => 0.5 * walking * Math.max(0, Math.sin(phase));
    const reach = 1.05 * strike + 0.95 * leaping;
    const boxing = 0.18 * guard * Math.sin(p.time * 9 + index * 2.4);
    const upperArm = p.bone(
      MouseBone.upperArm + index,
      chest,
      combine(
        pitchBy(swingAt(frontPhase) + reach + 0.55 * guard * (1 - strike) + boxing + 0.35 * eating),
        rollBy(side * 0.18 * (guard + eating)),
      ),
    );
    p.bone(MouseBone.paw + index, upperArm, pitchBy(raiseAt(frontPhase) - 0.9 * guard * (1 - strike) - 0.5 * eating));
    const push = swingAt(hindPhase) * 0.9 - 1.15 * leaping - 0.2 * guard;
    const thigh = p.bone(MouseBone.thigh + index, hip, pitchBy(push));
    p.bone(MouseBone.foot + index, thigh, pitchBy(-push * 0.75 - raiseAt(hindPhase) * 0.6));
  });
}
