// Everything the parts of the animation want to know about the current frame.
import { Mode } from '../../../../shared/actions.ts';
import { clamp, damp, TAU } from '../../engine/math.ts';
import { AnimInput } from './input.ts';
import type { BodyPlan } from './plan.ts';

/** Slow irregular swinging, about -1..1. `variant` chooses one of many courses. */
export const wobble = (time: number, variant: number) =>
  Math.sin(time * 1.7 + variant * 5.1) * 0.5 +
  Math.sin(time * 2.9 + variant * 9.7) * 0.3 +
  Math.sin(time * 6.1 + variant * 3.3) * 0.2;

const MAX_YAW_RATE = 9;
/** Acceleration that counts as full, in world units per second squared. */
const FULL_ACCELERATION = 260;

/** Speed and acceleration along the axes of the body. */
export class Motion {
  /** left direction = up x forward */
  leftX = 0;
  leftY = 0;
  leftZ = 0;
  /** parts of the velocity */
  forward = 0;
  left = 0;
  up = 0;
  speed = 0;
  /** parts of the smoothed acceleration */
  private accelerationForward = 0;
  private accelerationLeft = 0;
  accelerationUp = 0;
  /** the same as a share of the full acceleration, -1..1 */
  thrust = 0;
  sideThrust = 0;
  /** smoothed turning speed in radians per second */
  yawRate = 0;
  /** values of the previous frame */
  private lastForward = 0;
  private lastLeft = 0;
  private lastUp = 0;
  private lastYaw = 0;
  /** forward speed and total speed in relation to the cruising speed */
  run = 0;
  pace = 0;

  /** `first`: there is no previous frame to compare with. */
  update(input: AnimInput, dt: number, cruise: number, first: boolean) {
    const { fx, fy, fz, ux, uy, uz, vx, vy, vz } = input;
    this.leftX = uy * fz - uz * fy;
    this.leftY = uz * fx - ux * fz;
    this.leftZ = ux * fy - uy * fx;
    this.forward = vx * fx + vy * fy + vz * fz;
    this.left = vx * this.leftX + vy * this.leftY + vz * this.leftZ;
    this.up = vx * ux + vy * uy + vz * uz;
    this.speed = Math.hypot(vx, vy, vz);
    const yaw = Math.atan2(-fx, -fz);
    if (first) this.remember(yaw);
    if (dt > 0) {
      const share = damp(12, dt);
      this.accelerationForward += ((this.forward - this.lastForward) / dt - this.accelerationForward) * share;
      this.accelerationLeft += ((this.left - this.lastLeft) / dt - this.accelerationLeft) * share;
      this.accelerationUp += ((this.up - this.lastUp) / dt - this.accelerationUp) * share;
      let turn = yaw - this.lastYaw;
      turn -= Math.round(turn / TAU) * TAU;
      this.yawRate += (clamp(turn / dt, -MAX_YAW_RATE, MAX_YAW_RATE) - this.yawRate) * damp(14, dt);
      this.remember(yaw);
    }
    this.thrust = clamp(this.accelerationForward / FULL_ACCELERATION, -1, 1);
    this.sideThrust = clamp(this.accelerationLeft / FULL_ACCELERATION, -1, 1);
    this.run = clamp(this.forward / cruise, -0.6, 1.7);
    this.pace = clamp(this.speed / cruise, 0, 1.6);
  }
  private remember(yaw: number) {
    this.lastForward = this.forward;
    this.lastLeft = this.left;
    this.lastUp = this.up;
    this.lastYaw = yaw;
  }
}

/** One frame of one animal. The object is reused, so that nothing is allocated per frame. */
export class Moment {
  input = new AnimInput();
  readonly plan: BodyPlan;
  readonly motion = new Motion();
  /** number that makes animals of the same kind move differently */
  readonly seed: number;
  /** seconds since the last frame */
  dt = 0;
  /** time in seconds, shifted by the seed */
  time = 0;
  flying = false;
  walking = false;

  constructor(plan: BodyPlan, seed: number) {
    this.plan = plan;
    this.seed = seed;
  }

  update(input: AnimInput, dt: number, time: number, first: boolean) {
    const { mode } = input;
    this.input = input;
    this.dt = dt;
    this.time = time + this.seed;
    this.flying = mode === Mode.fly;
    this.walking = mode === Mode.walk || mode === Mode.cell || mode === Mode.dance;
    this.motion.update(input, dt, this.plan.cruise, first);
  }
}
