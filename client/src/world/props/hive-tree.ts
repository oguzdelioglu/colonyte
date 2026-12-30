// The tree of the hive: trunk, the room inside, and the entrance.
import { lerp, smoothStep, TAU, valueNoise } from '../../../../shared/rng.ts';
import { HIVE, Hit, oakRadius, type World } from '../../../../shared/world.ts';
import { BARK_DEPTH, barkRelief } from './bark.ts';
import type { MeshDetail } from './detail.ts';
import { Material } from './material.ts';
import { SolidBuilder } from './mesh-builder.ts';
import { addRoundedBox, addTurnedBody, GROOVE_SHADE, UP } from './shapes.ts';

const oakBark = barkRelief(11, 1, BARK_DEPTH);

const groundHeight = (world: World) => world.hiveY - HIVE.chamberY;

/** Distance function of the trunk, together with everything that is grown onto it. */
export const oakDistance = (world: World) => world.prims.find((prim) => prim.draw?.type === 'oak')!.distance;

/** Up to this height the trunk has relief as geometry. */
const DETAILED_TRUNK_HEIGHT = 150;

export function buildTrunk(world: World, detail: MeshDetail): SolidBuilder {
  const builder = new SolidBuilder();
  const addSection = (heights: number[], sides: number) =>
    addTurnedBody(builder, {
      origin: [HIVE.x, groundHeight(world), HIVE.z],
      axis: UP,
      profile: heights.map((height) => [height, oakRadius(height)]),
      sides,
      material: Material.oak,
      seed: 0.3,
      relief: oakBark,
    });
  const lowerHeights: number[] = [];
  for (let height = -26; height < DETAILED_TRUNK_HEIGHT; height += (height < 20 ? 2.2 : 3) / detail.density)
    lowerHeights.push(height);
  lowerHeights.push(DETAILED_TRUNK_HEIGHT);
  addSection(lowerHeights, detail.sides(230));
  const upperHeights: number[] = [];
  for (let height = DETAILED_TRUNK_HEIGHT; height <= HIVE.top; height += 16) upperHeights.push(height);
  addSection(upperHeights, detail.sides(72));
  return builder;
}

export function buildRoom(world: World, detail: MeshDetail): SolidBuilder {
  const builder = new SolidBuilder();
  addRoundedBox(builder, {
    center: [HIVE.x, world.hiveY, HIVE.z],
    halfSize: [HIVE.hx, HIVE.hy, HIVE.hz],
    round: HIVE.round,
    material: Material.hive,
    seed: 0.2,
    segments: detail.sides(16),
    isInward: true,
    openness: 0.8,
    relief: (x, y, z) =>
      0.45 * valueNoise(x / 7 + 40, y / 9 + z / 8 + 40, 5) + 0.25 * valueNoise(x / 2.6 + z / 3 + 40, y / 3 + 40, 6),
  });
  return builder;
}

/** A ring of rays that start on the axis of the tunnel. */
interface RayRing {
  /** start, distance from the axis of the trunk */
  z: number;
  /** angle between the rays and the axis of the tunnel */
  angle: number;
  /** The first and the last ring are pushed into the wall to hide the edge of the mesh. */
  isSunk: boolean;
}

/**
 * From the room through the tunnel to the bark around the lip. The number of rings does not depend on the quality: with
 * fewer rings dropLongTriangles would also drop the real wall of the tunnel.
 */
function entranceRings(): RayRing[] {
  const rings: RayRing[] = [];
  const addFan = (count: number, z: number, fromAngle: number, toAngle: number) => {
    for (let i = 0; i <= count; i++) rings.push({ z, angle: lerp(fromAngle, toAngle, i / count), isSunk: false });
  };
  addFan(12, 26, 1.13, 0.42);
  for (let z = 38; z < 56; z += 1.75) rings.push({ z, angle: TAU / 4, isSunk: false });
  addFan(32, 68, Math.PI - 0.38, Math.PI - 0.88);
  // the outer rings start further away: from near by the rays would miss the trunk
  addFan(20, 80, Math.PI - 0.44, Math.PI - 0.64);
  rings[0]!.isSunk = true;
  rings[rings.length - 1]!.isSunk = true;
  return rings;
}

const SINK_DEPTH = 1.3;
const MAX_RAY_STEPS = 120;
const MAX_RAY_LENGTH = 90;
/** A ray has arrived when it is this near to the surface. */
const RAY_PRECISION = 0.003;
const MAX_EDGE_LENGTH = 3;

/** Lip, tunnel and its opening into the room. Found with rays on the collision surface: what the bee stands on is what one sees. */
export function buildEntrance(world: World, detail: MeshDetail): SolidBuilder {
  const builder = new SolidBuilder();
  const distanceTo = oakDistance(world);
  const hit = new Hit();
  const mouthY = world.hiveY + HIVE.mouthY;
  const rings = entranceRings();
  const sides = detail.sides(104);

  /** Follows a ray to the surface and returns its length; the surface is then in `hit`. */
  const castRay = (startZ: number, dx: number, dy: number, dz: number): number => {
    let length = 0;
    for (let step = 0; step < MAX_RAY_STEPS; step++) {
      distanceTo(HIVE.x + dx * length, mouthY + dy * length, HIVE.z + startZ + dz * length, hit);
      if (hit.d < RAY_PRECISION || length > MAX_RAY_LENGTH) break;
      length += hit.d * 0.9;
    }
    return length;
  };

  const vertexAt = (column: number, row: number) => {
    const angle = (column / sides) * TAU;
    const ring = rings[row]!;
    const dx = Math.cos(angle) * Math.sin(ring.angle);
    const dy = Math.sin(angle) * Math.sin(ring.angle);
    const dz = Math.cos(ring.angle);
    const length = castRay(ring.z, dx, dy, dz);
    const x = dx * length;
    const y = mouthY + dy * length;
    const z = ring.z + dz * length;
    const tunnelRadius = Math.hypot(x, dy * length);
    const height = y - groundHeight(world);
    const trunkAngle = Math.PI + Math.atan2(x, z);
    const trunkRadius = oakRadius(height);
    // outside: bark, but not on the landing board; inside: a smooth wall
    const isOutside = z > 50;
    const boardShare = isOutside ? world.landingBoardShare(HIVE.x + x, y, HIVE.z + z) : 0;
    const barkShare = isOutside ? smoothStep(9, 11.4, tunnelRadius) * (1 - smoothStep(0, 0.3, boardShare)) : 0;
    const barkDepth = oakBark(trunkAngle, height, trunkRadius) * barkShare;
    const wallDepth =
      (1 - barkShare) *
      (1 - smoothStep(0, 0.4, boardShare)) *
      0.16 *
      valueNoise(Math.cos(angle) * 3 + 9, Math.sin(angle) * 3 + z * 0.4 + 9, 8);
    const sinkDepth = ring.isSunk ? SINK_DEPTH : 0;
    const depth = barkDepth + wallDepth + sinkDepth;
    return builder.addVertex({
      position: [HIVE.x + x - hit.nx * depth, y - hit.ny * depth, HIVE.z + z - hit.nz * depth],
      normal: [hit.nx, hit.ny, hit.nz],
      openness: 1 - (depth - sinkDepth) * GROOVE_SHADE,
      pattern: [trunkAngle * trunkRadius, height, boardShare],
      material: Material.gate,
      seed: 0.4,
    });
  };
  builder.addGrid(sides, rings.length - 1, vertexAt);
  builder.dropLongTriangles(MAX_EDGE_LENGTH);
  return builder;
}
