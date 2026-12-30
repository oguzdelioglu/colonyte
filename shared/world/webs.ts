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
