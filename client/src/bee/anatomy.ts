// Anatomy of the honey bee. Dimensions, colours and distribution of the hairs are exactly those of the original bee
// scene; the difference is that every part now hangs on a bone.
import { addBeeAbdomen, addBeeSting, RING_EDGES } from './anatomy/abdomen.ts';
import { HEAD, startBody } from './anatomy/body.ts';
import { addBeeAntennae, addBeeProboscis, addHead, addMandibles } from './anatomy/head.ts';
import { addLegs } from './anatomy/legs.ts';
import { addThorax } from './anatomy/thorax.ts';
import type { BeeModel, Skin } from './builder.ts';
import { ringSkin } from './parts/abdomen.ts';
import { addWornFlower } from './parts/flower.ts';
import { placeWings } from './parts/wings.ts';
import { BONE } from './rig.ts';

export { ABD_LEN } from './anatomy/abdomen.ts';

/** Bone weights along the abdomen (0 waist .. 1 tip) with a smooth passage between neighbouring rings. */
export const abdomenSkin = (u: number, edges: readonly number[] = RING_EDGES): Skin => ringSkin(u, edges);

export interface BuildOpt {
  /** detail of the mesh (1 = original) */
  q: number;
  /** factor for the number of hairs, 0: none */
  hair: number;
  queen?: boolean;
}

/** The random numbers depend on the order of the parts. */
export function buildBee({ q, hair, queen = false }: BuildOpt): BeeModel {
  const body = startBody(q, hair, queen);
  const { B } = body;
  B.pivot(BONE.head, HEAD.x, HEAD.y, HEAD.z);
  addThorax(body);
  addBeeAbdomen(body);
  addHead(body);
  addMandibles(body);
  addBeeProboscis(body);
  addBeeAntennae(body);
  addLegs(body);
  addBeeSting(body);
  placeWings(B, [0.13, 0.24], [-0.1, 0.33], 0.38);
  // above the left eye
  if (!queen)
    addWornFlower(B, { foot: [HEAD.x + 0.02, HEAD.y + 0.4, HEAD.z + 0.14], axis: [0.1, 0.78, 0.62], size: 0.25 });
  return B.build();
}
