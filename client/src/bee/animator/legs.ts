// The legs: a mix of free posture (forward kinematics) and feet on the ground (inverse kinematics).
import { Mode } from '../../../../shared/actions.ts';
import { clamp, lerp, type Quat, qRot, qSlerp, smooth } from '../../engine/math.ts';
import { type LegRest, solveLeg } from '../ik.ts';
import { LEG_JOINTS, LEGS, type Skeleton } from '../rig.ts';
import { Ch } from './channels.ts';
import { Feet, type Ground } from './feet.ts';
import { LegAngles } from './leg-pose.ts';
import type { Moment } from './moment.ts';
import type { BodyPlan } from './plan.ts';
import type { Posture } from './posture.ts';
import type { RootPose } from './root.ts';

/** Numbers per leg: five quaternions. */
const LEG_SIZE = LEG_JOINTS * 4;

/** Springs with little damping: the airflow throws the legs back. */
const TRAIL_STIFFNESS = 150;
const TRAIL_DAMPING = 13;

/** Below this share the ground has no influence on a leg. */
const MIN_GROUND_SHARE = 0.001;

export class Legs {
  /** rotations of all joints in body space */
  readonly rotations = new Float32Array(LEGS * LEG_SIZE);
  readonly feet: Feet;
  private rests: LegRest[];
  private angles = new LegAngles();
  /** rotations of the current leg: free posture and on the ground */
  private free = new Float32Array(LEG_SIZE);
  private grounded = new Float32Array(LEG_SIZE);
  /** distance between hip and foot as a share of the reach */
  private stretch = new Float32Array(LEGS);
  /** deflection by the airflow, back and sideways, with its velocities */
  private trail = 0;
  private drift = 0;
  private trailVelocity = 0;
  private driftVelocity = 0;

  constructor(plan: BodyPlan, skeleton: Skeleton, rests: LegRest[]) {
    this.feet = new Feet(plan, skeleton);
    this.rests = rests;
  }

  update(m: Moment, p: Posture, c: Float32Array, root: RootPose, ground: Ground | null) {
    const { feet } = this;
    this.updateTrail(m);
    const surface = m.walking || m.input.mode === Mode.cling ? ground : null;
    if (!surface) feet.planted = false;
    else {
      if (!feet.planted) feet.plant(m, surface);
      feet.advanceGait(m);
    }
    const groundShare = surface ? c[Ch.ground]! : c[Ch.ground]! * 0.6;
    for (let leg = 0; leg < LEGS; leg++) {
      if (surface) feet.update(m, leg, surface, this.stretch[leg]!);
      this.angles.set(leg, m.time, p, c, this.trail, this.drift);
      this.angles.write(this.free);
      const isRaised = p.raiseFront && leg % 3 === 0;
      const share = isRaised ? groundShare * (1 - p.raiseFront) : groundShare;
      if (share > MIN_GROUND_SHARE) {
        this.stretch[leg] = this.solveOnGround(m, p, root, leg);
        this.mix(leg, clamp(share));
      } else this.rotations.set(this.free, leg * LEG_SIZE);
    }
  }

  private updateTrail({ motion, plan, dt }: Moment) {
    const wantedTrail = clamp(motion.forward / plan.cruise, -0.5, 1.5) * 0.36;
    const wantedDrift = clamp(motion.left / plan.cruise, -1, 1) * 0.3;
    this.trailVelocity += ((wantedTrail - this.trail) * TRAIL_STIFFNESS - this.trailVelocity * TRAIL_DAMPING) * dt;
    this.trail += this.trailVelocity * dt;
    this.driftVelocity += ((wantedDrift - this.drift) * TRAIL_STIFFNESS - this.driftVelocity * TRAIL_DAMPING) * dt;
    this.drift += this.driftVelocity * dt;
  }

  /** Calculates the pose with the foot on its place and returns the stretching of the leg. */
  private solveOnGround({ input, plan, time }: Moment, p: Posture, root: RootPose, leg: number): number {
    const { fx, fy, fz, ux, uy, uz } = input;
    const { scale } = plan;
    const foot = this.feet.feet[leg]!;
    const pair = leg % 3;
    let x = foot.x + input.sx;
    let y = foot.y + input.sy;
    let z = foot.z + input.sz;
    if (p.scrabble && pair < 2) {
      const phase = time * 19 + leg * 2.1;
      const forward = Math.sin(phase) * p.scrabble;
      const up = Math.max(0, Math.cos(phase)) * p.scrabble;
      x += (fx * forward * 0.22 + ux * up * 0.14) * scale;
      y += (fy * forward * 0.22 + uy * up * 0.14) * scale;
      z += (fz * forward * 0.22 + uz * up * 0.14) * scale;
    }
    const [qx, qy, qz, qw] = root.rotation;
    const toBody: Quat = [-qx, -qy, -qz, qw];
    const target = qRot(toBody, x - root.x, y - root.y, z - root.z);
    target[0]! /= scale;
    target[1]! /= scale;
    target[2]! /= scale;
    const normal = qRot(toBody, foot.nx, foot.ny, foot.nz);
    let flat = foot.progress < 1 ? 0.4 : 1;
    if (p.cleanAntennae && pair === 0) flat *= 1 - sweepAntenna(target, leg, time, p.cleanAntennae);
    return solveLeg(this.rests[leg]!, target, normal, flat, this.grounded, 0);
  }

  private mix(leg: number, share: number) {
    for (let start = 0; start < LEG_SIZE; start += 4) {
      const free = this.free.subarray(start, start + 4);
      const grounded = this.grounded.subarray(start, start + 4);
      this.rotations.set(qSlerp(free, grounded, share), leg * LEG_SIZE + start);
    }
  }
}

/**
 * Moves the target of a front foot so that it sweeps along the antenna, from its root to its tip.
 * Returns the share of this movement.
 */
function sweepAntenna(target: number[], leg: number, time: number, strength: number): number {
  const side = leg < 3 ? 1 : -1;
  const cycle = Math.sin(time * 2.6 + (side > 0 ? 0 : Math.PI));
  const share = strength * smooth(0.05, 0.45, cycle);
  const stroke = 0.5 + 0.5 * Math.sin(time * 9);
  target[0] = lerp(target[0]!, -1.12 - 0.42 * stroke, share);
  target[1] = lerp(target[1]!, 0.1 - 0.3 * stroke, share);
  target[2] = lerp(target[2]!, side * (0.13 + 0.07 * stroke), share);
  return share;
}
