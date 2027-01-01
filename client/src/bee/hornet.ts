// The oriental hornet (Vespa orientalis). It has the same skeleton of 52 bones as the honey bee, but another anatomy:
// wide yellow face, strong mandibles, thin waist, smooth conical abdomen with a yellow belt, sparse hair, long legs.
import type { BuildOpt } from './anatomy.ts';
import type { BeeModel } from './builder.ts';
import { addHornetAbdomen, addHornetSting } from './hornet/abdomen.ts';
import { HEAD, startBody } from './hornet/body.ts';
import { addHead, addHornetAntennae, addHornetProboscis, addMandibles } from './hornet/head.ts';
import { addLegs } from './hornet/legs.ts';
import { addThorax, addWaist } from './hornet/thorax.ts';
import { addWornFlower } from './parts/flower.ts';
import { placeWings } from './parts/wings.ts';
import { BONE } from './rig.ts';

/** The random numbers depend on the order of the parts. */
export function buildHornet({ q, hair }: BuildOpt): BeeModel {
  const body = startBody(q, hair);
  const { B } = body;
  B.pivot(BONE.head, HEAD.x + 0.1, HEAD.y, 0);
  addThorax(body);
  addWaist(body);
  addHornetAbdomen(body);
  addHead(body);
  addMandibles(body);
  addHornetProboscis(body);
  addHornetAntennae(body);
  addLegs(body);
  addHornetSting(body);
  placeWings(B, [0.12, 0.25], [-0.12, 0.33], 0.37);
  // above the left eye
  addWornFlower(B, { foot: [HEAD.x + 0.03, HEAD.y + 0.46, HEAD.z + 0.17], axis: [0.1, 0.78, 0.62], size: 0.26 });
  return B.build();
}
