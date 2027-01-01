// Prediction of the player's own bee: input takes effect at once, corrections of the server fade in unnoticed.

import { Mode } from '../../../shared/actions.ts';
import { DASH, DT, SNAP_EVERY } from '../../../shared/constants.ts';
import { type Body, copyBody, type MoveEnv, newBody, stepMove } from '../../../shared/move.ts';
import { Flag, type NetInput, quantInput, type SelfState } from '../../../shared/protocol.ts';
import type { World } from '../../../shared/world.ts';

const SEQUENCE_MASK = 65535;
const HALF_SEQUENCE = 32768;
/** Inputs that wait for the answer of the server: three seconds. */
const MAX_PENDING = 90;
const MAX_FRAME_SECONDS = 0.25;
/** A larger correction is a jump to another place and does not fade in. */
const MAX_SMOOTHED_ERROR = 14;
const ERROR_FADE_RATE = 9;
/** Without a new position the bee drifts on for this long. */
const MAX_DRIFT_SECONDS = 0.25;
/** A longer way between two positions is a jump, not movement. */
const MAX_DRIFT_STEP = 12;

/** Last position of a carried bee, and the speed at which it is carried. */
interface Drift {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
}

const SNAPSHOTS_PER_SECOND = 1 / (SNAP_EVERY * DT);
/** Share of the newly measured speed in the drift. */
const DRIFT_ADAPTION = 0.6;
const adaptSpeed = (speed: number, step: number) => speed + (step * SNAPSHOTS_PER_SECOND - speed) * DRIFT_ADAPTION;

/** Seconds that a dash takes to recharge, 0 when the bee cannot dash. */
function dashCooldown(flags: number): number {
  if (!(flags & Flag.dash)) return 0;
  return flags & Flag.quick ? DASH.quick : DASH.cool;
}

function applyState(body: Body, state: SelfState) {
  body.kind = state.kind;
  body.mode = state.mode;
  body.x = state.x;
  body.y = state.y;
  body.z = state.z;
  body.vx = state.vx;
  body.vy = state.vy;
  body.vz = state.vz;
  body.nx = state.nx;
  body.ny = state.ny;
  body.nz = state.nz;
  body.hx = state.hx;
  body.hy = state.hy;
  body.hz = state.hz;
  body.air = state.air;
  body.swim = state.swim;
  body.dash = state.dash;
  body.rush = state.rush;
}

export class Predictor {
  /** State after the last full tick. */
  body: Body = newBody();
  /** What is drawn: between two ticks, with the rest of the last correction. */
  view: Body = newBody();
  pending: NetInput[] = [];
  env: MoveEnv;
  ready = false;
  /** Largest correction so far, for measurements. */
  worst = 0;
  corrections = 0;
  frozen = false;
  private sequence = 0;
  /** Time since the last full tick. */
  private accumulated = 0;
  private errorX = 0;
  private errorY = 0;
  private errorZ = 0;
  private currentInput: NetInput = { seq: 0, wx: 0, wy: 0, wz: 0, yaw: 0, pitch: 0, btn: 0 };
  /**
   * While the bee is carried, clings to a hornet or wrestles, only the server knows its place, 15 times a second.
   * The frames between continue at the last speed, otherwise the camera would shake in steps.
   */
  private drift: Drift | null = null;

  constructor(world: World) {
    this.env = { world, speed: 1, windX: 0, windZ: 0, canFly: true, dash: 0, isTwice: false };
  }

  reset() {
    this.pending = [];
    this.ready = false;
    this.clearError();
    this.drift = null;
  }

  private clearError() {
    this.errorX = 0;
    this.errorY = 0;
    this.errorZ = 0;
  }

  /** Advances by one frame and sends the input of every tick that is complete. */
  update(dt: number, read: () => Omit<NetInput, 'seq'>, send: (input: NetInput) => void) {
    if (!this.ready) return;
    this.accumulated += Math.min(dt, MAX_FRAME_SECONDS);
    this.currentInput = quantInput({ seq: 0, ...read() });
    while (this.accumulated >= DT) {
      this.accumulated -= DT;
      this.stepTick(send);
    }
    this.stepDrift(dt);
    copyBody(this.view, this.body);
    if (!this.frozen) stepMove(this.view, this.currentInput, this.env, this.accumulated);
    this.fadeError(dt);
  }

  private stepTick(send: (input: NetInput) => void) {
    this.sequence = (this.sequence + 1) & SEQUENCE_MASK;
    const input = { ...this.currentInput, seq: this.sequence };
    this.pending.push(input);
    send(input);
    if (this.pending.length > MAX_PENDING) this.pending.shift();
    stepMove(this.body, input, this.env, DT);
  }

  private stepDrift(dt: number) {
    const { drift, body } = this;
    if (!drift) return;
    drift.age += dt;
    if (!(drift.age < MAX_DRIFT_SECONDS)) return;
    body.x += drift.vx * dt;
    body.y += drift.vy * dt;
    body.z += drift.vz * dt;
  }

  private fadeError(dt: number) {
    const rest = Math.exp(-ERROR_FADE_RATE * dt);
    this.errorX *= rest;
    this.errorY *= rest;
    this.errorZ *= rest;
    this.view.x += this.errorX;
    this.view.y += this.errorY;
    this.view.z += this.errorZ;
  }

  /** Takes over the state of the server and repeats the inputs that it does not know yet. */
  reconcile(state: SelfState) {
    const { body, env } = this;
    env.speed = state.speed;
    env.windX = state.windX;
    env.windZ = state.windZ;
    env.canFly = (state.flags & Flag.canFly) !== 0;
    const { x: oldX, y: oldY, z: oldZ } = body;
    const wasReady = this.ready;
    if (!this.ready) {
      this.sequence = state.ack;
      this.pending = [];
      this.ready = true;
    }
    this.dropAcknowledged(state.ack);
    applyState(body, state);
    env.dash = dashCooldown(state.flags);
    env.isTwice = (state.flags & Flag.twice) !== 0;
    this.followCarrier(state);
    for (const input of this.pending) stepMove(body, input, env, DT);
    if (wasReady) this.absorbError(oldX - body.x, oldY - body.y, oldZ - body.z);
    else copyBody(this.view, body);
  }

  private dropAcknowledged(acknowledged: number) {
    const { pending } = this;
    while (pending.length && ((acknowledged - pending[0]!.seq) & SEQUENCE_MASK) < HALF_SEQUENCE) pending.shift();
  }

  private followCarrier(state: SelfState) {
    if (state.mode !== Mode.held && state.mode !== Mode.cling && state.mode !== Mode.grapple) {
      this.drift = null;
      return;
    }
    const { x, y, z } = state;
    const last = this.drift;
    const isContinued = last !== null && Math.hypot(x - last.x, y - last.y, z - last.z) < MAX_DRIFT_STEP;
    this.drift = {
      x,
      y,
      z,
      vx: isContinued ? adaptSpeed(last.vx, x - last.x) : 0,
      vy: isContinued ? adaptSpeed(last.vy, y - last.y) : 0,
      vz: isContinued ? adaptSpeed(last.vz, z - last.z) : 0,
      age: 0,
    };
  }

  private absorbError(dx: number, dy: number, dz: number) {
    const error = Math.hypot(dx, dy, dz);
    if (error > 1e-4) this.corrections++;
    this.worst = Math.max(this.worst, error);
    if (error > MAX_SMOOTHED_ERROR) {
      this.clearError();
      return;
    }
    this.errorX += dx;
    this.errorY += dy;
    this.errorZ += dz;
  }
}
