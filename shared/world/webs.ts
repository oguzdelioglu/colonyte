// Spider webs between the plants.
import { type Rng, TAU } from '../rng.ts';
import type { World } from '../world.ts';

export interface Web {
  /** Middle of the web. */
  x: number;
  y: number;
  z: number;
  /** Direction the web faces. */
  nx: number;
  nz: number;
  r: number;
}

/** A web hangs on these threads, which go on beyond its rim: their angles in its plane. One more leads straight down. */
export const THREAD_ANGLES = [0.42, Math.PI - 0.42, Math.PI + 0.42, TAU - 0.42] as const;
/** The middle of what there is of them outside of the rim, as a multiple of the radius. */
export const THREAD_MIDDLE = 1.3;

/** Where a thread can be cut without touching the web. */
export function placeOnThread({ x, y, z, nx, nz, r }: Web, thread: number): [x: number, y: number, z: number] {
  const angle = THREAD_ANGLES[thread]!;
  const along = Math.cos(angle) * r * THREAD_MIDDLE;
  return [x - nz * along, y + Math.sin(angle) * r * THREAD_MIDDLE, z + nx * along];
}

/** A point in the web: `angle` in its plane, and how far from the middle as a share of the radius. */
export function placeInWeb(
  { x, y, z, nx, nz, r }: Web,
  angle: number,
  share: number,
): [x: number, y: number, z: number] {
  const along = Math.cos(angle) * r * share;
  return [x - nz * along, y + Math.sin(angle) * r * share, z + nx * along];
}

/** [x, z] */
const WEB_PLACES = [
  [860, -760],
  [1080, -900],
  [1420, -620],
  [640, -1020],
  [1000, -560],
  [380, 300],
  [1250, 560],
  [-1010, -240],
  [-420, 520],
  [560, 330],
] as const;

export function addWebs(world: World, random: Rng) {
  for (const [x, z] of WEB_PLACES) {
    const angle = random.range(0, TAU);
    const r = random.range(9, 14);
    const y = world.height(x, z) + r + random.range(14, 26);
    world.webs.push({ x, y, z, nx: Math.cos(angle), nz: Math.sin(angle), r });
  }
}
