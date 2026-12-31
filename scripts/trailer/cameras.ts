// The cameras of the trailer. These functions run in the page: they are sent there as source text (see `inPage`), so
// they only use their parameters, `optics` and what the page offers.
import type { Optics } from './optics.ts';

declare const optics: Optics;

export type Point = [x: number, y: number, z: number];

export interface Move {
  /** Position of the camera and the point it looks at, at the beginning and at the end. */
  from: Point;
  to?: Point;
  look: Point;
  lookTo?: Point;
  /** Field of view for wide pictures (radians), at the beginning and at the end. */
  fov: number;
  fovTo?: number;
  /** Seconds of the video until the camera has arrived. */
  seconds: number;
  /** Shape of the movement; default: soft beginning and end. */
  pace?: 'even' | 'ease' | 'easeOut' | 'easeIn';
  aperture?: number;
  /** What is sharp; default: the point it looks at. */
  focus?: Point;
  /** How much a hand shakes the camera (cm). */
  shake?: number;
  roll?: number;
  rollTo?: number;
  /** See `Optics.frame`. */
  aside?: number;
  lift?: number;
  liftTall?: number;
  zoomTall?: number;
  /** What is different in tall formats. */
  tall?: Partial<Omit<Move, 'tall' | 'seconds'>>;
  /** Time of day and season in the picture. */
  day?: number;
  season?: number;
}

/**
 * Follows the player. The axes: ahead (in the direction of the flight), up, and to the right.
 * @param yaw direction of the flight
 */
export function followView({ predictor, scene }: any, seconds: number, yaw: number, move: Move) {
  if (move.day !== undefined) scene.force.day = move.day;
  if (move.season !== undefined) scene.force.season = move.season;
  const { x, y, z } = predictor.view;
  const aheadX = -Math.sin(yaw);
  const aheadZ = -Math.cos(yaw);
  const place = ([ahead, up, right]: Point): Point => [
    x + aheadX * ahead - aheadZ * right,
    y + up,
    z + aheadZ * ahead + aheadX * right,
  ];
  return optics.travel(move, seconds, place);
}

/** The player from any side. The axes: in front of its face, up, and to its right. */
export function playerView({ predictor, scene }: any, seconds: number, move: Move) {
  if (move.day !== undefined) scene.force.day = move.day;
  const { x, y, z, hx, hz } = predictor.view;
  const length = Math.hypot(hx, hz) || 1;
  const aheadX = hx / length;
  const aheadZ = hz / length;
  return optics.travel(move, seconds, ([ahead, up, right]) => [
    x + aheadX * ahead - aheadZ * right,
    y + up,
    z + aheadZ * ahead + aheadX * right,
  ]);
}

/**
 * The player on a comb or in a cell. The axes: away from the comb, up, and along the comb.
 * In a cell the bee looks out of it, on the comb the surface faces the camera.
 */
export function combView({ predictor, scene }: any, seconds: number, move: Move) {
  if (move.day !== undefined) scene.force.day = move.day;
  const { x, y, z, nx, hx, mode } = predictor.view;
  const isInCell = mode === 5 || Math.abs(nx) < 0.5;
  const out = Math.sign(isInCell ? hx : nx) || 1;
  return optics.travel(move, seconds, ([away, up, along]) => [x + out * away, y + up, z + along]);
}

/** A place in the world. The heights count from the given level, or from the ground and the water. */
export function placeView({ world, scene }: any, seconds: number, origin: Point | 'gate' | 'ground', move: Move) {
  if (move.day !== undefined) scene.force.day = move.day;
  if (move.season !== undefined) scene.force.season = move.season;
  return optics.travel(move, seconds, ([x, y, z]) => {
    if (origin === 'gate') return [x, world.hiveY - 16 + y, z - 640];
    if (origin === 'ground') return [x, Math.max(world.height(x, z), world.water(x, z)) + y, z];
    return [origin[0] + x, origin[1] + y, origin[2] + z];
  });
}

/**
 * A creature of this kind. The axes: in front of it, up, and to its right. `isFixed`: the camera keeps the place and the
 * direction that the creature had at the beginning.
 */
export function creatureView(game: any, seconds: number, kind: number, move: Move, isFixed = false) {
  const { scene, predictor, net } = game;
  if (move.day !== undefined) scene.force.day = move.day;
  if (move.season !== undefined) scene.force.season = move.season;
  const memory = game.shotMemory;
  let creature = isFixed && memory?.kind === kind && seconds > memory.seconds ? memory.creature : null;
  if (!creature) {
    let nearest = 1e9;
    for (const [id, remote] of net.remotes) {
      const seen = remote.net.kind === kind && game.seen(id);
      if (!seen) continue;
      const { x, y, z } = predictor.view;
      const distance = Math.hypot(seen.x - x, seen.y - y, seen.z - z);
      if (distance < nearest) {
        nearest = distance;
        creature = { x: seen.x, y: seen.y, z: seen.z, hx: seen.hx, hz: seen.hz };
      }
    }
  }
  if (!creature) return null;
  game.shotMemory = { kind, seconds, creature };
  const { x, y, z, hx, hz } = creature;
  const length = Math.hypot(hx, hz) || 1;
  const aheadX = hx / length;
  const aheadZ = hz / length;
  return optics.travel(move, seconds, ([ahead, up, right]) => [
    x + aheadX * ahead - aheadZ * right,
    y + up,
    z + aheadZ * ahead + aheadX * right,
  ]);
}

/** All named players together. The axes: ahead (in the direction of the flight), up, and to the right. */
export function groupView(game: any, seconds: number, yaw: number, move: Move) {
  const { predictor, scene, net } = game;
  if (move.day !== undefined) scene.force.day = move.day;
  const players = [predictor.view];
  for (const [id, remote] of net.remotes) {
    const seen = remote.net.kind === 0 && !(remote.net.flags & 1) && game.seen(id);
    if (seen) players.push(seen);
  }
  const middle = (axis: 'x' | 'y' | 'z') => players.reduce((sum, player) => sum + player[axis], 0) / players.length;
  const [x, y, z] = [middle('x'), middle('y'), middle('z')];
  const aheadX = -Math.sin(yaw);
  const aheadZ = -Math.cos(yaw);
  return optics.travel(move, seconds, ([ahead, up, right]) => [
    x + aheadX * ahead - aheadZ * right,
    y + up,
    z + aheadZ * ahead + aheadX * right,
  ]);
}

/** Over the shoulder of the player at the nearest creature of a kind. The axes: towards it, up, and to the right. */
export function duelView(game: any, seconds: number, kind: number, move: Move) {
  const { predictor, scene, net } = game;
  if (move.day !== undefined) scene.force.day = move.day;
  const { x, y, z } = predictor.view;
  let nearest: any = null;
  let nearestDistance = 1e9;
  for (const [id, remote] of net.remotes) {
    const seen = remote.net.kind === kind && game.seen(id);
    if (!seen) continue;
    const distance = Math.hypot(seen.x - x, seen.y - y, seen.z - z);
    if (distance < nearestDistance) [nearest, nearestDistance] = [seen, distance];
  }
  if (!nearest) return null;
  const wanted = Math.atan2(nearest.z - z, nearest.x - x);
  // the camera follows a little late, and stays where it is when the creature passes the player
  const memory = seconds > 0 && game.shotMemory?.kind === kind ? game.shotMemory : { kind, seconds: 0, angle: wanted };
  const difference = Math.atan2(Math.sin(wanted - memory.angle), Math.cos(wanted - memory.angle));
  const isClose = nearestDistance < 7;
  if (!isClose) memory.angle += difference * (1 - Math.exp(-9 * (seconds - memory.seconds)));
  memory.seconds = seconds;
  game.shotMemory = memory;
  const [aheadX, aheadZ] = [Math.cos(memory.angle), Math.sin(memory.angle)];
  return optics.travel(move, seconds, ([ahead, up, right]) => [
    x + aheadX * ahead - aheadZ * right,
    y + up,
    z + aheadZ * ahead + aheadX * right,
  ]);
}
