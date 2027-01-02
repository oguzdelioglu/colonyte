// Movement shared by the animals of the wild.
import { Kind, MOVE } from '../../shared/constants.ts';
import type { Body } from '../../shared/move.ts';
import { Hit, Surface, type World } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import { dropToGround } from './placement.ts';

const surface = new Hit();
/** No animal flies lower above the water than this, in cm. */
const ABOVE_WATER = 4;

/** Turns the animal towards a direction along its surface; amount: 0 not at all, 1 at once. */
export function turnTo(animal: Entity, x: number, y: number, z: number, amount: number) {
  const { body } = animal;
  const intoSurface = x * body.nx + y * body.ny + z * body.nz;
  x -= body.nx * intoSurface;
  y -= body.ny * intoSurface;
  z -= body.nz * intoSurface;
  const length = Math.hypot(x, y, z);
  if (length < 1e-3) return;
  body.hx += (x / length - body.hx) * amount;
  body.hy += (y / length - body.hy) * amount;
  body.hz += (z / length - body.hz) * amount;
  const headingLength = Math.hypot(body.hx, body.hy, body.hz) || 1;
  body.hx /= headingLength;
  body.hy /= headingLength;
  body.hz /= headingLength;
}

export function standStill(body: Body) {
  body.vx = 0;
  body.vy = 0;
  body.vz = 0;
}

/** Walks along the surface towards a point. Returns the distance before this step. */
export function crawl(
  world: World,
  animal: Entity,
  targetX: number,
  targetY: number,
  targetZ: number,
  speed: number,
  dt: number,
): number {
  const { body } = animal;
  let x = targetX - body.x;
  let y = targetY - body.y;
  let z = targetZ - body.z;
  const distance = Math.hypot(x, y, z);
  const intoSurface = x * body.nx + y * body.ny + z * body.nz;
  x -= body.nx * intoSurface;
  y -= body.ny * intoSurface;
  z -= body.nz * intoSurface;
  const length = Math.hypot(x, y, z);
  if (length < 0.05) {
    standStill(body);
    return distance;
  }
  const step = Math.min(speed * dt, length);
  body.vx = (x / length) * speed;
  body.vy = (y / length) * speed;
  body.vz = (z / length) * speed;
  body.x += (x / length) * step;
  body.y += (y / length) * step;
  body.z += (z / length) * step;
  turnTo(animal, x, y, z, 1 - Math.exp(-9 * dt));
  stayOnSurface(world, animal, dt);
  return distance;
}

/**
 * Moves an animal in the air by its velocity, and keeps it away from every surface and above the water. Returns the surface
 * that was in its way. `ignored`: what it flies through, by its tag.
 */
export function flyOn(world: World, { body }: Entity, clearance: number, dt: number, ignored = -1): Hit | null {
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  body.z += body.vz * dt;
  world.nearest(body.x, body.y, body.z, surface, ignored);
  const push = clearance - surface.d;
  if (push > 0) {
    body.x += surface.nx * push;
    body.y += surface.ny * push;
    body.z += surface.nz * push;
  }
  body.y = Math.max(body.y, world.water(body.x, body.z) + ABOVE_WATER);
  return push > 0 ? surface : null;
}

/** Keeps the feet on the ground and leans the body along the slope. */
export function stayOnSurface(world: World, animal: Entity, dt: number) {
  const { body, kind } = animal;
  const { stand } = MOVE[kind]!;
  // large animals walk between the flowers instead of climbing them
  const ignoredSurface = kind === Kind.lizard || kind === Kind.mantis ? Surface.flower : -1;
  world.nearest(body.x, body.y, body.z, surface, ignoredSurface);
  if (surface.d > stand + 3) {
    const [groundX, groundY] = dropToGround(world, body.x, body.z, stand, 6);
    body.x = groundX;
    body.y += (groundY - body.y) * Math.min(1, dt * 12);
    world.nearest(body.x, body.y, body.z, surface, ignoredSurface);
  } else {
    const gap = surface.d - stand;
    body.x -= surface.nx * gap;
    body.y -= surface.ny * gap;
    body.z -= surface.nz * gap;
  }
  const lean = 1 - Math.exp(-10 * dt);
  body.nx += (surface.nx - body.nx) * lean;
  body.ny += (surface.ny - body.ny) * lean;
  body.nz += (surface.nz - body.nz) * lean;
  const normalLength = Math.hypot(body.nx, body.ny, body.nz) || 1;
  body.nx /= normalLength;
  body.ny /= normalLength;
  body.nz /= normalLength;
  body.tag = surface.tag;
  body.ref = surface.ref;
}
