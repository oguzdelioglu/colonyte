// State of a moving body and what every way of moving needs.
import { Mode } from '../actions.ts';
import { type Hit, Surface } from '../world/surfaces.ts';
import type { World } from '../world.ts';

export interface Body {
  /** See `Kind`. */
  kind: number;
  /** See `Mode`. */
  mode: number;
  /** Position (cm). */
  x: number;
  y: number;
  z: number;
  /** Velocity (cm/s). */
  vx: number;
  vy: number;
  vz: number;
  /** Normal of the surface; points up in flight. */
  nx: number;
  ny: number;
  nz: number;
  /** Direction the body faces. */
  hx: number;
  hy: number;
  hz: number;
  /** Time since taking off (s). */
  air: number;
  /** Time until the body gets out of the water (s); 0 is dry. */
  swim: number;
  /** Time until the dash is fully recharged (s); it is highest when a dash begins. */
  dash: number;
  /** Time for which the dash still makes untouchable (s), see `DASH.safe`. Its first part is the fast one. */
  rush: number;
  /** The surface below, as in `Hit`. */
  prim: number;
  tag: number;
  ref: number;
}

export interface MoveInput {
  /** Direction and strength of the wish to move, in the world. */
  wx: number;
  wy: number;
  wz: number;
  /** View angles (radians). */
  yaw: number;
  pitch: number;
  /** Pressed buttons, see `Button`. */
  btn: number;
}

export interface MoveEnv {
  world: World;
  /** Factor on the speed: load, wear and wetness. */
  speed: number;
  windX: number;
  windZ: number;
  canFly: boolean;
  /** Seconds that a dash takes to recharge; 0: cannot dash. */
  dash: number;
  /** A second dash is possible while the first one recharges. */
  isTwice: boolean;
}

/** Upward speed is slower than horizontal speed by this factor. */
export const CLIMB_FACTOR = 0.8;
/** Time it takes to get out of the water (s). */
export const SWIM_S = 1.3;
/** Height at which a body floats above the water. */
export const FLOAT_HEIGHT = 0.3;

export const newBody = (kind = 0): Body => ({
  kind,
  mode: Mode.fly,
  x: 0,
  y: 60,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  nx: 0,
  ny: 1,
  nz: 0,
  hx: 0,
  hy: 0,
  hz: -1,
  air: 1,
  swim: 0,
  dash: 0,
  rush: 0,
  prim: -1,
  tag: Surface.ground,
  ref: -1,
});
export const copyBody = (target: Body, source: Body) => Object.assign(target, source);

/** Moves the body by its velocity. */
export function advance(body: Body, dt: number) {
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  body.z += body.vz * dt;
}

/** Moves the body along the normal of the surface. */
export function shiftAlong(body: Body, hit: Hit, distance: number) {
  body.x += hit.nx * distance;
  body.y += hit.ny * distance;
  body.z += hit.nz * distance;
}

/** Remembers which surface the body is on. */
export function setSurface(body: Body, hit: Hit) {
  body.prim = hit.prim;
  body.tag = hit.tag;
  body.ref = hit.ref;
}

/** Turns the facing direction into the plane of the surface. */
export function alignHeading(body: Body) {
  const { nx, ny, nz } = body;
  const intoSurface = body.hx * nx + body.hy * ny + body.hz * nz;
  let x = body.hx - nx * intoSurface;
  let y = body.hy - ny * intoSurface;
  let z = body.hz - nz * intoSurface;
  let length = Math.sqrt(x * x + y * y + z * z);
  if (length < 0.05) {
    // The body faces the surface: take the upward direction instead.
    x = -nx * ny;
    y = 1 - ny * ny;
    z = -nz * ny;
    length = Math.sqrt(x * x + y * y + z * z);
    if (length < 0.05) {
      // The surface is horizontal: take the x axis.
      x = 1 - nx * nx;
      y = -ny * nx;
      z = -nz * nx;
      length = Math.sqrt(x * x + y * y + z * z) || 1;
    }
  }
  body.hx = x / length;
  body.hy = y / length;
  body.hz = z / length;
}

/** Leaves the surface. @param strength 1 is a normal jump */
export function takeoff(body: Body, strength = 1) {
  body.mode = Mode.fly;
  body.vx = body.vx * 0.7 + body.nx * 20 * strength;
  body.vy = body.vy * 0.7 + body.ny * 20 * strength + 5 * strength;
  body.vz = body.vz * 0.7 + body.nz * 20 * strength;
  body.nx = 0;
  body.ny = 1;
  body.nz = 0;
  body.air = 0;
  body.prim = -1;
}

/** Direction of the view: yaw 0 is north (-z), a positive pitch looks up. */
export const lookDir = (yaw: number, pitch: number, out: number[] = []) => {
  const horizontal = Math.cos(pitch);
  out[0] = -Math.sin(yaw) * horizontal;
  out[1] = Math.sin(pitch);
  out[2] = -Math.cos(yaw) * horizontal;
  return out;
};
