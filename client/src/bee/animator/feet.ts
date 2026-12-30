// The feet on the ground: they stay where they stand and step in groups of three.
import { clamp, lerp } from '../../engine/math.ts';
import { LEGS, legBone, type Skeleton } from '../rig.ts';
import type { Moment } from './moment.ts';
import type { BodyPlan } from './plan.ts';

/** Projects a point of the world onto the surface that is walked on: out = [px, py, pz, nx, ny, nz]. */
export type Ground = (x: number, y: number, z: number, out: number[]) => void;

/** A foot on the ground. Positions do not contain the shift of the surface (AnimInput.sx, sy, sz). */
export interface Foot {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  /** start of the current step */
  fromX: number;
  fromY: number;
  fromZ: number;
  /** end of the current step, with the normal of the surface */
  toX: number;
  toY: number;
  toZ: number;
  toNx: number;
  toNy: number;
  toNz: number;
  /** progress of the step; 1: the foot stands */
  progress: number;
}

const newFoot = (): Foot => ({
  x: 0,
  y: 0,
  z: 0,
  nx: 0,
  ny: 1,
  nz: 0,
  fromX: 0,
  fromY: 0,
  fromZ: 0,
  toX: 0,
  toY: 0,
  toZ: 0,
  toNx: 0,
  toNy: 1,
  toNz: 0,
  progress: 1,
});

/** Tripod gait: left front, right middle and left hind leg step together, then the other three. */
const inFirstTripod = (leg: number) => leg === 0 || leg === 4 || leg === 2;

/** Above this share of its reach a leg has to step. */
const MAX_STRETCH = 0.945;
/** Below this speed the feet only correct their places. */
const MOVING_SPEED = 0.15;
const STANDING_STEP_SECONDS = 0.14;
/** Share of the stride that a foot is set ahead: front, middle and hind leg. */
const LEAD = [0.24, 0.42, 0.6] as const;
/** Height of a step, in body space. */
const STEP_HEIGHT = 0.3;
/** Joint and bone at the tip of a leg. */
const TIP_JOINT = 5;
const TARSUS = 4;

export class Feet {
  readonly feet: Foot[] = Array.from({ length: LEGS }, newFoot);
  /** position in the cycle of the steps, 0..1 */
  gait = 0;
  /** The feet have places on the ground. */
  planted = false;
  private plan: BodyPlan;
  private legJoints: number[][][];
  /** result of `findHome`: position and normal */
  private home = [0, 0, 0, 0, 1, 0];

  constructor(plan: BodyPlan, skeleton: Skeleton) {
    this.plan = plan;
    this.legJoints = skeleton.legs;
  }

  /** Distance that the body moves while a foot stands, in the world. */
  private get stance() {
    return this.plan.stride * 2 * this.plan.scale;
  }

  /** Puts all feet on their resting places. */
  plant(m: Moment, ground: Ground) {
    const { sx, sy, sz } = m.input;
    const { home } = this;
    this.planted = true;
    for (let leg = 0; leg < LEGS; leg++) {
      const foot = this.feet[leg]!;
      this.findHome(m, leg, ground);
      foot.x = home[0]! - sx;
      foot.y = home[1]! - sy;
      foot.z = home[2]! - sz;
      foot.fromX = foot.x;
      foot.fromY = foot.y;
      foot.fromZ = foot.z;
      foot.nx = home[3]!;
      foot.ny = home[4]!;
      foot.nz = home[5]!;
      foot.progress = 1;
    }
  }

  advanceGait(m: Moment) {
    this.gait = (this.gait + (m.motion.speed * m.dt) / (this.stance * 2)) % 1;
  }

  /** Starts or continues the step of a foot. `stretch`: distance from the hip as a share of the reach of the leg. */
  update(m: Moment, leg: number, ground: Ground, stretch: number) {
    const foot = this.feet[leg]!;
    if (foot.progress >= 1 && this.mustStep(m, leg, stretch)) {
      foot.progress = 0;
      foot.fromX = foot.x;
      foot.fromY = foot.y;
      foot.fromZ = foot.z;
    }
    if (foot.progress < 1) this.step(m, leg, ground);
  }

  private mustStep(m: Moment, leg: number, stretch: number): boolean {
    if (stretch > MAX_STRETCH) return true;
    const { home, stance } = this;
    const { sx, sy, sz } = m.input;
    const foot = this.feet[leg]!;
    const moving = m.motion.speed > MOVING_SPEED;
    this.findHome(m, leg, null);
    const distance = Math.hypot(home[0]! - foot.x - sx, home[1]! - foot.y - sy, home[2]! - foot.z - sz);
    const phase = (this.gait + (inFirstTripod(leg) ? 0 : 0.5)) % 1;
    if (moving && phase < 0.3 && distance > stance * 0.18) return true;
    return distance > stance * (moving ? 0.95 : 0.4) && !this.otherTripodSteps(leg);
  }

  private otherTripodSteps(leg: number): boolean {
    for (let other = 0; other < LEGS; other++)
      if (this.feet[other]!.progress < 1 && inFirstTripod(other) !== inFirstTripod(leg)) return true;
    return false;
  }

  private step(m: Moment, leg: number, ground: Ground) {
    const { home, stance } = this;
    const { vx, vy, vz, ux, uy, uz, sx, sy, sz } = m.input;
    const foot = this.feet[leg]!;
    const { speed } = m.motion;
    const moving = speed > MOVING_SPEED;
    const duration = moving ? clamp(stance / Math.max(speed, 0.5), 0.045, 0.16) : STANDING_STEP_SECONDS;
    foot.progress = Math.min(1, foot.progress + m.dt / duration);
    const leadSeconds = moving ? (stance * LEAD[leg % 3]!) / Math.max(speed, 0.01) : 0;
    this.findHome(m, leg, ground, vx * leadSeconds, vy * leadSeconds, vz * leadSeconds);
    foot.toX = home[0]! - sx;
    foot.toY = home[1]! - sy;
    foot.toZ = home[2]! - sz;
    foot.toNx = home[3]!;
    foot.toNy = home[4]!;
    foot.toNz = home[5]!;
    if (foot.progress >= 1) {
      foot.x = foot.toX;
      foot.y = foot.toY;
      foot.z = foot.toZ;
      foot.nx = foot.toNx;
      foot.ny = foot.toNy;
      foot.nz = foot.toNz;
      return;
    }
    const share = foot.progress * foot.progress * (3 - 2 * foot.progress);
    const height = Math.sin(foot.progress * Math.PI) * STEP_HEIGHT * this.plan.scale;
    foot.x = lerp(foot.fromX, foot.toX, share) + ux * height;
    foot.y = lerp(foot.fromY, foot.toY, share) + uy * height;
    foot.z = lerp(foot.fromZ, foot.toZ, share) + uz * height;
  }

  /**
   * Calculates the resting place of a foot, moved by the given shift, and stores it in `home`.
   * With `ground` it is projected onto the surface.
   */
  private findHome(m: Moment, leg: number, ground: Ground | null, shiftX = 0, shiftY = 0, shiftZ = 0) {
    const { input, motion } = m;
    const { scale, homes } = this.plan;
    const { home } = this;
    const rest = homes[leg % 3]!;
    const side = leg < 3 ? 1 : -1;
    const forward = -rest[0] * scale;
    const up = rest[1] * scale;
    const left = rest[2] * side * scale;
    const x = input.x + input.sx + input.fx * forward + input.ux * up + motion.leftX * left + shiftX;
    const y = input.y + input.sy + input.fy * forward + input.uy * up + motion.leftY * left + shiftY;
    const z = input.z + input.sz + input.fz * forward + input.uz * up + motion.leftZ * left + shiftZ;
    if (ground) {
      ground(x, y, z, home);
      return;
    }
    home[0] = x;
    home[1] = y;
    home[2] = z;
    home[3] = input.ux;
    home[4] = input.uy;
    home[5] = input.uz;
  }

  /** Largest distance between the drawn tip of a standing leg and its place, in world units. */
  measureSlip(data: Float32Array, row: number, cameraX: number, cameraY: number, cameraZ: number): number {
    let slip = 0;
    for (let leg = 0; leg < LEGS; leg++) {
      const foot = this.feet[leg]!;
      if (foot.progress < 1) continue;
      const [x, y, z] = this.legJoints[leg]![TIP_JOINT] as [number, number, number];
      const matrix = row + legBone(leg, TARSUS) * 12;
      const transformed = (line: number) => {
        const o = matrix + line * 4;
        return data[o]! * x + data[o + 1]! * y + data[o + 2]! * z + data[o + 3]!;
      };
      slip = Math.max(
        slip,
        Math.hypot(
          transformed(0) + cameraX - foot.x,
          transformed(1) + cameraY - foot.y,
          transformed(2) + cameraZ - foot.z,
        ),
      );
    }
    return slip;
  }
}
