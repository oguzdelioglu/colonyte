// Bodies that are moved by another one: bees that hold on to a hornet, and whoever hangs in the jaws or legs of a
// carrier. The server uses these places for the rules. The browser uses the same ones relative to the drawn carrier, so
// that the two never come apart on the screen, however late the news about each of them arrives.
import { Mode } from './actions.ts';
import { BALL } from './constants.ts';

/** Position, surface normal (nx, ny, nz) and heading (hx, hy, hz). */
export interface Frame {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  hx: number;
  hy: number;
  hz: number;
}

/** A place on the hornet, in its own directions. */
interface Seat {
  ahead: number;
  up: number;
  side: number;
  /** Away from the body of the hornet. */
  normalUp: number;
  normalSide: number;
  /** Heading of the bee: along the body, across it. */
  along: number;
  across: number;
}

/** Rows of bees along the hornet: distance ahead of its middle, height of the axis of the body, its thickness (cm). */
const ROWS = [
  { ahead: -0.5, axis: -0.1, radius: 0.38 },
  { ahead: 0.6, axis: -0.06, radius: 0.43 },
  { ahead: -1.55, axis: -0.14, radius: 0.41 },
] as const;
/** Height of a bee above the surface it clings to (cm). */
const BEE_HEIGHT = 0.36;
const SEATS_PER_ROW = BALL.max / ROWS.length;
/** Angle between two bees of a row, seen from behind (radians). The legs of the hornet keep the lower side free. */
const SEAT_ANGLE = 0.86;
/** Largest angle between a bee and the axis of the hornet (radians): a ball is no parade. */
const MAX_TURN = 0.45;

function createSeat(index: number): Seat {
  const rowIndex = index % ROWS.length;
  const row = ROWS[rowIndex]!;
  const place = Math.floor(index / ROWS.length);
  // neighbouring rows are shifted by half a place
  const shift = rowIndex === 0 ? 0.25 : -0.25;
  const angle = (place - (SEATS_PER_ROW - 1) / 2 + shift) * SEAT_ANGLE;
  const distance = row.radius + BEE_HEIGHT;
  const turn = Math.sin(index * 2.4) * MAX_TURN;
  return {
    ahead: row.ahead,
    up: row.axis + Math.cos(angle) * distance,
    side: Math.sin(angle) * distance,
    normalUp: Math.cos(angle),
    normalSide: Math.sin(angle),
    along: Math.cos(turn),
    across: Math.sin(turn),
  };
}

const SEATS: readonly Seat[] = Array.from({ length: BALL.max }, (_, index) => createSeat(index));

/** Puts a bee on its seat on the hornet. */
export function placeOnHornet(bee: Frame, hornet: Frame, index: number) {
  const seat = SEATS[index] ?? SEATS[0]!;
  const { nx, ny, nz, hx, hy, hz } = hornet;
  const sideX = hy * nz - hz * ny;
  const sideY = hz * nx - hx * nz;
  const sideZ = hx * ny - hy * nx;
  const { ahead, up, side, normalUp, normalSide, along, across } = seat;
  bee.x = hornet.x + hx * ahead + nx * up + sideX * side;
  bee.y = hornet.y + hy * ahead + ny * up + sideY * side;
  bee.z = hornet.z + hz * ahead + nz * up + sideZ * side;
  bee.nx = nx * normalUp + sideX * normalSide;
  bee.ny = ny * normalUp + sideY * normalSide;
  bee.nz = nz * normalUp + sideZ * normalSide;
  // across the body: at a right angle to the normal and to the axis of the hornet
  const acrossUp = -normalSide * across;
  const acrossSide = normalUp * across;
  bee.hx = hx * along + nx * acrossUp + sideX * acrossSide;
  bee.hy = hy * along + ny * acrossUp + sideY * acrossSide;
  bee.hz = hz * along + nz * acrossUp + sideZ * acrossSide;
}

const probe: Frame = { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, hx: 0, hy: 0, hz: -1 };

/** The free seat next to the bee, or -1 if the hornet is covered with bees. */
export function nearestSeat(bee: Frame, hornet: Frame, isTaken: (seat: number) => boolean): number {
  let nearest = -1;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (let seat = 0; seat < SEATS.length; seat++) {
    if (isTaken(seat)) continue;
    placeOnHornet(probe, hornet, seat);
    const distance = (probe.x - bee.x) ** 2 + (probe.y - bee.y) ** 2 + (probe.z - bee.z) ** 2;
    if (distance >= nearestDistance) continue;
    nearestDistance = distance;
    nearest = seat;
  }
  return nearest;
}

/** The carried body hangs in the jaws, or below the carrier in flight, and faces it. */
export function placeInJaws(body: Frame, carrier: Frame, carrierMode: number) {
  const ahead = 1.15;
  const above = carrierMode === Mode.fly ? -0.75 : 0.2;
  const { nx, ny, nz, hx, hy, hz } = carrier;
  body.x = carrier.x + hx * ahead + nx * above;
  body.y = carrier.y + hy * ahead + ny * above;
  body.z = carrier.z + hz * ahead + nz * above;
  body.hx = -hx;
  body.hy = -hy;
  body.hz = -hz;
  body.nx = nx;
  body.ny = ny;
  body.nz = nz;
}
