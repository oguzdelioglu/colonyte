// Movement of the other bees and animals between the snapshots of the server.

/** Where an entity was at one moment: position, surface normal (nx, ny, nz) and heading (hx, hy, hz). */
export interface Sample {
  t: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  hx: number;
  hy: number;
  hz: number;
  mode: number;
}
export type MovingSample = Sample & { vx: number; vy: number; vz: number };

/** After the newest sample the entity keeps its speed for this long, then it waits. */
const MAX_EXTRAPOLATION_SECONDS = 0.12;
/** Without news for this long the last speed no longer counts. */
const SPEED_VALID_SECONDS = 0.25;
/** An older sample is too far away to give the curve its direction. */
const MAX_TANGENT_GAP_SECONDS = 0.5;

const AXES = [
  ['x', 'vx'],
  ['y', 'vy'],
  ['z', 'vz'],
] as const;

export const newMovingSample = (): MovingSample => ({
  t: 0,
  x: 0,
  y: 0,
  z: 0,
  nx: 0,
  ny: 1,
  nz: 0,
  hx: 0,
  hy: 0,
  hz: -1,
  mode: 0,
  vx: 0,
  vy: 0,
  vz: 0,
});

/** Writes the state at `time` to `out`, including the speed. Returns false when there are no samples. */
export function sampleAt(buffer: Sample[], time: number, out: MovingSample): boolean {
  const count = buffer.length;
  if (!count) return false;
  let index = count - 1;
  while (index > 0 && buffer[index]!.t > time) index--;
  const from = buffer[index]!;
  const to = buffer[Math.min(index + 1, count - 1)]!;
  const before = buffer[index - 1];
  if (from === to || time <= from.t) extrapolate(before, from, time, out);
  else interpolate(before, from, to, buffer[index + 2], time, out);
  return true;
}

function extrapolate(before: Sample | undefined, from: Sample, time: number, out: MovingSample) {
  const elapsed = Math.min(Math.max(time - from.t, 0), MAX_EXTRAPOLATION_SECONDS);
  let vx = 0;
  let vy = 0;
  let vz = 0;
  if (before && from.t > before.t && time > from.t && time - from.t < SPEED_VALID_SECONDS) {
    const perSecond = 1 / (from.t - before.t);
    vx = (from.x - before.x) * perSecond;
    vy = (from.y - before.y) * perSecond;
    vz = (from.z - before.z) * perSecond;
  }
  Object.assign(out, from);
  out.x += vx * elapsed;
  out.y += vy * elapsed;
  out.z += vz * elapsed;
  out.vx = vx;
  out.vy = vy;
  out.vz = vz;
}

/** Cubic Hermite curve between two samples. The neighbours of the pair give the speed at its ends. */
function interpolate(
  before: Sample | undefined,
  from: Sample,
  to: Sample,
  after: Sample | undefined,
  time: number,
  out: MovingSample,
) {
  const h = to.t - from.t;
  const u = (time - from.t) / h;
  const perSecond = 1 / h;
  const perSecondStart = before && from.t - before.t < MAX_TANGENT_GAP_SECONDS ? 1 / (to.t - before.t) : 0;
  const perSecondEnd = after ? 1 / (after.t - from.t) : 0;
  const u2 = u * u;
  const u3 = u2 * u;
  // weights of the positions and speeds, and their derivatives
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = 1 - h00;
  const h11 = u3 - u2;
  const d00 = (6 * u2 - 6 * u) / h;
  const d10 = 3 * u2 - 4 * u + 1;
  const d11 = 3 * u2 - 2 * u;
  for (const [axis, speed] of AXES) {
    const straight = (to[axis] - from[axis]) * perSecond;
    const startSpeed = perSecondStart ? (to[axis] - before![axis]) * perSecondStart : straight;
    const endSpeed = perSecondEnd ? (after![axis] - from[axis]) * perSecondEnd : straight;
    out[axis] = from[axis] * h00 + startSpeed * h * h10 + to[axis] * h01 + endSpeed * h * h11;
    out[speed] = d00 * (from[axis] - to[axis]) + startSpeed * d10 + endSpeed * d11;
  }
  mixDirections(from, to, u, out);
  out.mode = u > 0.5 ? to.mode : from.mode;
  out.t = time;
}

function mixDirections(from: Sample, to: Sample, u: number, out: Sample) {
  out.nx = from.nx + (to.nx - from.nx) * u;
  out.ny = from.ny + (to.ny - from.ny) * u;
  out.nz = from.nz + (to.nz - from.nz) * u;
  out.hx = from.hx + (to.hx - from.hx) * u;
  out.hy = from.hy + (to.hy - from.hy) * u;
  out.hz = from.hz + (to.hz - from.hz) * u;
  const normalLength = Math.hypot(out.nx, out.ny, out.nz) || 1;
  const headingLength = Math.hypot(out.hx, out.hy, out.hz) || 1;
  out.nx /= normalLength;
  out.ny /= normalLength;
  out.nz /= normalLength;
  out.hx /= headingLength;
  out.hy /= headingLength;
  out.hz /= headingLength;
}
