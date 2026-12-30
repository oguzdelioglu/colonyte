// The waggle dance: a straight run whose angle to the vertical is the direction to the sun and whose length is the
// distance, followed by a loop back, in turns to the right and to the left.
import { clamp } from '../rng.ts';
import type { Body } from './body.ts';

/** Distance (cm) that one second of the run stands for. */
const DISTANCE_PER_SECOND = 820;
const MIN_RUN_S = 0.7;
const MAX_RUN_S = 3.4;

export const DANCE = {
  /** Speed of the run (cm/s). */
  speed: 1.5,
  /** Length of the loop back (s). */
  back: 1.5,
  /** Length of the run (s) for a distance (cm), and the other way round. */
  dur: (distance: number) => clamp(MIN_RUN_S + distance / DISTANCE_PER_SECOND, MIN_RUN_S, MAX_RUN_S),
  dist: (seconds: number) => (seconds - MIN_RUN_S) * DISTANCE_PER_SECOND,
} as const;
/** Half width of the loop back (cm). */
const LOOP_WIDTH = 0.85;

/** Unit vector on a vertical surface for an angle clockwise from up, as seen by someone who looks at the surface. */
export function danceDir(nx: number, nz: number, angle: number, out: number[] = []) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const length = Math.sqrt(nx * nx + nz * nz) || 1;
  const rightX = nz / length;
  const rightZ = -nx / length;
  out[0] = rightX * sin;
  out[1] = cos;
  out[2] = rightZ * sin;
  return out;
}

/** True during the run, false during the loop back. */
export const danceRun = (time: number, runSeconds: number) => time % (runSeconds + DANCE.back) < runSeconds;

const forward = [0, 0, 0];
const sideways = [0, 0, 0];

/** The velocity fields of a dancing body hold the angle, the elapsed time and the length of the run. */
export function stepDance(body: Body, dt: number) {
  const angle = body.vx;
  const runSeconds = body.vz;
  const roundSeconds = runSeconds + DANCE.back;
  body.vy += dt;
  const round = Math.floor(body.vy / roundSeconds);
  const time = body.vy - round * roundSeconds;
  danceDir(body.nx, body.nz, angle, forward);
  danceDir(body.nx, body.nz, angle + Math.PI / 2, sideways);
  if (time < runSeconds) run(body, dt);
  else loopBack(body, runSeconds, time - runSeconds, round & 1 ? 1 : -1, dt);
}

function run(body: Body, dt: number) {
  const step = DANCE.speed * dt;
  body.x += forward[0]! * step;
  body.y += forward[1]! * step;
  body.z += forward[2]! * step;
  body.hx = forward[0]!;
  body.hy = forward[1]!;
  body.hz = forward[2]!;
}

/** Half an ellipse back to the start of the run. side: 1 or -1 */
function loopBack(body: Body, runSeconds: number, time: number, side: number, dt: number) {
  const runLength = runSeconds * DANCE.speed;
  const turnRate = Math.PI / DANCE.back;
  const phase = time * turnRate;
  const stepForward = (-runLength / 2) * turnRate * Math.sin(phase) * dt;
  const stepSideways = side * LOOP_WIDTH * turnRate * Math.cos(phase) * dt;
  body.x += forward[0]! * stepForward + sideways[0]! * stepSideways;
  body.y += forward[1]! * stepForward + sideways[1]! * stepSideways;
  body.z += forward[2]! * stepForward + sideways[2]! * stepSideways;
  const cos = Math.cos(2 * phase);
  const sin = side * Math.sin(2 * phase);
  const hx = forward[0]! * cos + sideways[0]! * sin;
  const hy = forward[1]! * cos + sideways[1]! * sin;
  const hz = forward[2]! * cos + sideways[2]! * sin;
  const length = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1;
  body.hx = hx / length;
  body.hy = hy / length;
  body.hz = hz / length;
}
