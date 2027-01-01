// Flying: steering, dashing, guided landing, swimming on the pond and collisions.
import { Mode } from '../actions.ts';
import { Button, DASH, type MoveSpec, WORLD_HALF } from '../constants.ts';
import { clamp, lerp, smoothStep } from '../rng.ts';
import { HIVE } from '../world/landmarks.ts';
import { Hit, Surface } from '../world/surfaces.ts';
import {
  advance,
  alignHeading,
  type Body,
  CLIMB_FACTOR,
  FLOAT_HEIGHT,
  type MoveEnv,
  type MoveInput,
  SWIM_S,
  setSurface,
  shiftAlong,
  takeoff,
} from './body.ts';
import type { Wish } from './wish.ts';

/** From this distance to the edge of the world the wind pushes back (cm). */
const EDGE_MARGIN = 60;
/** Above this height the body is pushed down (cm). */
const CEILING = 640;
/** Falling speed of a body that cannot fly (cm/s). */
const SINK_SPEED = 16;
/** A sprinting body that hits a surface faster than this bounces off instead of landing (cm/s). */
const MAX_LANDING_SPEED = 58;
/**
 * A body lands without a key when it flies at least this steeply toward a surface (sine of the angle). In the narrow
 * lanes between the combs it slides along instead of sticking to them, unless it really heads for the comb.
 */
const LANDING_ANGLE = 0.12;
const LANDING_ANGLE_INSIDE = 0.5;
/** Distance at which the use key guides the body to a surface. */
const GUIDED_LANDING_REACH = 10;

/** Where the tunnel of the hive guides a flying body: from and to, seen from the middle of the hive (cm). */
const TUNNEL = [18, 68] as const;
/** The front wall of the hollow is here. Inside of it the tunnel draws from farther away than outside. */
const TUNNEL_WALL = 40;
const TUNNEL_REACH_INSIDE = 24;
const TUNNEL_REACH = 9;
/** Speed toward the middle for each cm beside it (1/s). */
const TUNNEL_PULL = 2.6;
/** cm/s */
const TUNNEL_MAX_PULL = 15;

/** Velocity the flight tends to, and how quickly (1/s). It is reused in every step. */
const target = { x: 0, y: 0, z: 0, response: 0 };
const wind = { x: 0, z: 0 };
/** Whether the body is on its way through the entrance: then it slides along the walls instead of landing on them. */
let isInTunnel = false;
const surface = new Hit();
const landingPlace = new Hit();

/** True while the body is in the fast part of a dash. */
export const isDashing = (body: Body, env: MoveEnv) => env.dash > 0 && body.rush > DASH.safe - DASH.time;

/** Starts a dash in the direction of the wish, or forward without one. A walking body takes off first. */
export function startDash(body: Body, spec: MoveSpec, input: MoveInput, wish: Wish, env: MoveEnv) {
  if (body.mode === Mode.walk) takeoff(body, 0.5);
  body.dash += env.dash;
  body.rush = DASH.safe;
  let { x, y, z } = wish;
  if (wish.strength < 0.15) {
    x = -Math.sin(input.yaw);
    y = 0.1;
    z = -Math.cos(input.yaw);
  }
  const length = Math.sqrt(x * x + y * y + z * z) || 1;
  const speed = spec.sprint * DASH.speed * env.speed;
  body.vx = (x / length) * speed;
  body.vy = (y / length) * speed * CLIMB_FACTOR;
  body.vz = (z / length) * speed;
  body.air = Math.max(body.air, 0.05);
}

/** @param inside how far the body is inside a nest, 0..1 */
export function stepFlight(
  body: Body,
  spec: MoveSpec,
  input: MoveInput,
  wish: Wish,
  env: MoveEnv,
  inside: number,
  dt: number,
) {
  const dashing = isDashing(body, env);
  steer(body, spec, input, wish, env, inside);
  if (dashing) keepDashing(body, spec, env);
  keepInsideWorld(body);
  // a swimming body is not pulled ashore: in the water the key belongs to someone who has to be saved
  if (input.btn & Button.use && body.air > 0.35 && !dashing && body.swim <= 0) guideLanding(body, spec, env);

  const share = 1 - Math.exp(-target.response * dt);
  body.vx += (target.x - body.vx) * share;
  body.vy += (target.y - body.vy) * share;
  body.vz += (target.z - body.vz) * share;
  advance(body, dt);
  body.hx = -Math.sin(input.yaw);
  body.hy = 0;
  body.hz = -Math.cos(input.yaw);
  body.nx = 0;
  body.ny = 1;
  body.nz = 0;

  touchWater(body, input, wish, env, dt);
  collide(body, spec, input, wish, env, inside, dashing);
}

// ---- target velocity ----

/**
 * Speed at which the wind carries a flying body. It is stronger higher up and does not blow inside the nests.
 * @param inside how far the body is inside a nest, 0..1
 */
export function readWind(body: Body, env: MoveEnv, inside: number, out: { x: number; z: number }) {
  const share = smoothStep(2, 40, body.y - env.world.height(body.x, body.z)) * (1 - inside);
  out.x = env.windX * share;
  out.z = env.windZ * share;
}

function steer(body: Body, spec: MoveSpec, input: MoveInput, wish: Wish, env: MoveEnv, inside: number) {
  const outsideSpeed = input.btn & Button.sprint ? spec.sprint : spec.cruise;
  const speed = lerp(outsideSpeed, spec.hop, inside) * env.speed;
  target.x = wish.x * speed;
  target.y = wish.y * speed * CLIMB_FACTOR;
  target.z = wish.z * speed;
  target.response = spec.accel * (wish.strength > 0.05 ? 1 : 0.85) + inside * 4;
  followTunnel(body, wish, env);
  readWind(body, env, inside, wind);
  target.x += wind.x;
  target.z += wind.z;
  if (!env.canFly) {
    target.y = -SINK_SPEED;
    target.x *= 0.5;
    target.z *= 0.5;
    target.response = 2.4;
  }
}

/** The entrance of the hive is narrow: who flies in or out is drawn to its middle instead of hitting the wall beside it. */
function followTunnel(body: Body, wish: Wish, env: MoveEnv) {
  isInTunnel = false;
  const depth = body.z - HIVE.z;
  if (depth <= TUNNEL[0] || depth >= TUNNEL[1]) return;
  const aside = body.x - HIVE.x;
  const above = body.y - (env.world.hiveY + HIVE.mouthY);
  const distance = Math.sqrt(aside * aside + above * above);
  const isInHollow = depth < TUNNEL_WALL;
  // In the hollow only a body on its way out is guided, one that comes home flies on to the combs.
  if (isInHollow && wish.z < 0.3) return;
  if (distance >= (isInHollow ? TUNNEL_REACH_INSIDE : TUNNEL_REACH)) return;
  isInTunnel = Math.abs(wish.z) > 0.3;
  const share = Math.abs(wish.z) * Math.min(1, (depth - TUNNEL[0]) / 6, (TUNNEL[1] - depth) / 6);
  const pull = Math.min(distance * TUNNEL_PULL, TUNNEL_MAX_PULL) * share;
  if (distance < 1e-6) return;
  target.x -= (aside / distance) * pull;
  target.y -= (above / distance) * pull;
}

/** A dash keeps its direction and its full speed. */
function keepDashing(body: Body, spec: MoveSpec, env: MoveEnv) {
  const speed = Math.sqrt(body.vx * body.vx + body.vy * body.vy + body.vz * body.vz) || 1;
  const factor = (spec.sprint * DASH.speed * env.speed) / speed;
  target.x = body.vx * factor;
  target.y = body.vy * factor;
  target.z = body.vz * factor;
  target.response = 10;
}

function keepInsideWorld(body: Body) {
  const limit = WORLD_HALF - EDGE_MARGIN;
  target.x -= Math.sign(body.x) * Math.max(0, Math.abs(body.x) - limit) * 1.6;
  target.z -= Math.sign(body.z) * Math.max(0, Math.abs(body.z) - limit) * 1.6;
  const aboveCeiling = body.y - CEILING;
  if (aboveCeiling > 0) target.y -= aboveCeiling;
}

/** "Land": guides the body to the nearest surface, and on a flower to the middle of its head. */
function guideLanding(body: Body, spec: MoveSpec, env: MoveEnv) {
  env.world.nearest(body.x, body.y, body.z, landingPlace);
  if (landingPlace.d >= GUIDED_LANDING_REACH || landingPlace.d <= spec.radius * 0.6) return;
  let x = -landingPlace.nx;
  let y = -landingPlace.ny;
  let z = -landingPlace.nz;
  let distance = landingPlace.d;
  if (landingPlace.tag === Surface.flower) {
    const flower = env.world.flowers[landingPlace.ref]!;
    const { nx, ny, nz } = flower;
    const toX = flower.x + nx * spec.stand - body.x;
    const toY = flower.y + ny * spec.stand - body.y;
    const toZ = flower.z + nz * spec.stand - body.z;
    const above = body.x * nx + body.y * ny + body.z * nz - (flower.x * nx + flower.y * ny + flower.z * nz);
    // From below or beside the head the way leads over its rim.
    const detour = above < spec.stand + 0.4 ? 3 : 0;
    x = toX + nx * detour;
    y = toY + ny * detour;
    z = toZ + nz * detour;
    distance = Math.sqrt(x * x + y * y + z * z) || 1e-6;
    x /= distance;
    y /= distance;
    z /= distance;
  }
  const speed = clamp(distance * 5 + 4, 6, 34);
  target.x = x * speed;
  target.y = y * speed;
  target.z = z * speed;
  target.response = 9;
}

// ---- water ----

function touchWater(body: Body, input: MoveInput, wish: Wish, env: MoveEnv, dt: number) {
  const waterY = env.world.water(body.x, body.z);
  if (body.y < waterY + FLOAT_HEIGHT && env.world.height(body.x, body.z) < waterY - 0.2) {
    body.y = waterY + FLOAT_HEIGHT;
    if (body.swim <= 0) body.swim = SWIM_S;
  }
  if (body.swim > 0) swim(body, waterY, input, wish, dt);
}

/** The body floats. It gets out after wishing upwards for long enough. */
function swim(body: Body, waterY: number, input: MoveInput, wish: Wish, dt: number) {
  const kept = Math.exp(-5 * dt);
  body.vx = body.vx * kept + wish.x * 4 * (1 - kept);
  body.vz = body.vz * kept + wish.z * 4 * (1 - kept);
  body.vy = 0;
  body.y = Math.max(body.y, waterY + FLOAT_HEIGHT);
  if (body.y > waterY + 1) {
    body.swim = 0;
    return;
  }
  body.y = waterY + FLOAT_HEIGHT;
  const wantsOut = input.btn & Button.up || wish.y > 0.5;
  if (!wantsOut) {
    body.swim = Math.min(SWIM_S, body.swim + dt * 0.5);
    return;
  }
  body.swim -= dt;
  if (body.swim <= 0) {
    body.swim = 0;
    body.vy = 24;
    body.y += 0.4;
  }
}

// ---- collisions ----

/** Lands on a surface or bounces off. Two rounds, because the first push can lead into another body. */
function collide(
  body: Body,
  spec: MoveSpec,
  input: MoveInput,
  wish: Wish,
  env: MoveEnv,
  inside: number,
  dashing: boolean,
) {
  for (let round = 0; round < 2; round++) {
    env.world.nearest(body.x, body.y, body.z, surface);
    if (surface.d >= spec.radius) return;
    const speedAway = body.vx * surface.nx + body.vy * surface.ny + body.vz * surface.nz;
    if (!dashing && wantsToLand(body, input, wish, env, inside, speedAway)) {
      body.swim = 0;
      land(body, spec.stand);
      return;
    }
    shiftAlong(body, surface, spec.radius - surface.d);
    if (speedAway < 0) {
      body.vx -= surface.nx * speedAway * 1.15;
      body.vy -= surface.ny * speedAway * 1.15;
      body.vz -= surface.nz * speedAway * 1.15;
    }
  }
}

function wantsToLand(
  body: Body,
  input: MoveInput,
  wish: Wish,
  env: MoveEnv,
  inside: number,
  speedAway: number,
): boolean {
  if (body.air <= 0.3) return false;
  // who cannot fly lands in any case, also while still trying to climb
  if (!env.canFly) return true;
  if (input.btn & Button.up) return false;
  if (input.btn & Button.sprint && speedAway < -MAX_LANDING_SPEED) return false;
  if (wish.strength < 0.1) return true;
  if (input.btn & (Button.use | Button.down | Button.attack)) return true;
  if (isInTunnel) return false;
  const towardSurface = -(wish.x * surface.nx + wish.y * surface.ny + wish.z * surface.nz);
  return towardSurface > lerp(LANDING_ANGLE, LANDING_ANGLE_INSIDE, inside);
}

/** Puts the body on `surface` and takes most of its speed. */
function land(body: Body, stand: number) {
  body.mode = Mode.walk;
  body.nx = surface.nx;
  body.ny = surface.ny;
  body.nz = surface.nz;
  const gap = surface.d - stand;
  body.x -= surface.nx * gap;
  body.y -= surface.ny * gap;
  body.z -= surface.nz * gap;
  setSurface(body, surface);
  body.air = 0;
  const speedAway = body.vx * surface.nx + body.vy * surface.ny + body.vz * surface.nz;
  body.vx = (body.vx - surface.nx * speedAway) * 0.12;
  body.vy = (body.vy - surface.ny * speedAway) * 0.12;
  body.vz = (body.vz - surface.nz * speedAway) * 0.12;
  alignHeading(body);
}
