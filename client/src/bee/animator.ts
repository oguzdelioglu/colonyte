// Animation of an animal in layers: posture in flight, wings, legs with inverse kinematics, springs of antennae and
// abdomen, actions. There are no loops: everything follows from speed, acceleration, surface and action, and springs
// connect it.
import type { Frame } from '../../../shared/carrying.ts';
import { clamp, TAU } from '../engine/math.ts';
import { ACTION_POSTURES, idleGroom } from './animator/actions.ts';
import { Antennae } from './animator/antennae.ts';
import { Abdomen, poseBaskets, poseHead, poseMouth } from './animator/body.ts';
import { Ch, Channels } from './animator/channels.ts';
import type { Ground } from './animator/feet.ts';
import type { AnimInput } from './animator/input.ts';
import { Legs } from './animator/legs.ts';
import { Moment } from './animator/moment.ts';
import { nextWingPhase, writeParameters } from './animator/parameters.ts';
import type { BodyPlan } from './animator/plan.ts';
import { applyMode, flinch, Posture } from './animator/posture.ts';
import { RootPose } from './animator/root.ts';
import { type LegRest, legRest } from './ik.ts';
import { Pose, type Skeleton } from './rig.ts';

export type { Ground } from './animator/feet.ts';
export { AnimInput } from './animator/input.ts';
export { BEE_PLAN, type BodyPlan, HORNET_PLAN } from './animator/plan.ts';

/** Longer frames are treated as this long, in seconds. */
const MAX_DT = 0.05;

/** An animal that stands still longer than this grooms itself now and then. */
const IDLE_SECONDS = 3;
const IDLE_SPEED = 0.25;
/** Within each cycle the animal grooms itself between these times, in seconds. */
const IDLE_CYCLE = 11;
const GROOM_FROM = 7.6;
const GROOM_UNTIL = 10.4;

export class Animator {
  pose = new Pose();
  sk: Skeleton;
  plan: BodyPlan;
  legs: LegRest[];
  /** values of the channels */
  channelValues: Float32Array;
  /** matrix of the body relative to the camera, column by column */
  root: Float32Array;
  /** measured slip of the feet, in world units */
  slip = 0;
  private channels = new Channels();
  private posture = new Posture(this.channels.target);
  private rootPose = new RootPose();
  private abdomen = new Abdomen();
  private antennae = new Antennae();
  private moment: Moment;
  private limbs: Legs;
  private wingPhase: number;
  private idleTime = 0;
  /** The next frame has nothing to follow and jumps to its posture. */
  private first = true;

  constructor(sk: Skeleton, plan: BodyPlan, seed = 0) {
    this.sk = sk;
    this.plan = plan;
    this.legs = legRest(sk);
    this.channelValues = this.channels.value;
    this.root = this.rootPose.matrix;
    this.moment = new Moment(plan, seed * 12.9898);
    this.limbs = new Legs(plan, sk, this.legs);
    this.wingPhase = (seed * 2.399) % TAU;
    this.channelValues[Ch.amp] = 1;
  }

  reset() {
    this.first = true;
    this.limbs.feet.planted = false;
  }

  /**
   * Calculates the pose and writes it to `data`; `off` is the start of the row.
   * cx, cy, cz: centre of the drawing (position of the camera).
   */
  update(
    input: AnimInput,
    dt: number,
    time: number,
    cx: number,
    cy: number,
    cz: number,
    data: Float32Array,
    off: number,
    ground: Ground | null,
  ) {
    const { moment, posture, rootPose, pose, channelValues: c, limbs } = this;
    moment.update(input, Math.min(dt, MAX_DT), time, this.first);
    this.choosePosture();
    if (this.first) this.channels.snap();
    else this.channels.follow(moment.dt, posture.urgency);
    this.first = false;

    rootPose.update(moment, posture, c, limbs.feet.gait, cx, cy, cz);
    pose.reset();
    this.abdomen.update(pose, moment, posture, c, rootPose);
    poseHead(pose, moment, c, rootPose);
    poseMouth(pose, moment.time, c);
    this.antennae.update(pose, moment, posture, c);
    poseBaskets(pose, input.pollen);
    limbs.update(moment, posture, c, rootPose, ground);
    pose.solve(this.sk, this.root, this.plan.scale, data, off, limbs.rotations);
    if (limbs.feet.planted && moment.walking)
      this.slip = Math.max(this.slip, limbs.feet.measureSlip(data, off, cx, cy, cz));

    this.wingPhase = nextWingPhase(this.wingPhase, moment);
    writeParameters(data, off, moment, posture, c, this.wingPhase);
  }

  /** See `RootPose.lean`: for those that sit on this body. */
  lean(frame: Frame) {
    this.rootPose.lean(frame);
  }

  /** Sets the targets of the channels: movement mode, action and gaze. */
  private choosePosture() {
    const { moment, posture } = this;
    const { act, lookYaw, lookPitch } = moment.input;
    const { target } = posture;
    posture.clear();
    applyMode(posture, moment);
    const applyAction = ACTION_POSTURES[act];
    if (applyAction) applyAction(posture, moment);
    else this.applyIdle();
    flinch(posture, moment);
    target[Ch.headY]! += clamp(lookYaw, -0.6, 0.6);
    target[Ch.headP]! -= clamp(lookPitch, -0.5, 0.5) * 0.7;
  }

  private applyIdle() {
    const { moment, posture } = this;
    if (!moment.walking || moment.motion.speed >= IDLE_SPEED) {
      this.idleTime = 0;
      return;
    }
    this.idleTime += moment.dt;
    const inCycle = (this.idleTime + moment.seed) % IDLE_CYCLE;
    if (this.idleTime > IDLE_SECONDS && inCycle > GROOM_FROM && inCycle < GROOM_UNTIL) idleGroom(posture);
  }
}
