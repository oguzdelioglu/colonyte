// The posture that belongs to a movement mode: targets of the channels and strength of the additional movements.
import { Mode } from '../../../../shared/actions.ts';
import { clamp, smooth } from '../../engine/math.ts';
import { Ch } from './channels.ts';
import { type Moment, wobble } from './moment.ts';

export class Posture {
  /** targets of the channels */
  readonly target: Float32Array;
  /** trembling of the whole body */
  shake = 0;
  /** breathing of the abdomen: strength and frequency (per second) */
  pump = 0;
  pumpHz = 0;
  /** how lively the antennae feel around */
  antennaActivity = 0;
  /** whirring of the wings on the ground */
  buzz = 0;
  /** waggle dance */
  waggle = 0;
  /** scraping with the front and middle legs */
  scrabble = 0;
  /** cleaning the antennae with the front legs */
  cleanAntennae = 0;
  /** rubbing the legs together to pack pollen */
  rub = 0;
  /** legs drawn in, as when lying on the back */
  curl = 0;
  /** front legs raised as a threat */
  raiseFront = 0;
  /** wild kicking */
  flail = 0;
  /** legs wrapped around an opponent */
  clasp = 0;
  /** how fast the springs follow, 0..1 */
  urgency = 0;

  constructor(target: Float32Array) {
    this.target = target;
  }

  clear() {
    this.target.fill(0);
    this.shake = 0;
    this.pump = 0.35;
    this.pumpHz = 1.1;
    this.antennaActivity = 0.5;
    this.buzz = 0;
    this.waggle = 0;
    this.scrabble = 0;
    this.cleanAntennae = 0;
    this.rub = 0;
    this.curl = 0;
    this.raiseFront = 0;
    this.flail = 0;
    this.clasp = 0;
    this.urgency = 0;
  }
}

/** Sets the posture of the movement mode, changed by severe wounds. */
export function applyMode(p: Posture, m: Moment) {
  if (m.flying) fly(p, m);
  else if (m.walking) walk(p, m);
  else if (m.input.mode === Mode.held) held(p);
  else if (m.input.mode === Mode.down) down(p, m);
  else if (m.input.mode === Mode.dead) dead(p);
  else if (m.input.mode === Mode.cling) cling(p);
  else if (m.input.mode === Mode.grapple) wrestle(p, m);
  if (m.flying || m.walking) applyWounds(p, m);
}

function fly(p: Posture, { input, motion, plan }: Moment) {
  const t = p.target;
  const { run, pace, thrust, sideThrust, yawRate, up, left } = motion;
  const landing = smooth(0.42, 0.06, input.secondsToLanding);
  t[Ch.pitch] =
    plan.hoverPitch +
    0.31 * smooth(0, 1, run) +
    0.1 * smooth(1, 1.7, run) -
    0.16 * smooth(0, -0.5, run) +
    0.4 * Math.max(0, thrust) -
    0.55 * Math.max(0, -thrust) -
    clamp(up / 90, -0.35, 0.35) * 0.45 -
    0.34 * landing;
  t[Ch.roll] =
    clamp(sideThrust * 0.95 + yawRate * 0.17 * (0.35 + pace), -1.05, 1.05) + clamp(left / 60, -0.4, 0.4) * 0.5;
  t[Ch.amp] = clamp(1 + 0.12 * Math.abs(thrust) + 0.1 * clamp(up / 40, -1, 1), 0.8, 1.25);
  t[Ch.tilt] = clamp(run * 0.42, -0.35, 0.6);
  t[Ch.tuck] = smooth(0.1, 0.9, pace) * (1 - landing);
  t[Ch.reach] = landing;
  t[Ch.antE] = 0.12 * pace - 0.25 * landing;
  t[Ch.antS] = -0.1 * pace;
  t[Ch.abdP] = 0.1 * smooth(0.2, 1, run) - 0.05;
  t[Ch.abdC] = -0.02 - 0.03 * landing;
  p.antennaActivity = 0.25;
  p.pump = 0.5;
  p.pumpHz = 2.6;
}

function walk(p: Posture, { motion }: Moment) {
  const t = p.target;
  t[Ch.fold] = 1;
  t[Ch.ground] = 1;
  t[Ch.pitch] = -0.05;
  t[Ch.abdP] = 0.03;
  t[Ch.abdC] = -0.015;
  t[Ch.antE] = 0.3;
  t[Ch.headP] = -0.05;
  p.antennaActivity = 1 + 0.6 * smooth(0.5, 4, motion.speed);
  p.pump = 0.45;
  p.pumpHz = 1.5;
}

function held(p: Posture) {
  const t = p.target;
  t[Ch.fold] = 0.3;
  t[Ch.pitch] = -0.2;
  p.flail = 1;
  p.buzz = 0.6;
}

/** Lying on the side and kicking now and then. */
function down(p: Posture, { seed, time }: Moment) {
  const t = p.target;
  t[Ch.roll] = 1.9 * (seed % 2 > 1 ? 1 : -1);
  t[Ch.fold] = 0.62;
  t[Ch.lift] = -0.42;
  t[Ch.antE] = 0.5;
  p.curl = 0.55;
  p.flail = 0.28 * smooth(0.2, 0.7, wobble(time * 0.9, 1));
  p.pump = 1;
  p.pumpHz = 0.9;
}

function dead(p: Posture) {
  const t = p.target;
  t[Ch.roll] = 2.9;
  t[Ch.fold] = 0.8;
  t[Ch.lift] = -0.5;
  t[Ch.antE] = 0.7;
  t[Ch.antS] = 0.3;
  t[Ch.abdC] = -0.13;
  t[Ch.prob] = 0.35;
  p.curl = 1;
  p.pump = 0;
  p.antennaActivity = 0;
}

function cling(p: Posture) {
  const t = p.target;
  t[Ch.fold] = 1;
  t[Ch.ground] = 1;
  t[Ch.pitch] = 0.05;
  t[Ch.lift] = -0.34;
  t[Ch.mand] = 0.6;
  t[Ch.headP] = 0.3;
  t[Ch.abdC] = -0.08;
  p.shake = 0.012;
  p.pump = 1.4;
  p.pumpHz = 7;
}

/**
 * Wrestling: the legs hold the opponent, the jaws look for a leg or a wing, the wings whirr in bursts, and the abdomen
 * bends under again and again to find a gap between the plates.
 */
function wrestle(p: Posture, { time }: Moment) {
  const t = p.target;
  const thrust = smooth(0.25, 0.75, Math.sin(time * 6.3) + 0.35 * wobble(time * 2.1, 6));
  const effort = 0.5 + 0.5 * wobble(time * 1.6, 2);
  t[Ch.pitch] = 0.1 * wobble(time * 2.4, 1) - 0.14 * thrust;
  t[Ch.roll] = 0.16 * wobble(time * 2.8, 4);
  t[Ch.yaw] = 0.2 * wobble(time * 2.2, 7);
  t[Ch.abdP] = -0.12 - 0.26 * thrust;
  t[Ch.abdC] = -0.13 - 0.22 * thrust;
  t[Ch.abdX] = 1.5 * thrust;
  t[Ch.sting] = 0.75 * thrust;
  t[Ch.headP] = 0.24 + 0.2 * wobble(time * 3.1, 3);
  t[Ch.headY] = 0.3 * wobble(time * 2.7, 5);
  t[Ch.mand] = 0.55 + 0.55 * Math.sin(time * 17);
  t[Ch.antE] = 0.9;
  t[Ch.antS] = -0.1;
  t[Ch.fold] = 0.5 + 0.3 * effort;
  p.clasp = 1;
  p.urgency = 0.6;
  p.buzz = 0.45 + 0.55 * effort;
  p.shake = 0.012;
  p.pump = 1.6;
  p.pumpHz = 6;
  p.antennaActivity = 0.3;
}

/** A blow makes the body flinch: it curls up, draws the legs in and drops for a wing beat. hurt: 1 at the blow, fades. */
export function flinch(p: Posture, { input, flying, time }: Moment) {
  const share = smooth(0.08, 0.7, input.hurt);
  if (share <= 0) return;
  const t = p.target;
  t[Ch.headP]! += 0.34 * share;
  t[Ch.abdC]! -= 0.13 * share;
  t[Ch.abdP]! -= 0.12 * share;
  t[Ch.antE]! += 0.6 * share;
  t[Ch.roll]! += 0.3 * share * wobble(time * 6, 9);
  t[Ch.yaw]! += 0.25 * share * wobble(time * 5, 11);
  if (flying) {
    t[Ch.amp]! *= 1 - 0.38 * share;
    t[Ch.tuck]! += (1 - t[Ch.tuck]!) * share;
  } else t[Ch.lift]! -= 0.12 * share;
  p.urgency = Math.max(p.urgency, share);
}

/** Severely wounded: head and antennae sink, the abdomen hangs, the breath is fast; in flight the animal reels. */
function applyWounds(p: Posture, { input, time, flying }: Moment) {
  const share = smooth(0.45, 0.95, input.wound);
  if (share <= 0) return;
  const t = p.target;
  t[Ch.antE]! += 0.4 * share;
  t[Ch.headP]! += 0.16 * share;
  t[Ch.abdP]! -= 0.1 * share;
  t[Ch.fold]! *= 1 - 0.22 * share;
  p.pump += 0.7 * share;
  p.pumpHz += 1.6 * share;
  if (flying) {
    t[Ch.roll]! += 0.17 * share * wobble(time * 1.5, 3);
    t[Ch.pitch]! -= 0.07 * share;
  } else t[Ch.lift]! -= 0.1 * share;
}
