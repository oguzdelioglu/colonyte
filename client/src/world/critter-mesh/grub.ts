// Caterpillar, 2.5 cm.
import { lerp, smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { SIDES } from './helpers.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Model, Paint, Point } from './types.ts';

/** Bones from the tail to the front: five parts of the body, then the head. */
export const GrubBone = { tail: 0, head: 5 } as const;
export const GRUB_BONE_COUNT = 6;

const SEGMENT_COUNT = 9;
const SEGMENT_LENGTH = 0.27;

const segmentX = (index: number) => -1.1 + index * SEGMENT_LENGTH;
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

function paintBody(p: Point, _n: Point, bone: number): Paint {
  const z = Math.abs(p[2]);
  if (bone === GrubBone.head) {
    const isEye = Math.hypot(p[0] - 1.4, p[1] - 0.05, z - 0.1) < 0.045;
    return isEye ? [0.01, 0.01, 0.01, 0.1] : [0.32, 0.16, 0.05, 0.25];
  }
  // orange with a dark band between the segments: it stands out against grass as well as white flowers
  const noise = 0.86 + 0.28 * valueNoise(p[0] * 9 + 30, p[2] * 9 + 30);
  const segment = (p[0] + 1.1) / SEGMENT_LENGTH;
  const isBetween = Math.abs(segment - Math.round(segment)) * 2;
  const band = smoothStep(0.5, 0.72, isBetween);
  return [lerp(0.72, 0.03, band) * noise, lerp(0.2, 0.022, band) * noise, lerp(0.015, 0.02, band) * noise, 0.45];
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
