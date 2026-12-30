// Rubbish that a bee carries out of the hive: a dark crumb of wax with remains of a cocoon.

import { smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { mix3 } from './helpers.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Model, Paint, Point } from './types.ts';

const BLOBS: Blob[] = [
  { bone: 0, a: [-0.12, 0, 0.02], b: [0.12, 0.03, -0.03], ra: 0.11, rb: 0.09, k: 0.05 },
  { bone: 0, a: [0.05, -0.08, 0.1], ra: 0, e: [0.13, 0.05, 0.09], k: 0.03 },
  { bone: 0, a: [-0.08, 0.07, -0.08], ra: 0, e: [0.08, 0.05, 0.1], k: 0.02 },
];

function paint(p: Point): Paint {
  const patches = valueNoise(p[0] * 16 + 30, p[2] * 16 + p[1] * 9 + 30, 4);
  return [...mix3([0.2, 0.1, 0.035], [0.46, 0.27, 0.08], smoothStep(0.45, 0.6, patches)), 0.75];
}

/** detail: 1 is the full resolution, less is coarser. */
export function crumb(detail: number): Model {
  return { skin: skinMesh(BLOBS, 0.04 / detail, paint), rig: { pivot: [[0, 0, 0]], parent: [-1] } };
}
