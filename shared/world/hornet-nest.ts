// The nest of the hornets: a hollow log with paper combs. It is open at one end.
import type { World } from '../world.ts';
import { NEST } from './landmarks.ts';
import { capsule, dish, invert } from './sdf.ts';
import { Hit, Surface } from './surfaces.ts';

/** Half sizes of the box around the log. */
const LOG_EXTENT = { x: 82, y: 34, z: 60 } as const;
/** Thickness of the closed end. */
const END_THICKNESS = 6;
/** The cavity reaches this far beyond the open end. */
const OPENING = 30;

/** Meaning of `ref` on paper. */
const COMB_REF = 0;
const PEDICEL_REF = 1;
/** Paper combs: [position along the axis, height above the axis, radius]. */
const PAPER_COMBS = [
  [-44, 7, 15],
  [-14, 9, 13],
  [-30, -5, 14],
] as const;
/** Paper stalks that hold the combs to the ceiling and to each other: [position along the axis, sideways, lower end, upper end]. */
const PEDICELS = [
  [-24, 6, 9.6, 21],
  [-51, -5, 7.6, 21.2],
  [-38, 4, -4.4, 6.4],
  [-21, -5, -4.4, 8.4],
] as const;
const PEDICEL_RADIUS = 0.7;

/** The queried point in the frame of the log. It is reused, so that queries do not allocate. */
const local = {
  along: 0,
  fromAxis: 0,
  /** Unit vector from the axis to the point. */
  rx: 0,
  ry: 0,
  rz: 0,
};
const cavity = new Hit();

function toLocal(dx: number, dy: number, dz: number) {
  const along = dx * NEST.ax + dy * NEST.ay + dz * NEST.az;
  const rx = dx - NEST.ax * along;
  const ry = dy - NEST.ay * along;
  const rz = dz - NEST.az * along;
  const fromAxis = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1e-9;
  local.along = along;
  local.fromAxis = fromAxis;
  local.rx = rx / fromAxis;
  local.ry = ry / fromAxis;
  local.rz = rz / fromAxis;
}

/** Distance from the `local` point to a rounded cylinder on the axis of the log. */
function cylinderDistance(radius: number, from: number, to: number, round: number, out: Hit) {
  const { along, fromAxis, rx, ry, rz } = local;
  const { ax, ay, az } = NEST;
  const middle = (from + to) / 2;
  const beyondSide = fromAxis - radius + round;
  const beyondEnd = Math.abs(along - middle) - (to - from) / 2 + round;
  const sign = along < middle ? -1 : 1;
  if (beyondSide > 0 && beyondEnd > 0) {
    const length = Math.sqrt(beyondSide * beyondSide + beyondEnd * beyondEnd);
    const side = beyondSide / length;
    const end = (beyondEnd / length) * sign;
    out.d = length - round;
    out.nx = rx * side + ax * end;
    out.ny = ry * side + ay * end;
    out.nz = rz * side + az * end;
  } else if (beyondSide > beyondEnd) {
    out.d = beyondSide - round;
    out.nx = rx;
    out.ny = ry;
    out.nz = rz;
  } else {
    out.d = beyondEnd - round;
    out.nx = ax * sign;
    out.ny = ay * sign;
    out.nz = az * sign;
  }
}

export function addHornetNest(world: World) {
  const axisY = world.nestY;
  world.add({
    tag: Surface.wood,
    ref: 0,
    x0: NEST.x - LOG_EXTENT.x,
    x1: NEST.x + LOG_EXTENT.x,
    y0: axisY - LOG_EXTENT.y,
    y1: axisY + LOG_EXTENT.y,
    z0: NEST.z - LOG_EXTENT.z,
    z1: NEST.z + LOG_EXTENT.z,
    draw: { type: 'nest' },
    distance(x, y, z, out) {
      toLocal(x - NEST.x, y - axisY, z - NEST.z);
      cylinderDistance(NEST.R, -NEST.half, NEST.half, 2, out);
      out.tag = Surface.wood;
      if (out.d > 1) return;
      cylinderDistance(NEST.r, -NEST.half + END_THICKNESS, NEST.half + OPENING, 3, cavity);
      if (-cavity.d <= out.d) return;
      invert(cavity);
      out.d = cavity.d;
      out.nx = cavity.nx;
      out.ny = cavity.ny;
      out.nz = cavity.nz;
      out.tag = Surface.nest;
    },
  });
  addPaperCombs(world);
  addPedicels(world);
}

function addPaperCombs(world: World) {
  for (const [along, height, radius] of PAPER_COMBS) {
    const measures = {
      cx: NEST.x + NEST.ax * along,
      cy: world.nestY + height,
      cz: NEST.z + NEST.az * along,
      nx: 0,
      ny: 1,
      nz: 0,
      radius,
      curve: 0,
      halfThickness: 0.8,
    };
    world.add(dish(Surface.paper, COMB_REF, measures, { type: 'paper' }));
  }
}

function addPedicels(world: World) {
  const horizontal = Math.hypot(NEST.ax, NEST.az);
  for (const [along, sideways, lower, upper] of PEDICELS) {
    const cx = NEST.x + NEST.ax * along - (NEST.az / horizontal) * sideways;
    const cz = NEST.z + NEST.az * along + (NEST.ax / horizontal) * sideways;
    const y0 = world.nestY + lower;
    const y1 = world.nestY + upper;
    const measures = { ax: cx, ay: y0, az: cz, bx: cx, by: y1, bz: cz, ra: PEDICEL_RADIUS, rb: PEDICEL_RADIUS };
    world.add(capsule(Surface.paper, PEDICEL_REF, measures, { type: 'pedicel', cx, cz, y0, y1, r: PEDICEL_RADIUS }));
  }
}
