// Caterpillar, 2.5 cm.
import { lerp, smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { SIDES } from './helpers.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Model, Paint, Point } from './types.ts';

/** Bones from the tail to the front: five parts of the body, then the head. */
export const GrubBone = { tail: 0, head: 5 } as const;
export const GRUB_BONE_COUNT = 6;

const SEGMENT_COUNT = 9;

const segmentX = (index: number) => -1.1 + index * 0.27;
const segmentBone = (index: number) => Math.min(GrubBone.head - 1, Math.floor(index / 1.8));

function bodyBlobs(): Blob[] {
  const blobs: Blob[] = [];
  for (let i = 0; i < SEGMENT_COUNT; i++)
    blobs.push({
      bone: segmentBone(i),
      a: [segmentX(i), 0, 0],
      ra: 0.2 + 0.05 * Math.sin((i / (SEGMENT_COUNT - 1)) * Math.PI),
      k: 0.07,
    });
  blobs.push({ bone: GrubBone.head, a: [1.3, 0, 0], ra: 0.17, k: 0.05 });
  // a pair of feet under every segment but one
  for (let i = 0; i < SEGMENT_COUNT; i++) {
    if (i === 5) continue;
    for (const side of SIDES)
      blobs.push({
        bone: segmentBone(i),
        a: [segmentX(i), -0.18, side * 0.1],
        b: [segmentX(i), -0.27, side * 0.12],
        ra: 0.055,
        rb: 0.035,
        k: 0.04,
      });
  }
  return blobs;
}

function paintBody(p: Point, n: Point, bone: number): Paint {
  const z = Math.abs(p[2]);
  if (bone === GrubBone.head) {
    const isEye = Math.hypot(p[0] - 1.4, p[1] - 0.05, z - 0.1) < 0.045;
    return isEye ? [0.01, 0.01, 0.01, 0.1] : [0.32, 0.16, 0.05, 0.25];
  }
  // green, with a light stripe on each side and a dark line on the back
  const noise = 0.86 + 0.28 * valueNoise(p[0] * 9 + 30, p[2] * 9 + 30);
  const stripe = smoothStep(0.05, 0.02, Math.abs(z - 0.14)) * smoothStep(0, 0.4, n[1]);
  const backLine = smoothStep(0.04, 0.015, z) * smoothStep(0.4, 0.8, n[1]);
  return [
    lerp(0.34, 0.84, stripe) * noise * (1 - 0.6 * backLine),
    lerp(0.58, 0.86, stripe) * noise * (1 - 0.35 * backLine),
    lerp(0.16, 0.5, stripe) * noise * (1 - 0.6 * backLine),
    0.45,
  ];
}

/** detail: 1 is the full resolution, less is coarser. */
export function grub(detail: number): Model {
  return {
    skin: skinMesh(bodyBlobs(), 0.06 / detail, paintBody),
    rig: {
      pivot: [
        [-0.95, 0, 0],
        [-0.45, 0, 0],
        [0.05, 0, 0],
        [0.5, 0, 0],
        [0.9, 0, 0],
        [1.16, 0, 0],
      ],
      parent: [-1, 0, 1, 2, 3, 4],
    },
  };
}
