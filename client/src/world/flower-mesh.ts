// Meshes of the flowers, one file per species in flower-mesh/.
import { Species } from '../../../shared/world.ts';
import type { FlowerMesh } from './flower-mesh/builder.ts';
import { buildClover } from './flower-mesh/clover.ts';
import { buildCrocus } from './flower-mesh/crocus.ts';
import { buildDaisy } from './flower-mesh/daisy.ts';
import { buildDandelion } from './flower-mesh/dandelion.ts';
import { buildGeranium } from './flower-mesh/geranium.ts';
import { buildIvy } from './flower-mesh/ivy.ts';
import { buildLavender } from './flower-mesh/lavender.ts';
import { Plant } from './flower-mesh/plant.ts';
import { buildPoppy } from './flower-mesh/poppy.ts';
import { buildSunflower } from './flower-mesh/sunflower.ts';

export { type FlowerMesh, Part } from './flower-mesh/builder.ts';

const BUILDERS: Record<number, (plant: Plant) => void> = {
  [Species.clover]: buildClover,
  [Species.daisy]: buildDaisy,
  [Species.lavender]: buildLavender,
  [Species.poppy]: buildPoppy,
  [Species.sunflower]: buildSunflower,
  [Species.dandelion]: buildDandelion,
  [Species.crocus]: buildCrocus,
  [Species.geranium]: buildGeranium,
  [Species.ivy]: buildIvy,
};

/** species: number in FLOWERS; lod: level of detail, 0 near … 2 far. */
export function flowerMesh(species: number, lod: number): FlowerMesh {
  const plant = new Plant(species, lod);
  BUILDERS[species]!(plant);
  return plant.builder.build();
}
