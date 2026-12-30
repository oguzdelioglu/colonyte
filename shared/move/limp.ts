// The injured and the dead: they fall and come to rest on a surface. The injured can crawl very slowly.
import { Mode } from '../actions.ts';
import type { MoveSpec } from '../constants.ts';
import { lerp } from '../rng.ts';
import { Hit } from '../world/surfaces.ts';
import { advance, alignHeading, type Body, type MoveEnv, setSurface, shiftAlong } from './body.ts';
import type { Wish } from './wish.ts';

/** Fall (cm/s²) and its highest speed (cm/s). */
const GRAVITY = 110;
const MAX_FALL_SPEED = 75;
/** Crawling speed of the injured (cm/s). */
const CRAWL_SPEED = 0.9;

const surface = new Hit();

export function stepLimp(body: Body, spec: MoveSpec, wish: Wish, env: MoveEnv, dt: number) {
  env.world.nearest(body.x, body.y, body.z, surface);
  const waterY = env.world.water(body.x, body.z);
  if (surface.d > spec.stand + 0.25 && body.y > waterY + 0.3) fall(body, spec, env, waterY, dt);
  else crawl(body, spec, wish, dt);
}

function fall(body: Body, spec: MoveSpec, env: MoveEnv, waterY: number, dt: number) {
  body.vy -= GRAVITY * dt;
  const kept = Math.exp(-1.2 * dt);
  body.vx *= kept;
  body.vz *= kept;
  body.vy = Math.max(body.vy * Math.exp(-0.6 * dt), -MAX_FALL_SPEED);
  body.x += body.vx * dt;
  body.y = Math.max(body.y + body.vy * dt, waterY + 0.25);
  body.z += body.vz * dt;
  env.world.nearest(body.x, body.y, body.z, surface);
  if (surface.d >= spec.stand) return;
  shiftAlong(body, surface, spec.stand - surface.d);
  body.vx *= 0.3;
  body.vz *= 0.3;
  body.vy = 0;
}

function crawl(body: Body, spec: MoveSpec, wish: Wish, dt: number) {
  const speed = body.mode === Mode.down ? CRAWL_SPEED : 0;
  const intoSurface = wish.x * surface.nx + wish.y * surface.ny + wish.z * surface.nz;
  body.vx = (wish.x - surface.nx * intoSurface) * speed;
  body.vy = (wish.y - surface.ny * intoSurface) * speed;
  body.vz = (wish.z - surface.nz * intoSurface) * speed;
  advance(body, dt);
  const share = 1 - Math.exp(-8 * dt);
  if (surface.d < spec.stand + 0.3) {
    const gap = surface.d - spec.stand;
    body.x -= surface.nx * gap * share;
    body.y -= surface.ny * gap * share;
    body.z -= surface.nz * gap * share;
  }
  body.nx = lerp(body.nx, surface.nx, share);
  body.ny = lerp(body.ny, surface.ny, share);
  body.nz = lerp(body.nz, surface.nz, share);
  const length = Math.sqrt(body.nx * body.nx + body.ny * body.ny + body.nz * body.nz) || 1;
  body.nx /= length;
  body.ny /= length;
  body.nz /= length;
  setSurface(body, surface);
  alignHeading(body);
}
