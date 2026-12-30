// Tiles of grass and clover. A level of detail draws the same plants for all its tiles, as instances of one small mesh.
import { gl, type Mesh, mesh } from '../../engine/gl.ts';
import { createInstanceBuffer } from '../common/instances.ts';

/** Most tiles per level of detail. */
export const MAX_TILES = 6144;

/** Mesh of a single plant: x is the side (-1, 1), y the height 0..1, z the part of the plant. */
interface Plant {
  vertices: Float32Array;
  indexes: number[];
}

export interface TileLevel {
  plantsPerTile: number;
  /** used up to this distance */
  far: number;
  mesh: Mesh;
  buffer: WebGLBuffer;
  tileCount: number;
  /** x and z of the corner of every tile */
  corners: Float32Array;
}

export function createTileLevel(plant: Plant, plantsPerTile: number, far: number): TileLevel {
  const buffer = createInstanceBuffer(MAX_TILES * 8);
  return {
    plantsPerTile,
    far,
    buffer,
    tileCount: 0,
    corners: new Float32Array(MAX_TILES * 2),
    mesh: mesh(
      { 0: { data: plant.vertices, size: 3 }, 1: { data: buffer, size: 2, type: gl.FLOAT, div: plantsPerTile } },
      plant.indexes,
    ),
  };
}

export function addTile(level: TileLevel, x: number, z: number) {
  if (level.tileCount >= MAX_TILES) return;
  level.corners[level.tileCount * 2] = x;
  level.corners[level.tileCount * 2 + 1] = z;
  level.tileCount++;
}

/** Adds a tile to the first level that reaches as far as `distance`. */
export function addTileByDistance(levels: TileLevel[], distance: number, x: number, z: number) {
  for (const level of levels) {
    if (distance >= level.far) continue;
    addTile(level, x, z);
    return;
  }
}

/** A blade that ends in a point. */
export function bladePlant(segments: number): Plant {
  const vertices: number[] = [];
  const indexes: number[] = [];
  for (let i = 0; i < segments; i++) vertices.push(-1, i / segments, 0, 1, i / segments, 0);
  vertices.push(0, 1, 0);
  for (let i = 0; i < segments - 1; i++) {
    const a = i * 2;
    indexes.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const last = (segments - 1) * 2;
  indexes.push(last, last + 1, last + 2);
  return { vertices: new Float32Array(vertices), indexes };
}

/** Three leaflets (parts 0 to 2) and the stalk (part 3), each a strip of two quads. */
export function cloverPlant(): Plant {
  const vertices: number[] = [];
  const indexes: number[] = [];
  const addStrip = (part: number, middle: number, end: number) => {
    const a = vertices.length / 3;
    vertices.push(-1, 0, part, 1, 0, part, -1, middle, part, 1, middle, part, -1, end, part, 1, end, part);
    indexes.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a + 2, a + 3, a + 4, a + 3, a + 5, a + 4);
  };
  for (let leaflet = 0; leaflet < 3; leaflet++) addStrip(leaflet, 0.55, 1.05);
  addStrip(3, 0.5, 1);
  return { vertices: new Float32Array(vertices), indexes };
}
