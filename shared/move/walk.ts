// Walking. The body follows the level at which it stands above the surface, so it rounds edges and corners by itself.
import { Mode } from '../actions.ts';
import { Button, type MoveSpec } from '../constants.ts';
import { clamp } from '../rng.ts';
import { Hit, Surface } from '../world/surfaces.ts';
import {
  advance,
  alignHeading,
  type Body,
  FLOAT_HEIGHT,
  type MoveEnv,
  type MoveInput,
  SWIM_S,
  setSurface,
  takeoff,
} from './body.ts';
import type { Wish } from './wish.ts';

/** Farther than this above its standing height the body has lost the surface. */
const GRIP = 1.4;
/** Largest correction of the height in one step. */
const MAX_CORRECTION = 0.6;

const surface = new Hit();

/** @param inside how far the body is inside a nest, 0..1 */
export function stepWalk(
  body: Body,
  spec: MoveSpec,
  input: MoveInput,
  wish: Wish,
  env: MoveEnv,
  inside: number,
  dt: number,
) {
  if (input.btn & Button.up && env.canFly && body.air > 0.12) {
    takeoff(body, inside > 0.5 ? 0.45 : 1);
    return;
  }
  // The part of the wish that lies in the surface.
  const intoSurface = wish.x * body.nx + wish.y * body.ny + wish.z * body.nz;
  const dx = wish.x - body.nx * intoSurface;
  const dy = wish.y - body.ny * intoSurface;
  const dz = wish.z - body.nz * intoSurface;
  const speed = (input.btn & Button.sprint ? spec.run : spec.walk) * env.speed;
  accelerate(body, dx * speed, dy * speed, dz * speed, dt);
  advance(body, dt);

  env.world.nearest(body.x, body.y, body.z, surface);
  if (surface.d > spec.stand + GRIP) {
    loseGrip(body, env);
    return;
  }
  const gap = clamp(surface.d - spec.stand, -MAX_CORRECTION, MAX_CORRECTION);
  body.x -= surface.nx * gap;
  body.y -= surface.ny * gap;
  body.z -= surface.nz * gap;
  followNormal(body, dt);
  setSurface(body, surface);
  turn(body, dx, dy, dz, dt);
  alignHeading(body);
  enterWater(body, env);
}

/** Changes the velocity towards the wanted one and keeps it in the plane of the surface. */
function accelerate(body: Body, vx: number, vy: number, vz: number, dt: number) {
  const share = 1 - Math.exp(-13 * dt);
  body.vx += (vx - body.vx) * share;
  body.vy += (vy - body.vy) * share;
  body.vz += (vz - body.vz) * share;
  const speedAway = body.vx * body.nx + body.vy * body.ny + body.vz * body.nz;
  body.vx -= body.nx * speedAway;
  body.vy -= body.ny * speedAway;
  body.vz -= body.nz * speedAway;
}

function loseGrip(body: Body, env: MoveEnv) {
  if (env.canFly) {
    body.mode = Mode.fly;
    body.air = 0.2;
  } else {
    body.mode = Mode.down;
  }
}

/** Turns the body smoothly to the normal of the surface below. */
function followNormal(body: Body, dt: number) {
  const share = 1 - Math.exp(-15 * dt);
  body.nx += (surface.nx - body.nx) * share;
  body.ny += (surface.ny - body.ny) * share;
  body.nz += (surface.nz - body.nz) * share;
  const length = Math.sqrt(body.nx * body.nx + body.ny * body.ny + body.nz * body.nz);
  if (length < 0.05) {
    body.nx = surface.nx;
    body.ny = surface.ny;
    body.nz = surface.nz;
  } else {
    body.nx /= length;
    body.ny /= length;
    body.nz /= length;
  }
}

/** Turns the facing direction towards the direction of walking. */
function turn(body: Body, dx: number, dy: number, dz: number, dt: number) {
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (length <= 0.15) return;
  let x = dx / length;
  let y = dy / length;
  let z = dz / length;
  const alignment = body.hx * x + body.hy * y + body.hz * z;
  const share = (1 - Math.exp(-11 * dt)) * (alignment < -0.6 ? 1.6 : 1);
  if (alignment < -0.94) {
    // Straight back: swerve to one side, otherwise the body would not know which way to turn.
    x += (body.ny * body.hz - body.nz * body.hy) * 0.6;
    y += (body.nz * body.hx - body.nx * body.hz) * 0.6;
    z += (body.nx * body.hy - body.ny * body.hx) * 0.6;
  }
  body.hx += (x - body.hx) * share;
  body.hy += (y - body.hy) * share;
  body.hz += (z - body.hz) * share;
}

/** Walking into the pond makes the body float, also down the stalk of a reed. */
function enterWater(body: Body, env: MoveEnv) {
  const waterY = env.world.water(body.x, body.z);
  if (body.y >= waterY + 0.05 || (body.tag !== Surface.ground && body.tag !== Surface.reed)) return;
  body.mode = Mode.fly;
  body.y = waterY + FLOAT_HEIGHT;
  body.swim = SWIM_S;
  body.air = 0;
}
