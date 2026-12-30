import type { Quality } from '../../engine/quality.ts';

/** How finely the meshes are divided. */
export interface MeshDetail {
  /** 1 for full detail, less on slow devices */
  density: number;
  /** Number of divisions around a body, from the number at full detail. */
  sides: (fullCount: number) => number;
}

const MIN_SIDES = 5;

function meshDensity(quality: Quality): number {
  if (quality.heroLod > 1) return 0.55;
  return quality.name === 'mid' ? 0.8 : 1;
}

export function meshDetail(quality: Quality): MeshDetail {
  const density = meshDensity(quality);
  return { density, sides: (fullCount) => Math.max(MIN_SIDES, Math.round(fullCount * density)) };
}
