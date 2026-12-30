// Turns a body of blobs into a mesh with bones (surface nets).
import { clamp } from '../../../../shared/rng.ts';
import { blobDistance, bodyDistance } from './blobs.ts';
import type { Blob, Paint, Point, Skin } from './types.ts';

/** The 12 edges of a grid cell as pairs of corners. */
const CELL_EDGES: [Point, Point][] = [];
for (const a of [0, 1])
  for (const b of [0, 1])
    CELL_EDGES.push(
      [
        [0, a, b],
        [1, a, b],
      ],
      [
        [a, 0, b],
        [a, 1, b],
      ],
      [
        [a, b, 0],
        [a, b, 1],
      ],
    );

/** Box around all blobs, with a margin of two cells. */
function bounds(blobs: Blob[], step: number): { min: Point; max: Point } {
  const min: Point = [1e9, 1e9, 1e9];
  const max: Point = [-1e9, -1e9, -1e9];
  for (const blob of blobs)
    for (const end of [blob.a, blob.b ?? blob.a])
      for (let axis = 0; axis < 3; axis++) {
        const radius = (blob.e ? blob.e[axis]! : Math.max(blob.ra, blob.rb ?? 0)) + step * 2;
        min[axis] = Math.min(min[axis]!, end[axis]! - radius);
        max[axis] = Math.max(max[axis]!, end[axis]! + radius);
      }
  return { min, max };
}

/** Surface of a body: one vertex in every grid cell that the surface crosses, connected by quads. */
class SurfaceNet {
  readonly positions: number[] = [];
  readonly indexes: number[] = [];
  private readonly origin: Point;
  private readonly step: number;
  private readonly sizeX: number;
  private readonly sizeY: number;
  private readonly sizeZ: number;
  /** distance to the surface at every grid point */
  private readonly distances: Float32Array;
  /** number of the vertex in every cell, -1 for none */
  private readonly vertices: Int32Array;

  constructor(blobs: Blob[], step: number) {
    const { min, max } = bounds(blobs, step);
    this.origin = min;
    this.step = step;
    this.sizeX = Math.ceil((max[0] - min[0]) / step) + 1;
    this.sizeY = Math.ceil((max[1] - min[1]) / step) + 1;
    this.sizeZ = Math.ceil((max[2] - min[2]) / step) + 1;
    const pointCount = this.sizeX * this.sizeY * this.sizeZ;
    this.distances = new Float32Array(pointCount);
    this.vertices = new Int32Array(pointCount).fill(-1);
    this.measure(blobs);
    this.placeVertices();
    this.connectVertices();
  }

  private at(i: number, j: number, k: number): number {
    return i + this.sizeX * (j + this.sizeY * k);
  }

  private measure(blobs: Blob[]) {
    const [x, y, z] = this.origin;
    const { step } = this;
    for (let k = 0; k < this.sizeZ; k++)
      for (let j = 0; j < this.sizeY; j++)
        for (let i = 0; i < this.sizeX; i++)
          this.distances[this.at(i, j, k)] = bodyDistance(blobs, x + i * step, y + j * step, z + k * step);
  }

  private placeVertices() {
    for (let k = 0; k < this.sizeZ - 1; k++)
      for (let j = 0; j < this.sizeY - 1; j++) for (let i = 0; i < this.sizeX - 1; i++) this.placeVertex(i, j, k);
  }

  /** Puts a vertex into the middle of the points where the surface crosses the edges of a cell. */
  private placeVertex(i: number, j: number, k: number) {
    let crossings = 0;
    let x = 0;
    let y = 0;
    let z = 0;
    for (const [start, end] of CELL_EDGES) {
      const startDistance = this.distances[this.at(i + start[0], j + start[1], k + start[2])]!;
      const endDistance = this.distances[this.at(i + end[0], j + end[1], k + end[2])]!;
      if (startDistance < 0 === endDistance < 0) continue;
      const t = startDistance / (startDistance - endDistance);
      x += start[0] + (end[0] - start[0]) * t;
      y += start[1] + (end[1] - start[1]) * t;
      z += start[2] + (end[2] - start[2]) * t;
      crossings++;
    }
    if (!crossings) return;
    this.vertices[this.at(i, j, k)] = this.positions.length / 3;
    this.positions.push(
      this.origin[0] + (i + x / crossings) * this.step,
      this.origin[1] + (j + y / crossings) * this.step,
      this.origin[2] + (k + z / crossings) * this.step,
    );
  }

  /** Connects the four cells around every grid edge that the surface crosses. */
  private connectVertices() {
    const { distances, vertices } = this;
    for (let k = 1; k < this.sizeZ - 1; k++)
      for (let j = 1; j < this.sizeY - 1; j++)
        for (let i = 1; i < this.sizeX - 1; i++) {
          const inside = distances[this.at(i, j, k)]! < 0;
          const here = vertices[this.at(i, j, k)]!;
          const beforeX = vertices[this.at(i - 1, j, k)]!;
          const beforeY = vertices[this.at(i, j - 1, k)]!;
          const beforeZ = vertices[this.at(i, j, k - 1)]!;
          if (inside !== distances[this.at(i + 1, j, k)]! < 0)
            this.addQuad(vertices[this.at(i, j - 1, k - 1)]!, beforeZ, here, beforeY, inside);
          if (inside !== distances[this.at(i, j + 1, k)]! < 0)
            this.addQuad(vertices[this.at(i - 1, j, k - 1)]!, beforeX, here, beforeZ, inside);
          if (inside !== distances[this.at(i, j, k + 1)]! < 0)
            this.addQuad(vertices[this.at(i - 1, j - 1, k)]!, beforeY, here, beforeX, inside);
        }
  }

  private addQuad(a: number, b: number, c: number, d: number, facesForward: boolean) {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (facesForward) this.indexes.push(a, b, c, a, c, d);
    else this.indexes.push(a, c, b, a, d, c);
  }
}

/** Direction in which the distance grows. offset: distance of the two samples from the point. */
function surfaceNormal(blobs: Blob[], x: number, y: number, z: number, offset: number): Point {
  const nx = bodyDistance(blobs, x + offset, y, z) - bodyDistance(blobs, x - offset, y, z);
  const ny = bodyDistance(blobs, x, y + offset, z) - bodyDistance(blobs, x, y - offset, z);
  const nz = bodyDistance(blobs, x, y, z + offset) - bodyDistance(blobs, x, y, z - offset);
  const length = Math.hypot(nx, ny, nz) || 1;
  return [nx / length, ny / length, nz / length];
}

/** The two nearest bones and the weight of the first one, 0..1. */
function nearestBones(blobs: Blob[], x: number, y: number, z: number, step: number): [number, number, number] {
  const distances = new Map<number, number>();
  for (const blob of blobs) {
    const distance = blobDistance(blob, x, y, z);
    distances.set(blob.bone, Math.min(distances.get(blob.bone) ?? 1e9, distance));
  }
  const sorted = [...distances].sort((a, b) => a[1] - b[1]);
  const nearest = sorted[0]!;
  const second = sorted[1];
  if (!second) return [nearest[0], nearest[0], 1];
  return [nearest[0], second[0], clamp(0.5 + (second[1] - nearest[1]) / (step * 5))];
}

/** Mesh of a body. step: size of a grid cell. paint: colour of a point, from its normal and its nearest bone. */
export function skinMesh(blobs: Blob[], step: number, paint: (p: Point, n: Point, bone: number) => Paint): Skin {
  const net = new SurfaceNet(blobs, step);
  const vertexCount = net.positions.length / 3;
  const nrm = new Float32Array(vertexCount * 3);
  const col = new Float32Array(vertexCount * 4);
  const bone = new Uint8Array(vertexCount * 4);
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const x = net.positions[vertex * 3]!;
    const y = net.positions[vertex * 3 + 1]!;
    const z = net.positions[vertex * 3 + 2]!;
    const normal = surfaceNormal(blobs, x, y, z, step * 0.6);
    const [first, second, weight] = nearestBones(blobs, x, y, z, step);
    nrm.set(normal, vertex * 3);
    bone.set([first, second, Math.round(weight * 255), 0], vertex * 4);
    col.set(paint([x, y, z], normal, first), vertex * 4);
  }
  return { pos: new Float32Array(net.positions), nrm, col, bone, index: new Uint32Array(net.indexes) };
}
