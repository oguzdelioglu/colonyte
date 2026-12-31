// Position and rotation of the whole body: the state of the game plus hovering, steps, waggling and trembling.
import { Mode } from '../../../../shared/actions.ts';
import type { Frame } from '../../../../shared/carrying.ts';
import { type Quat, qBasis, qEuler, qMul, qRot, smooth, TAU } from '../../engine/math.ts';
import { hoverRoot } from '../hover.ts';
import { Ch } from './channels.ts';
import { type Moment, wobble } from './moment.ts';
import type { Posture } from './posture.ts';

/** Swings of the body per second in the waggle dance. */
export const WAGGLE_HZ = 13;
/** The hovering loop contains the pitch of the original scene, which is replaced by the channel. */
const HOVER_LOOP_PITCH = 0.27;

export class RootPose {
  /** matrix relative to the camera, column by column */
  readonly matrix = new Float32Array(16);
  /** rotation and position in the world */
  rotation: Quat = [0, 0, 0, 1];
  x = 0;
  y = 0;
  z = 0;
  /** angles of the posture, which the head compensates in part */
  roll = 0;
  pitch = 0;
  /** share of the hovering loop: 1 in the air without speed */
  hover = 0;
  /** share of the swinging by the steps */
  stepping = 0;
  /** current swing of the waggle dance */
  waggleSwing = 0;
  /** rotation of the posture without the heading, and the shift by hovering and steps, in the directions of the body */
  private tilt: Quat = [0, 0, 0, 1];
  private readonly shift: [number, number, number] = [0, 0, 0];

  /** gait: position in the cycle of the steps, 0..1. Then the camera position. */
  update(m: Moment, p: Posture, c: Float32Array, gait: number, cameraX: number, cameraY: number, cameraZ: number) {
    const { input, motion, plan, time } = m;
    const { mode, fx, fy, fz, ux, uy, uz } = input;
    const { flail } = p;
    const hover = m.flying ? 1 - smooth(0.05, 0.5, motion.pace) : 0;
    const loop = hoverRoot(time);
    const waggleSwing = p.waggle * Math.sin(time * TAU * WAGGLE_HZ);
    const tremble = p.shake ? Math.sin(time * 211) * p.shake : 0;
    const stepping = m.walking ? smooth(0.2, 1.5, motion.speed) : 0;
    const stepPhase = gait * TAU;

    let roll = c[Ch.roll]! + hover * loop[3];
    let yaw = c[Ch.yaw]! + hover * loop[4] + waggleSwing * 0.17;
    let pitch = c[Ch.pitch]! + hover * (loop[5] + HOVER_LOOP_PITCH);
    if (flail) {
      roll += flail * 0.5 * wobble(time * 5, 2);
      yaw += flail * 0.6 * wobble(time * 4.3, 5);
      pitch += flail * 0.45 * wobble(time * 5.7, 8);
    }
    pitch += tremble * 0.5;

    const onSurface = m.walking || mode === Mode.cling || mode === Mode.down || mode === Mode.dead;
    const shiftX = hover * loop[0];
    const shiftY =
      hover * loop[1] + c[Ch.lift]! * (onSurface ? 1 : 0) + stepping * 0.018 * Math.sin(2 * stepPhase) + tremble;
    const shiftZ = hover * loop[2] + c[Ch.side]! + waggleSwing * 0.07 + stepping * 0.03 * Math.sin(stepPhase);

    const heading = qBasis(-fx, -fy, -fz, ux, uy, uz, motion.leftX, motion.leftY, motion.leftZ);
    this.tilt = qEuler(roll, yaw + stepping * 0.05 * Math.sin(stepPhase + 0.6), pitch);
    this.rotation = qMul(heading, this.tilt);
    this.shift[0] = shiftX * plan.scale;
    this.shift[1] = shiftY * plan.scale;
    this.shift[2] = shiftZ * plan.scale;
    const shift = qRot(heading, ...this.shift);
    this.x = input.x + input.sx + shift[0]!;
    this.y = input.y + input.sy + shift[1]!;
    this.z = input.z + input.sz + shift[2]!;
    this.roll = roll;
    this.pitch = pitch;
    this.hover = hover;
    this.stepping = stepping;
    this.waggleSwing = waggleSwing;
    this.writeMatrix(this.x - cameraX, this.y - cameraY, this.z - cameraZ);
  }

  /** Turns the place and direction of the animal into those of the drawn body, which leans and sways. */
  lean(frame: Frame) {
    const { nx, ny, nz, hx, hy, hz } = frame;
    // left = up × forward
    const heading = qBasis(-hx, -hy, -hz, nx, ny, nz, ny * hz - nz * hy, nz * hx - nx * hz, nx * hy - ny * hx);
    const [x, y, z] = qRot(heading, ...this.shift) as [number, number, number];
    frame.x += x;
    frame.y += y;
    frame.z += z;
    const rotation = qMul(heading, this.tilt);
    [frame.hx, frame.hy, frame.hz] = qRot(rotation, -1, 0, 0) as [number, number, number];
    [frame.nx, frame.ny, frame.nz] = qRot(rotation, 0, 1, 0) as [number, number, number];
  }

  private writeMatrix(x: number, y: number, z: number) {
    const m = this.matrix;
    const [a, b, c, d] = this.rotation;
    m[0] = 1 - 2 * (b * b + c * c);
    m[1] = 2 * (a * b + c * d);
    m[2] = 2 * (a * c - b * d);
    m[3] = 0;
    m[4] = 2 * (a * b - c * d);
    m[5] = 1 - 2 * (a * a + c * c);
    m[6] = 2 * (b * c + a * d);
    m[7] = 0;
    m[8] = 2 * (a * c + b * d);
    m[9] = 2 * (b * c - a * d);
    m[10] = 1 - 2 * (a * a + b * b);
    m[11] = 0;
    m[12] = x;
    m[13] = y;
    m[14] = z;
    m[15] = 1;
  }
}
