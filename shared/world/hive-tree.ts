// The hive tree: trunk, hollow, entrance tunnel, combs and bracket fungi.
import { clamp } from '../rng.ts';
import type { World } from '../world.ts';
import { COMB, COMB_BOTTOM, HIVE, LANDING_BOARD, LIP } from './landmarks.ts';
import { box, boxDistance, carve, dish, smoothUnion } from './sdf.ts';
import { FAR, Hit, Surface } from './surfaces.ts';
import { oakRadius } from './trees.ts';

/** Half size of the box around the tree. */
const TREE_EXTENT = 96;
/** The hollow and the tunnel are within this distance above and below the middle of the hollow. */
const HOLLOW_EXTENT = 60;
/** Lip and landing board are within this distance around the axis of the tunnel, outside of this plane. */
const MOUTH_RADIUS = 34;
const MOUTH_FROM_Z = 40;
/** The tunnel begins in the hollow and ends outside as a shallow trough on the landing board. */
const TUNNEL_FROM_Z = 24;
const TUNNEL_TO_Z = 62.5;
/** Width of the rounded transitions. */
const LIP_JOIN = 2.6;
const TUNNEL_JOIN = 5;
const HOLLOW_EDGE = 2.4;
/** The trunk is slightly conical, so the horizontal distance overestimates the true one. */
const TAPER_CORRECTION = 0.985;

/** Meaning of `ref` on a fungus. */
const LANDING_BOARD_REF = 0;
const FUNGUS_REF = 1;
/** Other fungi on the trunk: [direction, height above the ground, radius]. */
const FUNGI = [
  [0.9, 34, 10],
  [2.2, 52, 8],
  [3.9, 40, 11],
  [5.2, 150, 9],
  [1.2, 170, 8],
] as const;

const cavity = new Hit();
const part = new Hit();
const trunk = new Hit();

// Points below are relative to the middle of the hollow.

const isNearMouth = (dx: number, dy: number, dz: number) =>
  dz > MOUTH_FROM_Z && dx * dx + (dy - HIVE.mouthY) * (dy - HIVE.mouthY) < MOUTH_RADIUS * MOUTH_RADIUS;

/** The trunk and, near the mouth, the lip around the entrance; the cavities are not cut out yet. */
function barkDistance(dx: number, dy: number, dz: number, nearMouth: boolean, out: Hit) {
  const fromAxis = Math.sqrt(dx * dx + dz * dz) || 1e-9;
  out.d = (fromAxis - oakRadius(dy + HIVE.chamberY)) * TAPER_CORRECTION;
  out.nx = dx / fromAxis;
  out.ny = 0;
  out.nz = dz / fromAxis;
  if (!nearMouth) return;
  const ey = dy - HIVE.mouthY;
  const fromTunnel = Math.sqrt(dx * dx + ey * ey) || 1e-9;
  const outward = fromTunnel - LIP.R;
  const forward = dz - LIP.z;
  const length = Math.sqrt(outward * outward + forward * forward) || 1e-9;
  part.d = length - LIP.r;
  part.nx = (dx * outward) / fromTunnel / length;
  part.ny = (ey * outward) / fromTunnel / length;
  part.nz = forward / length;
  smoothUnion(out, part, LIP_JOIN);
}

/** The hollow and the tunnel, which opens into the hollow like a funnel. */
function cavityDistance(dx: number, dy: number, dz: number, out: Hit) {
  boxDistance(dx, dy, dz, HIVE.hx - HIVE.round, HIVE.hy - HIVE.round, HIVE.hz - HIVE.round, HIVE.round, out);
  const ey = dy - HIVE.mouthY;
  const ez = dz - clamp(dz, TUNNEL_FROM_Z, TUNNEL_TO_Z);
  const length = Math.sqrt(dx * dx + ey * ey + ez * ez) || 1e-9;
  part.d = length - HIVE.mouthR;
  part.nx = dx / length;
  part.ny = ey / length;
  part.nz = ez / length;
  smoothUnion(out, part, TUNNEL_JOIN);
}

/** Adds the hive tree and sets `world.shelfShare`. */
export function addHiveTree(world: World) {
  const hollowY = world.hiveY;
  const groundY = hollowY - HIVE.chamberY;
  const boardNormal = { nx: 0, ny: 0.995, nz: 0.1 };
  const board = dish(
    Surface.fungus,
    LANDING_BOARD_REF,
    {
      cx: HIVE.x,
      cy: hollowY + HIVE.mouthY + LANDING_BOARD.y,
      cz: HIVE.z + LANDING_BOARD.z,
      ...boardNormal,
      radius: LANDING_BOARD.r,
      curve: -0.03,
      halfThickness: 0.9,
    },
    { type: 'fungus', n: [boardNormal.nx, boardNormal.ny, boardNormal.nz] },
  );

  world.landingBoardShare = (x, y, z) => {
    const dx = x - HIVE.x;
    const dy = y - hollowY;
    const dz = z - HIVE.z;
    if (!isNearMouth(dx, dy, dz)) return 0;
    barkDistance(dx, dy, dz, true, trunk);
    board.distance(x, y, z, part);
    return clamp(0.5 + (0.5 * (trunk.d - part.d)) / LANDING_BOARD.join);
  };

  world.add({
    tag: Surface.oak,
    ref: 0,
    x0: HIVE.x - TREE_EXTENT,
    x1: HIVE.x + TREE_EXTENT,
    y0: groundY - 20,
    y1: groundY + HIVE.top,
    z0: HIVE.z - TREE_EXTENT,
    z1: HIVE.z + TREE_EXTENT,
    draw: { type: 'oak' },
    distance(x, y, z, out) {
      const dx = x - HIVE.x;
      const dy = y - hollowY;
      const dz = z - HIVE.z;
      const nearMouth = isNearMouth(dx, dy, dz);
      barkDistance(dx, dy, dz, nearMouth, out);
      out.tag = Surface.oak;
      if ((out.d > 1 && !nearMouth) || Math.abs(dy) > HOLLOW_EXTENT) return;
      if (nearMouth) {
        board.distance(x, y, z, part);
        if (part.d < out.d) out.tag = Surface.fungus;
        smoothUnion(out, part, LANDING_BOARD.join);
      }
      cavityDistance(dx, dy, dz, cavity);
      if (-cavity.d > out.d) out.tag = Surface.hive;
      carve(out, cavity, HOLLOW_EDGE);
    },
  });
  addCombs(world);
  // Only for drawing: the collision with the board is part of the trunk.
  world.add({
    ...board,
    distance(_x, _y, _z, out) {
      out.d = FAR;
    },
  });
  addFungi(world, groundY);
}

function addCombs(world: World) {
  for (let comb = 0; comb < COMB.count; comb++) {
    const measures = {
      cx: HIVE.x + (comb - 1) * COMB.gap,
      cy: world.hiveY + (COMB.top + COMB_BOTTOM) / 2,
      cz: HIVE.z,
      hx: COMB.halfT,
      hy: (COMB.top - COMB_BOTTOM) / 2,
      hz: COMB.halfZ,
      yaw: 0,
      round: 0.35,
    };
    world.add(box(Surface.comb, comb, measures, { type: 'comb' }));
  }
}

function addFungi(world: World, groundY: number) {
  for (const [direction, height, radius] of FUNGI) {
    const fromAxis = oakRadius(height) - 1;
    const cos = Math.cos(direction);
    const sin = Math.sin(direction);
    const nx = cos * 0.1;
    const ny = 0.99;
    const nz = sin * 0.1;
    const measures = {
      cx: HIVE.x + cos * fromAxis,
      cy: groundY + height,
      cz: HIVE.z + sin * fromAxis,
      nx,
      ny,
      nz,
      radius,
      curve: -0.05,
      halfThickness: 0.8,
    };
    world.add(dish(Surface.fungus, FUNGUS_REF, measures, { type: 'fungus', n: [nx, ny, nz] }));
  }
}
