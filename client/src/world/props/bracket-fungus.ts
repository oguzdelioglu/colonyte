import { lerp } from '../../../../shared/rng.ts';
import { Hit, type Prim, type World } from '../../../../shared/world.ts';
import type { MeshDetail } from './detail.ts';
import { oakDistance } from './hive-tree.ts';
import { Material } from './material.ts';
import type { SolidBuilder, Vec3 } from './mesh-builder.ts';
import { addTurnedBody, type Profile } from './shapes.ts';

/** `ref` of the fungus below the entrance of the hive, on which the bees land. */
const LANDING_BOARD_REF = 0;

/** Distance between the rings of the landing board. */
const BOARD_RING_DISTANCE = 0.62;

/** Vertices deeper than this in the trunk stay where they are and are hidden. */
const HIDDEN_DEPTH = -1.1;
const SURFACE_STEPS = 5;

/** Fungus on the hive tree. up: normal of its upper side */
export function addBracketFungus(
  builder: SolidBuilder,
  prim: Prim,
  up: Vec3,
  seed: number,
  world: World,
  detail: MeshDetail,
) {
  const radius = (prim.x1 - prim.x0) / 2 - 1;
  const isLandingBoard = prim.ref === LANDING_BOARD_REF;
  const firstVertex = builder.vertexCount;
  const profile: Profile = [
    [-0.9, 0.05],
    [-0.85, radius * 0.6],
    [-0.7, radius],
    [-0.2, radius + 0.75],
    [0.35, radius + 0.7],
    [0.75, radius * 0.95],
    [0.85, radius * 0.5],
    [0.95, 0.05],
  ];
  addTurnedBody(builder, {
    origin: [(prim.x0 + prim.x1) / 2, (prim.y0 + prim.y1) / 2, (prim.z0 + prim.z1) / 2],
    axis: up,
    profile: isLandingBoard ? subdivide(profile, detail.density) : profile,
    sides: detail.sides(isLandingBoard ? 112 : 44),
    material: Material.fungus,
    seed,
    hasFlatPattern: true,
    extra: radius / 30,
  });
  if (isLandingBoard) joinWithTrunk(builder, firstVertex, world);
  else for (let i = firstVertex; i < builder.vertexCount; i++) builder.setPatternY(i, 1);
}

/** Adds rings between the points of an outline. */
function subdivide(profile: Profile, density: number): Profile {
  const fine: Profile = profile.slice(0, 1);
  for (let i = 1; i < profile.length; i++) {
    const from = profile[i - 1]!;
    const to = profile[i]!;
    const count = Math.max(1, Math.round((Math.abs(to[1] - from[1]) / BOARD_RING_DISTANCE) * density));
    for (let step = 1; step <= count; step++)
      fine.push([lerp(from[0], to[0], step / count), lerp(from[1], to[1], step / count)]);
  }
  return fine;
}

/**
 * The landing board grows out of the trunk: its vertices are moved onto the common collision surface, those inside the
 * trunk are hidden. The y of the pattern is the share of the board on the surface, 0 hides it.
 */
function joinWithTrunk(builder: SolidBuilder, firstVertex: number, world: World) {
  const distanceTo = oakDistance(world);
  const hit = new Hit();
  for (let i = firstVertex; i < builder.vertexCount; i++) {
    let [x, y, z] = builder.positionOf(i);
    distanceTo(x, y, z, hit);
    if (!(hit.d > HIDDEN_DEPTH)) {
      builder.setPatternY(i, 0);
      continue;
    }
    for (let step = 0; step < SURFACE_STEPS; step++) {
      x -= hit.nx * hit.d;
      y -= hit.ny * hit.d;
      z -= hit.nz * hit.d;
      distanceTo(x, y, z, hit);
    }
    builder.moveVertex(i, [x, y, z], [hit.nx, hit.ny, hit.nz]);
    builder.setPatternY(i, world.landingBoardShare(x, y, z));
  }
}
