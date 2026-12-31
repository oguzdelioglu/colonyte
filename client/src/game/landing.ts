// Finds the place where the bee would land: a flower or surface that the player looks at, or else the nearest one.

import type { Body } from '../../../shared/move.ts';
import { FLOWERS, type Flower, Hit, Surface } from '../../../shared/world.ts';
import type { GameClient } from './game.ts';

export interface Spot {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  /** Number of the flower, or -1. */
  id: number;
  /** Distance. */
  distance: number;
  /** Radius of its marker. */
  markerRadius: number;
}

/** Reach of the landing aid, and of the last steps toward a cell or a moving bee. */
export const LAND = 22;

const SURFACE_MARKER_RADIUS = 1.1;
/** Of the best flowers only this many are checked for a free line of flight. */
const MAX_CHECKED_FLOWERS = 4;
/** A flower with more than this many levels of nectar or pollen is worth a visit. */
const WORTHWHILE_LEVEL = 2;
const WATER_CLEARANCE = 0.2;
/** From this radius on a flower is a wall: whoever is behind it lands on its back, not in its middle. */
const LARGE_FLOWER = 8;

const nearestHit = new Hit();
const lookHit = new Hit();

/** Direction of the player's view. */
export function lookDirection({ yaw, pitch }: { yaw: number; pitch: number }): readonly [number, number, number] {
  const horizontal = Math.cos(pitch);
  return [-Math.sin(yaw) * horizontal, Math.sin(pitch), -Math.cos(yaw) * horizontal];
}

const flowerSpot = (flower: Flower, distance: number): Spot => ({
  x: flower.x,
  y: flower.y,
  z: flower.z,
  nx: flower.nx,
  ny: flower.ny,
  nz: flower.nz,
  id: flower.id,
  distance,
  markerRadius: Math.max(1, Math.min(3.2, flower.radius)),
});

const isBehind = ({ x, y, z, nx, ny, nz, radius }: Flower, body: Body) =>
  radius > LARGE_FLOWER && (body.x - x) * nx + (body.y - y) * ny + (body.z - z) * nz < 0;

/** The point of the surface that is nearest to (x, y, z), where `hit` was measured. */
const surfaceSpot = (x: number, y: number, z: number, hit: Hit, distance: number): Spot => ({
  x: x - hit.nx * hit.d,
  y: y - hit.ny * hit.d,
  z: z - hit.nz * hit.d,
  nx: hit.nx,
  ny: hit.ny,
  nz: hit.nz,
  id: -1,
  distance,
  markerRadius: SURFACE_MARKER_RADIUS,
});

interface Candidate {
  /** The lower the better. */
  cost: number;
  spot: Spot;
}

export function findLandingSpot(game: GameClient, body: Body): Spot | null {
  const { world } = game;
  const isInside = world.inHive(body.x, body.y, body.z) > 0.5 || world.inNest(body.x, body.y, body.z) > 0.5;
  const flower = isInside ? null : bestFlower(game, body);
  const surface = surfaceInView(game, body, isInside);
  const isSurfaceBetter = surface !== null && (flower === null || surface.cost < flower.cost);
  const best = (isSurfaceBetter ? surface : flower)?.spot ?? null;
  if (best && best.distance <= 13) return best;
  return muchNearerSpot(game, body, best) ?? best;
}

function bestFlower(game: GameClient, body: Body): Candidate | null {
  const { world, net, guide, input } = game;
  const [fx, fy, fz] = lookDirection(input);
  const goal = guide.step?.flower ?? -1;
  const candidates: Candidate[] = [];
  for (const flower of world.flowers) {
    if (!world.open[flower.species] || isBehind(flower, body)) continue;
    const x = flower.x - body.x;
    const y = flower.y - body.y;
    const z = flower.z - body.z;
    if (Math.abs(x) > LAND || Math.abs(z) > LAND || Math.abs(y) > LAND) continue;
    const distance = Math.hypot(x, y, z);
    if (distance > LAND) continue;
    const alignment = (x * fx + y * fy + z * fz) / (distance || 1);
    if (alignment < 0.6 && distance > 7) continue;
    const isWorthwhile = foodLevel(flower, net.flowers) > WORTHWHILE_LEVEL;
    const cost =
      (distance + 5) * (1 + 2.4 * (1 - alignment)) * (flower.id === goal ? 0.4 : 1) * (isWorthwhile ? 1 : 1.7);
    candidates.push({ cost, spot: flowerSpot(flower, distance) });
  }
  candidates.sort((a, b) => a.cost - b.cost);
  return candidates.slice(0, MAX_CHECKED_FLOWERS).find(({ spot }) => isReachable(game, body, spot)) ?? null;
}

/** Nectar or pollen of a flower, whichever is more, in levels from 0 to 15. */
function foodLevel(flower: Flower, levels: Uint8Array | null): number {
  const packed = levels ? levels[flower.id]! : 255;
  const species = FLOWERS[flower.species]!;
  return Math.max(species.nectar ? packed & 15 : 0, species.pollen ? packed >> 4 : 0);
}

/** Is there nothing but flowers in between? */
function isReachable({ world }: GameClient, body: Body, spot: Spot): boolean {
  const length = spot.distance - 2;
  if (!(length > 3)) return true;
  const dx = (spot.x - body.x) / spot.distance;
  const dy = (spot.y - body.y) / spot.distance;
  const dz = (spot.z - body.z) / spot.distance;
  const free = world.march(body.x, body.y, body.z, dx, dy, dz, length, 0.3, undefined, Surface.flower);
  return !(free < length - 1.5);
}

function surfaceInView({ world, input }: GameClient, body: Body, isInside: boolean): Candidate | null {
  const [fx, fy, fz] = lookDirection(input);
  const distance = world.march(body.x, body.y, body.z, fx, fy, fz, LAND, 0.2, lookHit);
  if (!(distance < LAND - 1) || lookHit.tag === Surface.flower) return null;
  const x = body.x + fx * distance;
  const y = body.y + fy * distance;
  const z = body.z + fz * distance;
  world.nearest(x, y, z, nearestHit);
  if (nearestHit.tag === Surface.flower || !(y > world.water(x, z) + WATER_CLEARANCE)) return null;
  return { cost: (distance + 5) * (isInside ? 1 : 1.5), spot: surfaceSpot(x, y, z, nearestHit, distance) };
}

/** What is right beside the bee wins over a spot far ahead. */
function muchNearerSpot({ world }: GameClient, body: Body, best: Spot | null): Spot | null {
  world.nearest(body.x, body.y, body.z, nearestHit);
  const distance = nearestHit.d;
  if (!(distance < 10) || (best && !(distance < best.distance * 0.45))) return null;
  if (!(body.y > world.water(body.x, body.z) + WATER_CLEARANCE)) return null;
  const flower = nearestHit.tag === Surface.flower ? world.flowers[nearestHit.ref] : null;
  return flower && !isBehind(flower, body)
    ? flowerSpot(flower, distance)
    : surfaceSpot(body.x, body.y, body.z, nearestHit, distance);
}
