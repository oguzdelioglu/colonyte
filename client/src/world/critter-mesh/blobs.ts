// Bodies as a union of soft blobs, described by a signed distance: negative inside, positive outside.
import { clamp, lerp } from '../../../../shared/rng.ts';
import type { Blob } from './types.ts';

const DEFAULT_SOFTNESS = 0.2;

function ellipsoidDistance(radii: [number, number, number], x: number, y: number, z: number): number {
  const [rx, ry, rz] = radii;
  const scaled = Math.hypot(x / rx, y / ry, z / rz);
  const gradient = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return gradient < 1e-9 ? -Math.min(...radii) : (scaled * (scaled - 1)) / gradient;
}

export function blobDistance(blob: Blob, x: number, y: number, z: number): number {
  const px = x - blob.a[0];
  const py = y - blob.a[1];
  const pz = z - blob.a[2];
  if (blob.e) return ellipsoidDistance(blob.e, px, py, pz);
  const end = blob.b ?? blob.a;
  const axisX = end[0] - blob.a[0];
  const axisY = end[1] - blob.a[1];
  const axisZ = end[2] - blob.a[2];
  const lengthSquared = axisX * axisX + axisY * axisY + axisZ * axisZ;
  const t = lengthSquared > 0 ? clamp((px * axisX + py * axisY + pz * axisZ) / lengthSquared) : 0;
  const radius = lerp(blob.ra, blob.rb ?? blob.ra, t);
  return Math.hypot(px - axisX * t, py - axisY * t, pz - axisZ * t) - radius;
}

interface BoundingSphere {
  x: number;
  y: number;
  z: number;
  radius: number;
}

const boundingSpheres = new WeakMap<Blob, BoundingSphere>();

function boundingSphere(blob: Blob): BoundingSphere {
  const known = boundingSpheres.get(blob);
  if (known) return known;
  const { a } = blob;
  const b = blob.b ?? a;
  const thickness = blob.e ? Math.max(...blob.e) * 1.35 : Math.max(blob.ra, blob.rb ?? 0);
  const sphere = {
    x: (a[0] + b[0]) / 2,
    y: (a[1] + b[1]) / 2,
    z: (a[2] + b[2]) / 2,
    radius: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + thickness,
  };
  boundingSpheres.set(blob, sphere);
  return sphere;
}

/** Distance to the whole body: the blobs melt together one after the other (cubic smooth minimum). */
export function bodyDistance(blobs: Blob[], x: number, y: number, z: number): number {
  let distance = 1e9;
  for (const blob of blobs) {
    const softness = blob.k ?? DEFAULT_SOFTNESS;
    const sphere = boundingSphere(blob);
    // a blob that is too far away to change the result is skipped
    const reach = distance + softness + sphere.radius;
    if (reach > 0 && (x - sphere.x) ** 2 + (y - sphere.y) ** 2 + (z - sphere.z) ** 2 > reach * reach) continue;
    const own = blobDistance(blob, x, y, z);
    const h = Math.max(softness - Math.abs(distance - own), 0) / softness;
    distance = Math.min(distance, own) - h * h * h * softness * (1 / 6);
  }
  return distance;
}
