// Collects the vertices of a flower mesh.
import { clamp, lerp, TAU } from '../../../../shared/rng.ts';
import type { RGB } from './colors.ts';

export type Point = [number, number, number];

/** Part of the flower, as in the shader. Leaves and stem follow the curve of the stem, the others the head. */
export const Part = { petal: 0, core: 1, green: 2, leaf: 3, stem: 4 } as const;

export interface FlowerMesh {
  pos: Float32Array;
  /** normal and translucency, -127..127 */
  normals: Int8Array;
  /** square root of the linear colour, 0..255 */
  colors: Uint8Array;
  /** per vertex: distance from the centre for folding the petals, ultraviolet, position along the stem, part */
  parameters: Float32Array;
  /** vertex indexes, three per triangle */
  indices: number[];
}

interface Vertex {
  position: Point;
  color: RGB;
  part: number;
  /** 0 centre … 1 tip: how far the vertex moves when the petals close */
  fold?: number;
  /** reflected ultraviolet, 0..1 */
  ultraviolet?: number;
  stemPosition?: number;
  translucency?: number;
  /** without it the normal is calculated from the triangles */
  normal?: Point;
}

/** Curved surface of columns × rows quads; u and v run from 0 to 1. */
interface Surface {
  columns: number;
  rows: number;
  point: (u: number, v: number) => Point;
  color: (u: number, v: number) => RGB;
  part: number;
  translucency: number;
  fold: (u: number, v: number) => number;
  ultraviolet: (u: number, v: number) => number;
  stemPosition?: number;
}

/** Small closed cone with `sides` sides and a flat tip. */
interface Spike {
  from: Point;
  to: Point;
  startRadius: number;
  endRadius: number;
  sides: number;
  startColor: RGB;
  endColor: RGB;
  part: number;
  ultraviolet?: number;
}

/** Ellipsoid, or its part between two heights (0 top … 1 bottom). */
interface Ball {
  center: Point;
  radii: Point;
  columns: number;
  rows: number;
  color: (u: number, v: number) => RGB;
  part: number;
  ultraviolet?: number;
  top?: number;
  bottom?: number;
}

export class FlowerBuilder {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly parameters: number[] = [];
  private readonly translucencies: number[] = [];
  private readonly normals: (Point | null)[] = [];
  private readonly indexes: number[] = [];

  get vertexCount() {
    return this.positions.length / 3;
  }

  /** Returns the number of the vertex. */
  addVertex(vertex: Vertex): number {
    this.positions.push(...vertex.position);
    this.colors.push(...vertex.color);
    this.parameters.push(vertex.fold ?? 0, vertex.ultraviolet ?? 0, vertex.stemPosition ?? 0, vertex.part);
    this.translucencies.push(vertex.translucency ?? 0);
    this.normals.push(vertex.normal ?? null);
    return this.vertexCount - 1;
  }

  addTriangle(a: number, b: number, c: number) {
    this.indexes.push(a, b, c);
  }

  /** Connects a grid of vertices. isFlipped: the surface faces the other way. */
  private connectGrid(first: number, columns: number, rows: number, isFlipped: boolean) {
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const a = first + row * (columns + 1) + column;
        const b = a + 1;
        const c = a + columns + 1;
        const d = c + 1;
        if (isFlipped) this.indexes.push(a, b, c, b, d, c);
        else this.indexes.push(a, c, b, b, c, d);
      }
  }

  addSurface(surface: Surface) {
    const { columns, rows, part, translucency, stemPosition } = surface;
    const first = this.vertexCount;
    for (let row = 0; row <= rows; row++)
      for (let column = 0; column <= columns; column++) {
        const u = column / columns;
        const v = row / rows;
        this.addVertex({
          position: surface.point(u, v),
          color: surface.color(u, v),
          part,
          fold: surface.fold(u, v),
          ultraviolet: surface.ultraviolet(u, v),
          stemPosition,
          translucency,
        });
      }
    this.connectGrid(first, columns, rows, false);
  }

  addSpike(spike: Spike) {
    const { from, to, startRadius, endRadius, sides, part, ultraviolet } = spike;
    const { axis, across, side } = spikeFrame(from, to);
    const first = this.vertexCount;
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * TAU;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const out: Point = [
        across[0] * cos + side[0] * sin,
        across[1] * cos + side[1] * sin,
        across[2] * cos + side[2] * sin,
      ];
      this.addVertex({
        position: offset(from, out, startRadius),
        color: spike.startColor,
        part,
        ultraviolet,
        normal: out,
      });
      this.addVertex({
        position: offset(to, out, endRadius),
        color: spike.endColor,
        part,
        ultraviolet,
        normal: [out[0] + axis[0] * 0.5, out[1] + axis[1] * 0.5, out[2] + axis[2] * 0.5],
      });
    }
    const top = this.addVertex({
      position: [
        to[0] + axis[0] * endRadius * 0.4,
        to[1] + axis[1] * endRadius * 0.4,
        to[2] + axis[2] * endRadius * 0.4,
      ],
      color: spike.endColor,
      part,
      ultraviolet,
      normal: axis,
    });
    for (let i = 0; i < sides; i++) {
      const a = first + i * 2;
      const b = first + ((i + 1) % sides) * 2;
      this.indexes.push(a, b, a + 1, b, b + 1, a + 1, a + 1, b + 1, top);
    }
  }

  addBall(ball: Ball) {
    const { center, radii, columns, rows, part, ultraviolet, top = 0, bottom = 1 } = ball;
    const first = this.vertexCount;
    for (let row = 0; row <= rows; row++)
      for (let column = 0; column <= columns; column++) {
        const longitude = (column / columns) * TAU;
        const latitude = lerp(top, bottom, row / rows) * Math.PI;
        const ringRadius = Math.sin(latitude);
        const x = Math.cos(longitude) * ringRadius;
        const y = Math.cos(latitude);
        const z = Math.sin(longitude) * ringRadius;
        const length = Math.hypot(x / radii[0], y / radii[1], z / radii[2]);
        this.addVertex({
          position: [center[0] + x * radii[0], center[1] + y * radii[1], center[2] + z * radii[2]],
          color: ball.color(column / columns, row / rows),
          part,
          ultraviolet,
          normal: [x / radii[0] / length, y / radii[1] / length, z / radii[2] / length],
        });
      }
    this.connectGrid(first, columns, rows, true);
  }

  /** Tube around the y axis with radius 1 at every height; the shader bends it along the stem. */
  addStem(columns: number, rows: number, radius: (t: number) => number, color: (t: number) => RGB) {
    const first = this.vertexCount;
    for (let row = 0; row <= rows; row++)
      for (let column = 0; column <= columns; column++) {
        const angle = (column / columns) * TAU;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const t = row / rows;
        const r = radius(t);
        this.addVertex({
          position: [cos * r, 0, sin * r],
          color: color(t),
          part: Part.stem,
          stemPosition: t,
          translucency: 0.2,
          normal: [cos, 0, sin],
        });
      }
    this.connectGrid(first, columns, rows, true);
  }

  /** Normals from the triangles around every vertex, larger triangles count more. */
  private triangleNormals(): Float32Array {
    const { positions, indexes } = this;
    const normals = new Float32Array(positions.length);
    for (let i = 0; i < indexes.length; i += 3) {
      const a = indexes[i]! * 3;
      const b = indexes[i + 1]! * 3;
      const c = indexes[i + 2]! * 3;
      const ux = positions[b]! - positions[a]!;
      const uy = positions[b + 1]! - positions[a + 1]!;
      const uz = positions[b + 2]! - positions[a + 2]!;
      const vx = positions[c]! - positions[a]!;
      const vy = positions[c + 1]! - positions[a + 1]!;
      const vz = positions[c + 2]! - positions[a + 2]!;
      const x = uy * vz - uz * vy;
      const y = uz * vx - ux * vz;
      const z = ux * vy - uy * vx;
      for (const corner of [a, b, c]) {
        normals[corner]! += x;
        normals[corner + 1]! += y;
        normals[corner + 2]! += z;
      }
    }
    return normals;
  }

  build(): FlowerMesh {
    const { vertexCount } = this;
    const triangleNormals = this.triangleNormals();
    const normals = new Int8Array(vertexCount * 4);
    const colors = new Uint8Array(vertexCount * 4);
    for (let i = 0; i < vertexCount; i++) {
      const normal = this.normals[i] ?? triangleNormals.subarray(i * 3, i * 3 + 3);
      const length = Math.hypot(normal[0]!, normal[1]!, normal[2]!) || 1;
      for (let axis = 0; axis < 3; axis++) {
        normals[i * 4 + axis] = Math.round((normal[axis]! / length) * 127);
        colors[i * 4 + axis] = Math.round(Math.sqrt(clamp(this.colors[i * 3 + axis]!)) * 255);
      }
      normals[i * 4 + 3] = Math.round(this.translucencies[i]! * 127);
      colors[i * 4 + 3] = 255;
    }
    return {
      pos: new Float32Array(this.positions),
      normals,
      colors,
      parameters: new Float32Array(this.parameters),
      indices: this.indexes,
    };
  }
}

const offset = (point: Point, direction: Point, distance: number): Point => [
  point[0] + direction[0] * distance,
  point[1] + direction[1] * distance,
  point[2] + direction[2] * distance,
];

/** Unit vectors along a spike and across it. */
function spikeFrame(from: Point, to: Point): { axis: Point; across: Point; side: Point } {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const length = Math.hypot(dx, dy, dz) || 1;
  const axis: Point = [dx / length, dy / length, dz / length];
  const helper: Point = Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const x = axis[1] * helper[2] - axis[2] * helper[1];
  const y = axis[2] * helper[0] - axis[0] * helper[2];
  const z = axis[0] * helper[1] - axis[1] * helper[0];
  const acrossLength = Math.hypot(x, y, z) || 1;
  const across: Point = [x / acrossLength, y / acrossLength, z / acrossLength];
  const side: Point = [
    across[1] * axis[2] - across[2] * axis[1],
    across[2] * axis[0] - across[0] * axis[2],
    across[0] * axis[1] - across[1] * axis[0],
  ];
  return { axis, across, side };
}
