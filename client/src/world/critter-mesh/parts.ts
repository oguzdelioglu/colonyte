// Parts of an animal that are not blobs: wings, legs and feelers; and joining all parts into one mesh.
import { clamp, lerp } from '../../../../shared/rng.ts';
import type { Leg, Paint, Point, Skin } from './types.ts';

/** Sides of a leg and of a feeler. */
const LIMB_SIDES = 7;
const WIRE_SIDES = 5;

/** Collects the vertices of a part. */
class SkinBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly bones: number[] = [];
  private readonly indexes: number[] = [];

  get vertexCount() {
    return this.positions.length / 3;
  }

  /** weight: share of the first bone, 0..1 */
  addVertex(position: Point, normal: Point, paint: Paint, bone: number, secondBone = 0, weight = 1) {
    this.positions.push(...position);
    this.normals.push(...normal);
    this.colors.push(...paint);
    this.bones.push(bone, secondBone, Math.round(weight * 255), 0);
  }

  addTriangles(...indexes: number[]) {
    this.indexes.push(...indexes);
  }

  /** Connects the rings of a tube; a ring has one vertex more than it has sides. */
  connectRings(ringCount: number, sides: number) {
    for (let ring = 0; ring < ringCount; ring++)
      for (let side = 0; side < sides; side++) {
        const a = ring * (sides + 1) + side;
        const b = a + sides + 1;
        this.addTriangles(a, b, a + 1, a + 1, b, b + 1);
      }
  }

  build(): Skin {
    return {
      pos: new Float32Array(this.positions),
      nrm: new Float32Array(this.normals),
      col: new Float32Array(this.colors),
      bone: new Uint8Array(this.bones),
      index: new Uint32Array(this.indexes),
    };
  }
}

/** Joins several parts into one mesh. */
export function merge(parts: Skin[]): Skin {
  let vertexCount = 0;
  let indexCount = 0;
  for (const part of parts) {
    vertexCount += part.pos.length / 3;
    indexCount += part.index.length;
  }
  const merged: Skin = {
    pos: new Float32Array(vertexCount * 3),
    nrm: new Float32Array(vertexCount * 3),
    col: new Float32Array(vertexCount * 4),
    bone: new Uint8Array(vertexCount * 4),
    index: new Uint32Array(indexCount),
  };
  let firstVertex = 0;
  let firstIndex = 0;
  for (const part of parts) {
    merged.pos.set(part.pos, firstVertex * 3);
    merged.nrm.set(part.nrm, firstVertex * 3);
    merged.col.set(part.col, firstVertex * 4);
    merged.bone.set(part.bone, firstVertex * 4);
    for (let i = 0; i < part.index.length; i++) merged.index[firstIndex + i] = part.index[i]! + firstVertex;
    firstVertex += part.pos.length / 3;
    firstIndex += part.index.length;
  }
  return merged;
}

const UP: Point = [0, 1, 0];

/** Normal of a grid of points, on the side to which `facing` points. */
function gridNormal(rows: Point[][], row: number, column: number, facing: Point): Point {
  const after = rows[Math.min(rows.length - 1, row + 1)]![column]!;
  const before = rows[Math.max(0, row - 1)]![column]!;
  const line = rows[row]!;
  const right = line[Math.min(line.length - 1, column + 1)]!;
  const left = line[Math.max(0, column - 1)]!;
  const ux = after[0] - before[0];
  const uy = after[1] - before[1];
  const uz = after[2] - before[2];
  const vx = right[0] - left[0];
  const vy = right[1] - left[1];
  const vz = right[2] - left[2];
  const x = uy * vz - uz * vy;
  const y = uz * vx - ux * vz;
  const z = ux * vy - uy * vx;
  const isBehind = x * facing[0] + y * facing[1] + z * facing[2] < 0;
  const factor = (isBehind ? -1 : 1) / (Math.hypot(x, y, z) || 1);
  return [x * factor, y * factor, z * factor];
}

/**
 * Flat leaf with an upper and a lower side, for wings and tails.
 * rows: points across the leaf, from its root to its tip; u runs along the rows, v across them.
 * bones: two bones and the weight of the first one. facing: roughly where the upper side looks.
 */
export function sheet(
  rows: Point[][],
  thickness: number,
  bones: (u: number) => [number, number, number],
  paint: (u: number, v: number, isTop: boolean) => Paint,
  facing = UP,
): Skin {
  const builder = new SkinBuilder();
  const lastRow = rows.length - 1;
  const lastColumn = rows[0]!.length - 1;
  for (const side of [1, -1]) {
    const isTop = side > 0;
    const first = builder.vertexCount;
    for (let row = 0; row <= lastRow; row++)
      for (let column = 0; column <= lastColumn; column++) {
        const point = rows[row]![column]!;
        const [nx, ny, nz] = gridNormal(rows, row, column, facing);
        const height = thickness * side * Math.sin(Math.PI * clamp(column / lastColumn, 0.02, 0.98));
        builder.addVertex(
          [point[0] + nx * height, point[1] + ny * height, point[2] + nz * height],
          [nx * side, ny * side, nz * side],
          paint(row / lastRow, column / lastColumn, isTop),
          ...bones(row / lastRow),
        );
      }
    for (let row = 0; row < lastRow; row++)
      for (let column = 0; column < lastColumn; column++) {
        const a = first + row * (lastColumn + 1) + column;
        const b = a + 1;
        const c = a + lastColumn + 1;
        const d = c + 1;
        if (isTop) builder.addTriangles(a, b, c, b, d, c);
        else builder.addTriangles(a, c, b, b, c, d);
      }
  }
  return builder.build();
}

/** Segment of a leg along the +x axis. The pose puts it into its place. */
function limbSegment(
  length: number,
  radius: number,
  ringCount: number,
  bulge: number,
  bone: number,
  paint: (t: number) => Paint,
): Skin {
  const builder = new SkinBuilder();
  for (let ring = 0; ring <= ringCount; ring++)
    for (let side = 0; side <= LIMB_SIDES; side++) {
      const t = ring / ringCount;
      const angle = (side / LIMB_SIDES) * Math.PI * 2;
      const isEnd = ring === 0 || ring === ringCount;
      const r = (radius * (1 - 0.35 * t) + radius * bulge * Math.sin(Math.PI * t)) * (isEnd ? 0.75 : 1);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      builder.addVertex([t * length, cos * r, sin * r], [0, cos, sin], paint(t), bone);
    }
  builder.connectRings(ringCount, LIMB_SIDES);
  return builder.build();
}

/**
 * Legs of three segments, each with a bone of its own from `firstBone` on.
 * radii: of the three segments. paint: colour at t (0..1 along the segment), by segment and leg.
 * bulge: how much thicker a segment is in its middle.
 */
export function limbs(
  legs: Leg[],
  firstBone: number,
  radii: Point,
  paint: (t: number, segment: number, leg: number) => Paint,
  ringCount = 7,
  bulge = 0.29,
): Skin[] {
  return legs.flatMap((leg, legIndex) =>
    leg.len.map((length, segment) =>
      limbSegment(length, radii[segment]!, ringCount, bulge, firstBone + legIndex * 3 + segment, (t) =>
        paint(t, segment, legIndex),
      ),
    ),
  );
}

/** Unit vector across `direction`, as close to +y as possible. */
function acrossVector([x, y, z]: Point): Point {
  const ux = -y * x;
  const uy = 1 - y * y;
  const uz = -y * z;
  // the direction is vertical itself
  if (uy < 0.02) return [1, 0, 0];
  const length = Math.hypot(ux, uy, uz);
  return [ux / length, uy / length, uz / length];
}

/** Thin rod along a line of points: feelers and legs that do not move on their own. */
export function wire(points: Point[], startRadius: number, endRadius: number, bone: number, paint: Paint): Skin {
  const builder = new SkinBuilder();
  const last = points.length - 1;
  points.forEach((point, i) => {
    const before = points[Math.max(0, i - 1)]!;
    const after = points[Math.min(last, i + 1)]!;
    const dx = after[0] - before[0];
    const dy = after[1] - before[1];
    const dz = after[2] - before[2];
    const length = Math.hypot(dx, dy, dz) || 1;
    const [x, y, z]: Point = [dx / length, dy / length, dz / length];
    const [ux, uy, uz] = acrossVector([x, y, z]);
    const vx = y * uz - z * uy;
    const vy = z * ux - x * uz;
    const vz = x * uy - y * ux;
    const radius = lerp(startRadius, endRadius, i / last);
    for (let side = 0; side <= WIRE_SIDES; side++) {
      const angle = (side / WIRE_SIDES) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const nx = ux * cos + vx * sin;
      const ny = uy * cos + vy * sin;
      const nz = uz * cos + vz * sin;
      builder.addVertex(
        [point[0] + nx * radius, point[1] + ny * radius, point[2] + nz * radius],
        [nx, ny, nz],
        paint,
        bone,
      );
    }
  });
  builder.connectRings(last, WIRE_SIDES);
  return builder.build();
}
