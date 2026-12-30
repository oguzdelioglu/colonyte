// Collects the vertices of solid things that are drawn with one call.
import { clamp } from '../../../../shared/rng.ts';
import { type Mesh, mesh } from '../../engine/gl.ts';

export type Vec3 = [number, number, number];

export interface SolidVertex {
  position: Vec3;
  /** any length */
  normal: Vec3;
  /** 1 open … 0 in a deep crack */
  openness: number;
  /** where the shader reads the pattern of the material; the meaning depends on the material */
  pattern: Vec3;
  /** number in Mat */
  material: number;
  /** 0..1, makes bodies of one material look different */
  seed?: number;
  /** 0..1, a second colour of the material */
  tint?: number;
  /** 0..1, a size that the material needs */
  extra?: number;
}

/** Sphere around a mesh, for culling. */
interface BoundingSphere {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export class SolidBuilder {
  private readonly positions: number[] = [];
  /** three values of the normal and the openness, -127..127 */
  private readonly normals: number[] = [];
  private readonly patterns: number[] = [];
  /** material, then seed, tint and extra as 0..255 */
  private readonly materials: number[] = [];
  private indexes: number[] = [];
  private readonly min: Vec3 = [1e9, 1e9, 1e9];
  private readonly max: Vec3 = [-1e9, -1e9, -1e9];

  get vertexCount() {
    return this.positions.length / 3;
  }

  get isEmpty() {
    return this.indexes.length === 0;
  }

  /** Returns the number of the vertex. */
  addVertex(vertex: SolidVertex): number {
    const { position, normal, seed = 0, tint = 0, extra = 0 } = vertex;
    this.positions.push(...position);
    const length = Math.hypot(normal[0], normal[1], normal[2]) || 1;
    this.normals.push(
      Math.round((normal[0] / length) * 127),
      Math.round((normal[1] / length) * 127),
      Math.round((normal[2] / length) * 127),
      Math.round(clamp(vertex.openness) * 127),
    );
    this.patterns.push(...vertex.pattern);
    this.materials.push(
      vertex.material,
      Math.round(seed * 255),
      Math.round(clamp(tint) * 255),
      Math.round(clamp(extra) * 255),
    );
    for (let axis = 0; axis < 3; axis++) {
      const value = position[axis]!;
      if (value < this.min[axis]!) this.min[axis] = value;
      if (value > this.max[axis]!) this.max[axis] = value;
    }
    return this.vertexCount - 1;
  }

  positionOf(index: number): Vec3 {
    return [this.positions[index * 3]!, this.positions[index * 3 + 1]!, this.positions[index * 3 + 2]!];
  }

  /** Moves a vertex a little; the bounds stay as they are. normal: unit vector. */
  moveVertex(index: number, position: Vec3, normal: Vec3) {
    for (let axis = 0; axis < 3; axis++) {
      this.positions[index * 3 + axis] = position[axis]!;
      this.normals[index * 4 + axis] = Math.round(normal[axis]! * 127);
    }
  }

  setPatternY(index: number, value: number) {
    this.patterns[index * 3 + 1] = value;
  }

  /**
   * Surface of columns × rows quads. vertexAt adds the vertex of a grid point and returns its number.
   * isFlipped: the surface faces the other way.
   */
  addGrid(columns: number, rows: number, vertexAt: (column: number, row: number) => number, isFlipped = false) {
    const vertices: number[] = [];
    for (let row = 0; row <= rows; row++)
      for (let column = 0; column <= columns; column++) vertices.push(vertexAt(column, row));
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const a = vertices[row * (columns + 1) + column]!;
        const b = vertices[row * (columns + 1) + column + 1]!;
        const c = vertices[(row + 1) * (columns + 1) + column]!;
        const d = vertices[(row + 1) * (columns + 1) + column + 1]!;
        if (isFlipped) this.indexes.push(a, b, c, b, d, c);
        else this.indexes.push(a, c, b, b, c, d);
      }
  }

  /**
   * Drops the triangles with an edge longer than maxLength: a surface found with rays must not hang like a curtain
   * from the edge of a near body to the one behind it.
   */
  dropLongTriangles(maxLength: number) {
    const { positions, indexes } = this;
    const isLong = (a: number, b: number) =>
      Math.hypot(
        positions[a * 3]! - positions[b * 3]!,
        positions[a * 3 + 1]! - positions[b * 3 + 1]!,
        positions[a * 3 + 2]! - positions[b * 3 + 2]!,
      ) > maxLength;
    const kept: number[] = [];
    for (let i = 0; i < indexes.length; i += 3) {
      const a = indexes[i]!;
      const b = indexes[i + 1]!;
      const c = indexes[i + 2]!;
      if (!isLong(a, b) && !isLong(b, c) && !isLong(c, a)) kept.push(a, b, c);
    }
    this.indexes = kept;
  }

  boundingSphere(): BoundingSphere {
    const { min, max } = this;
    return {
      x: (min[0] + max[0]) / 2,
      y: (min[1] + max[1]) / 2,
      z: (min[2] + max[2]) / 2,
      radius: Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2,
    };
  }

  build(): Mesh {
    return mesh(
      {
        0: { data: new Float32Array(this.positions), size: 3 },
        1: { data: new Int8Array(this.normals), size: 4, norm: true },
        2: { data: new Float32Array(this.patterns), size: 3 },
        3: { data: new Uint8Array(this.materials), size: 4, int: true },
      },
      this.indexes,
    );
  }
}
