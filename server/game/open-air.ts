// Free places in the air for what a task puts there: traces of scent, lights, and the way of young bees.
import type { Rng } from '../../shared/rng.ts';
import { Hit, type World } from '../../shared/world.ts';

export type Place = [x: number, y: number, z: number];

/** They float at least so far above the ground or the water, and higher where something is in the way, in cm. */
const LOWEST = 15;
const LIFTS = [0, 5, 10, 15, 20, 25, 30] as const;
/** So much room there is around them, in cm. */
export const ROOM = 7;
/** And no web is nearer than this, in cm: whoever flies from one place to the next must not end in it. */
const AWAY_FROM_WEBS = 55;
/** How far a way bends to one side and then to the other one, as a share of the distance between two places, and how often a
 *  bend is tried. */
const BEND = [0.25, 0.65] as const;
const MOST_BENDS = 10;

const surface = new Hit();

export const isNearWeb = ({ webs }: World, x: number, z: number, distance: number = AWAY_FROM_WEBS) =>
  webs.some((web) => Math.hypot(web.x - x, web.z - z) < distance);

const lowestAbove = (world: World, x: number, z: number) => Math.max(world.height(x, z), world.water(x, z)) + LOWEST;

/** A free place above a point of the ground, not below `height`. Undefined: something is in the way up to the highest one. */
export function findRoom(world: World, x: number, z: number, height = Number.NEGATIVE_INFINITY): Place | undefined {
  if (isNearWeb(world, x, z)) return undefined;
  const lowest = Math.max(lowestAbove(world, x, z), height);
  const lift = LIFTS.find((above) => world.nearest(x, lowest + above, z, surface).d >= ROOM);
  return lift === undefined ? undefined : [x, lowest + lift, z];
}

/**
 * Places between two others, which are not among them: one behind the other, now to this side and now to that one. A way
 * that begins high up comes down little by little.
 */
export function layWay(world: World, rng: Rng, from: Readonly<Place>, to: Readonly<Place>, count: number): Place[] {
  const [alongX, down, alongZ] = [0, 1, 2].map((axis) => (to[axis]! - from[axis]!) / (count + 1)) as Place;
  const firstSide = rng.chance(0.5) ? 1 : -1;
  return Array.from({ length: count }, (_, index) => {
    const side = index % 2 ? firstSide : -firstSide;
    const x = from[0] + alongX * (index + 1);
    const y = from[1] + down * (index + 1);
    const z = from[2] + alongZ * (index + 1);
    for (let tries = 0; tries < MOST_BENDS; tries++) {
      const bend = side * rng.range(...BEND);
      const place = findRoom(world, x - alongZ * bend, z + alongX * bend, y);
      if (place) return place;
    }
    return [x, Math.max(y, lowestAbove(world, x, z)) + LIFTS.at(-1)!, z];
  });
}
