// All kinds of animals: mesh, look of the skin and pose.
import { Kind } from '../../../../shared/constants.ts';
import { CARRY } from '../../../../shared/joint.ts';
import { ant } from '../critter-mesh/ant.ts';
import { beetle } from '../critter-mesh/beetle.ts';
import { bird } from '../critter-mesh/bird.ts';
import { butterfly } from '../critter-mesh/butterfly.ts';
import { crab } from '../critter-mesh/crab.ts';
import { crumb } from '../critter-mesh/crumb.ts';
import { dragonfly } from '../critter-mesh/dragonfly.ts';
import { frog } from '../critter-mesh/frog.ts';
import { grub } from '../critter-mesh/grub.ts';
import { lizard } from '../critter-mesh/lizard.ts';
import { mantis } from '../critter-mesh/mantis.ts';
import { moth } from '../critter-mesh/moth.ts';
import { mouse } from '../critter-mesh/mouse.ts';
import { spider } from '../critter-mesh/spider.ts';
import { twig } from '../critter-mesh/twig.ts';
import type { Model, Skin } from '../critter-mesh/types.ts';
import type { Place } from './beast.ts';
import type { Poser } from './poser.ts';
import { poseAnt } from './poses/ant.ts';
import { poseBeetle } from './poses/beetle.ts';
import { poseBird } from './poses/bird.ts';
import { poseButterfly } from './poses/butterfly.ts';
import { poseCrab } from './poses/crab.ts';
import { poseDragonfly } from './poses/dragonfly.ts';
import { poseFrog } from './poses/frog.ts';
import { poseGrub } from './poses/grub.ts';
import { poseLizard } from './poses/lizard.ts';
import { poseMantis } from './poses/mantis.ts';
import { poseMoth } from './poses/moth.ts';
import { poseMouse } from './poses/mouse.ts';
import { poseSpider } from './poses/spider.ts';

/** Not animals, but drawn in the same way: the rubbish that a bee carries, and the twig that takes two. */
export const CRUMB = 14;
export const TWIG = 15;

export interface CritterKind {
  build: (detail: number) => Model & { wing?: Skin };
  /** uK in the shader: frequency of the texture, bumpiness, fuzz, translucency */
  surface: [number, number, number, number];
  /** share of the glow at the edge, for an animal that fills the picture and would shine like a lamp */
  glow?: number;
  pose: (poser: Poser, prey: Place | null) => void;
}

const poseCrumb = (poser: Poser) => {
  poser.bone(0, poser.stand(1, 1));
};

const poseTwig = (poser: Poser) => {
  const body = poser.stand(1, CARRY.length / 2);
  // the column of the matrix that points forwards
  for (const index of [0, 4, 8]) body[index]! *= poser.state.stretch ?? 1;
  poser.bone(0, body);
};

/** By number of the kind, beginning with the spider. */
export const CRITTER_KINDS: CritterKind[] = [
  { build: spider, surface: [0.55, 0.5, 1.6, 0.15], pose: poseSpider },
  { build: frog, surface: [0.2, 0.22, 0.25, 0.1], pose: poseFrog },
  { build: bird, surface: [0.09, 0.34, 0.7, 0.35], pose: poseBird },
  { build: crab, surface: [0.7, 0.2, 0.5, 0.35], pose: poseCrab },
  { build: mantis, surface: [0.3, 0.22, 0.4, 0.3], pose: poseMantis },
  { build: dragonfly, surface: [0.28, 0.2, 0.3, 0.1], pose: poseDragonfly },
  { build: lizard, surface: [0.24, 0.5, 0.2, 0.08], pose: poseLizard },
  { build: moth, surface: [0.7, 0.4, 1.4, 0.3], pose: poseMoth },
  { build: ant, surface: [0.9, 0.25, 0.5, 0.05], pose: poseAnt },
  { build: grub, surface: [0.5, 0.35, 0.9, 0.45], pose: poseGrub },
  { build: mouse, surface: [0.55, 0.5, 0.5, 0.08], glow: 0.22, pose: poseMouse },
  { build: crumb, surface: [0.8, 0.5, 0.3, 0.2], pose: poseCrumb },
  { build: twig, surface: [0.9, 0.6, 0.15, 0.35], pose: poseTwig },
  { build: beetle, surface: [0.9, 0.16, 0.25, 0.05], pose: poseBeetle },
  { build: butterfly, surface: [0.8, 0.1, 0.9, 0.6], pose: poseButterfly },
];

/** Place of a kind in `CRITTER_KINDS`. */
export const kindIndex = (kind: number) => kind - Kind.spider;
