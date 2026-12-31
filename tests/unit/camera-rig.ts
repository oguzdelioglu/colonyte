// Drives the follow camera like the client does, frame by frame in the real world, and measures the picture.

import { wrapPi } from '../../client/src/engine/math.ts';
import { ChaseCam, openingX } from '../../client/src/game/camera.ts';
import { Predictor } from '../../client/src/game/predict.ts';
import { Mode } from '../../shared/actions.ts';
import { Button, MOVE } from '../../shared/constants.ts';
import { type Body, wishFrom } from '../../shared/move.ts';
import { Hit, Surface, World } from '../../shared/world.ts';

export const world = new World();
world.setSeason(1.35);
const nearest = new Hit();

export type Point = readonly [number, number, number];

export interface RigSetup {
  /** Width of the screen divided by its height. */
  aspect?: number;
  /** Camera distance chosen in the settings, 1 is the default. */
  reach?: number;
  fps?: number;
  kind?: number;
}

const WARM_UP_S = 0.6;
const DEFAULT_PITCH = -0.12;
/** Model scale of a bee; limits for other animals grow with theirs. */
const BEE_SCALE = 0.4;
/** Half the height of a 1080p screen: screen coordinates run from -1 to 1. */
const PIXELS_PER_UNIT = 540;

export class CameraRig {
  readonly predictor = new Predictor(world);
  readonly camera = new ChaseCam();
  /** What the player holds and where the player looks. */
  readonly input = { yaw: 0, pitch: DEFAULT_PITCH, forward: 0, right: 0, buttons: 0 };

  /** Measured frames, and how many of them had a problem. */
  frames = 0;
  /** Turns of the view that the player has not made, in total and against the player's own movement (rad). */
  ownTurn = 0;
  opposedTurn = 0;
  /** Fastest turn that the player has not made (rad/s). */
  fastestOwnTurn = 0;
  framesOutOfView = 0;
  framesHidden = 0;
  framesInsideObject = 0;
  framesTooClose = 0;
  jumps = 0;
  /** Largest camera step as a share of the allowed one. */
  largestJump = 0;
  /** Position of the bee on the screen in every measured frame. */
  screenPath: [number, number][] = [];

  private readonly setup: Required<RigSetup>;
  private randomState = 7;
  private time = 0;
  private lastLook = { yaw: 0, pitch: 0 };
  private lastOffset: Point = [0, 0, 0];
  private lastPosition: Point = [0, 0, 0];
  private isFirstFrame = true;

  constructor(setup: RigSetup) {
    this.setup = { aspect: 16 / 9, reach: 1, fps: 60, kind: 0, ...setup };
    this.camera.reach = this.setup.reach;
    this.predictor.ready = true;
    this.body.kind = this.setup.kind;
  }

  get body(): Body {
    return this.predictor.body;
  }

  /** Position of the camera relative to the bee as the player sees it. */
  get cameraOffset(): Point {
    const camera = this.camera.cam.pos;
    const bee = this.predictor.view;
    return [camera.x - bee.x, camera.y - bee.y, camera.z - bee.z];
  }

  private random() {
    this.randomState = (this.randomState * 1103515245 + 12345) & 0x7fffffff;
    return this.randomState / 0x7fffffff;
  }

  /** Puts the body at a place. In walking mode it is moved onto the nearest surface. */
  put(x: number, y: number, z: number, mode: number = Mode.fly) {
    const { body } = this;
    Object.assign(body, { x, y, z, mode, vx: 0, vy: 0, vz: 0, air: 1, nx: 0, ny: 1, nz: 0 });
    if (mode === Mode.walk) {
      world.nearest(x, y, z, nearest);
      const gap = nearest.d - MOVE[body.kind]!.stand;
      Object.assign(body, {
        x: x - nearest.nx * gap,
        y: y - nearest.ny * gap,
        z: z - nearest.nz * gap,
        nx: nearest.nx,
        ny: nearest.ny,
        nz: nearest.nz,
        prim: nearest.prim,
        tag: nearest.tag,
        ref: nearest.ref,
      });
    }
    return this;
  }

  /** Sets the view. Without a direction the player faces the surface the body stands on. */
  look(yaw = Math.atan2(this.body.nx, this.body.nz), pitch = DEFAULT_PITCH) {
    this.lastLook = { yaw, pitch };
    this.input.yaw = yaw;
    this.input.pitch = pitch;
    return this;
  }

  move(forward: number, right = 0, buttons = 0) {
    Object.assign(this.input, { forward, right, buttons });
    return this;
  }

  /** Runs for some seconds. As in reality the frame time varies and now and then a frame is dropped. */
  run(seconds: number, onFrame: (elapsed: number, dt: number) => void = () => {}) {
    const start = this.time;
    while (this.time < start + seconds) {
      const variation = 0.75 + 0.5 * this.random();
      const dropped = this.random() < 0.02 ? 2 : 1;
      const dt = (variation * dropped) / this.setup.fps;
      onFrame(this.time - start, dt);
      this.frame(dt);
    }
    return this;
  }

  /** The player looks all around, and up and down once. */
  lookAround(seconds: number, turnSpeed = 1.2, pitchRange = 1.4) {
    let lastPitch = 0;
    return this.run(seconds, (elapsed, dt) => {
      const pitch = pitchRange * Math.sin((elapsed / seconds) * Math.PI * 2);
      const { input } = this;
      input.yaw = wrapPi(input.yaw + turnSpeed * dt);
      input.pitch = Math.max(-1.5, Math.min(1.45, input.pitch + pitch - lastPitch));
      lastPitch = pitch;
    });
  }

  /** How much the bee trembles on the screen: its acceleration from frame to frame, in pixels at 1080p. */
  jitter() {
    const path = this.screenPath;
    const accelerations = path.slice(2).map(([x, y], i) => {
      const [middleX, middleY] = path[i + 1]!;
      const [firstX, firstY] = path[i]!;
      return Math.hypot(x - 2 * middleX + firstX, y - 2 * middleY + firstY);
    });
    return rootMeanSquare(accelerations) * PIXELS_PER_UNIT;
  }

  private frame(dt: number) {
    const { input } = this;
    const turned = Math.hypot(
      wrapPi(input.yaw - this.lastLook.yaw) * Math.cos(input.pitch),
      input.pitch - this.lastLook.pitch,
    );
    this.time += dt;
    this.moveBody(dt);
    const wanted = { yaw: input.yaw, pitch: input.pitch };
    this.moveCamera(dt);
    this.measureOwnTurn(wanted, dt);
    this.lastLook = { yaw: input.yaw, pitch: input.pitch };
    this.measure(dt, turned);
  }

  private moveBody(dt: number) {
    const { input } = this;
    const wish = [0, 0, 0];
    this.predictor.update(
      dt,
      () => {
        const climb = (input.buttons & Button.up ? 1 : 0) - (input.buttons & Button.down ? 1 : 0);
        wishFrom(this.body, input.forward, input.right, climb, input.yaw, input.pitch, wish);
        return { wx: wish[0]!, wy: wish[1]!, wz: wish[2]!, yaw: input.yaw, pitch: input.pitch, btn: input.buttons };
      },
      () => {},
    );
    this.predictor.pending.length = 0;
  }

  private moveCamera(dt: number) {
    const bee = this.predictor.view;
    const { cam } = this.camera;
    const indoors = Math.max(world.inHive(bee.x, bee.y, bee.z), world.inNest(bee.x, bee.y, bee.z));
    cam.aspect = this.setup.aspect;
    this.camera.update(bee, this.input, dt, world, MOVE[bee.kind]!.scale, indoors, cam.aspect);
    cam.update();
  }

  /** Compares the view after the camera has run with the one the player has asked for. */
  private measureOwnTurn(wanted: { yaw: number; pitch: number }, dt: number) {
    const { input, lastLook } = this;
    const share = Math.cos(input.pitch);
    const yaw = wrapPi(input.yaw - wanted.yaw) * share;
    const pitch = input.pitch - wanted.pitch;
    const size = Math.hypot(yaw, pitch);
    this.ownTurn += size;
    this.fastestOwnTurn = Math.max(this.fastestOwnTurn, size / dt);
    // at a limit the view may stop, but it must not move back
    const shownYaw = wrapPi(input.yaw - lastLook.yaw) * share;
    const shownPitch = input.pitch - lastLook.pitch;
    if (shownYaw * wrapPi(wanted.yaw - lastLook.yaw) < 0) this.opposedTurn += Math.abs(shownYaw);
    if (shownPitch * (wanted.pitch - lastLook.pitch) < 0) this.opposedTurn += Math.abs(shownPitch);
  }

  private measure(dt: number, turned: number) {
    const bee = this.predictor.view;
    const { cam } = this.camera;
    const { pos } = cam;
    const size = MOVE[bee.kind]!.scale / BEE_SCALE;
    // a bee in its cell is watched at the opening, not at its body
    const beeX = bee.mode === Mode.cell ? openingX(bee) : bee.x;
    const offset: Point = [pos.x - beeX, pos.y - bee.y, pos.z - bee.z];
    const distance = Math.hypot(...offset);
    const step = this.measureStep(offset, dt);
    this.lastOffset = offset;
    this.lastPosition = [pos.x, pos.y, pos.z];
    if (this.isFirstFrame || this.time < WARM_UP_S) {
      this.isFirstFrame = false;
      return;
    }

    this.frames++;
    const projected = cam.project(beeX, bee.y, bee.z, 2, 2);
    const screenX = projected ? projected[0] - 1 : 9;
    const screenY = projected ? 1 - projected[1] : 9;
    this.screenPath.push([screenX, screenY]);
    // a player who looks away from the surface sees with the eyes of the bee
    const isLookingAway = this.camera.lookingAway > 0;
    if (!isLookingAway && !this.camera.hide && Math.max(Math.abs(screenX), Math.abs(screenY)) > 0.95)
      this.framesOutOfView++;
    if (!isLookingAway && distance < 1.4 * size) this.framesTooClose++;
    if (this.isBeeHidden(beeX, size)) this.framesHidden++;
    world.nearest(pos.x, pos.y, pos.z, nearest, Surface.flower);
    if (nearest.d < 0.08 || pos.y < world.water(pos.x, pos.z) + 0.1) this.framesInsideObject++;

    // what the eye notices is the size of a jump in relation to the distance
    const allowed =
      (0.095 * Math.max(distance / size, 3.5) + 16 * dt) * size * Math.max(1, this.setup.reach * 0.8) +
      turned * distance * 1.3;
    this.largestJump = Math.max(this.largestJump, step / allowed);
    if (step > allowed) this.jumps++;
  }

  /** Movement of the camera since the last frame that the flight of the bee does not explain. */
  private measureStep(offset: Point, dt: number) {
    const { pos } = this.camera.cam;
    const { vx, vy, vz } = this.predictor.view;
    const [lastX, lastY, lastZ] = this.lastPosition;
    const relativeToBee = Math.hypot(...offset.map((value, axis) => value - this.lastOffset[axis]!));
    const inWorld = Math.hypot(pos.x - lastX, pos.y - lastY, pos.z - lastZ);
    return Math.min(relativeToBee, Math.max(0, inWorld - Math.hypot(vx, vy, vz) * dt));
  }

  /** Is there an object between the bee and the camera? */
  private isBeeHidden(beeX: number, size: number) {
    const { pos } = this.camera.cam;
    const bee = this.predictor.view;
    const x = beeX + bee.nx * 0.3 * size;
    const y = bee.y + bee.ny * 0.3 * size;
    const z = bee.z + bee.nz * 0.3 * size;
    const dx = pos.x - x;
    const dy = pos.y - y;
    const dz = pos.z - z;
    const length = Math.hypot(dx, dy, dz) || 1;
    const free = world.march(x, y, z, dx / length, dy / length, dz / length, length, 0.03, undefined, Surface.flower);
    return free < length - 0.2;
  }
}

export const rootMeanSquare = (values: number[]) =>
  Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
