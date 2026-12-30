// Meshes, materials and textures of a species on the graphics card.
import { type Attr, buffer, gl, type Mesh, mesh, textureArray } from '../../engine/gl.ts';
import { type BeeModel, HAIR_STRIDE, type HairData, type MeshData } from '../builder.ts';
import type { Skeleton } from '../rig.ts';

type Triple = [number, number, number];

/** A level of detail of the body. */
export interface BodyLod {
  m: Mesh;
  /** number of indexes of the closed parts; the double-sided parts follow */
  solid: number;
  /** per instance: row in the data texture */
  rows: WebGLBuffer;
}

export interface HairSet {
  /** hairs of 5 and of 2 segments */
  m5: Mesh;
  m2: Mesh;
  count: number;
}

export interface Species {
  sk: Skeleton;
  lods: BodyLod[];
  hair: HairSet | null;
  /** per material: roughness, coat, roughness of the coat, environment */
  mat: Float32Array;
  /** per material: relief, layer of the relief texture */
  bump: Float32Array;
  wing: WebGLTexture;
  wingPos: Float32Array;
  /** number of the pollen material */
  pollenMat: number;
  wingTint: Triple;
  wingK: Triple;
  /** colour of the fur on bodies that are drawn without hairs */
  fur: Triple;
}

/** What a species has in addition to its models. */
export type SpeciesLook = Pick<Species, 'pollenMat' | 'wingTint' | 'wingK' | 'fur'>;

const MAX_MATERIALS = 12;

/** Attribute locations of the shaders. */
const ROW_LOCATION = 7;
const HAIR_SKIN_LOCATION = 8;
/** Attributes in the data of a hair: location, components, offset in bytes. */
const HAIR_ATTRIBUTES = [
  { location: 1, size: 3, offset: 0 },
  { location: 2, size: 3, offset: 12 },
  { location: 3, size: 3, offset: 24 },
  { location: 4, size: 3, offset: 36 },
  { location: 5, size: 3, offset: 48 },
  { location: 6, size: 4, offset: 60 },
];
const HAIR_BYTES = HAIR_STRIDE * 4;

/** An empty buffer that is filled in every frame. */
export const dynamicBuffer = (bytes: number) => buffer(bytes, gl.DYNAMIC_DRAW);

/** Uploads data of instances and returns the buffer, which several meshes share. */
const instanceBuffer = (attribute: Attr) => mesh({ 1: attribute }).buffers[1]!;

function bodyLod(data: MeshData, maxInstances: number): BodyLod {
  const rows = dynamicBuffer(maxInstances * 4);
  const m = mesh(
    {
      0: { data: data.pos, size: 3 },
      1: { data: data.nrm, size: 3, norm: true, stride: 8 },
      2: { data: data.uv, size: 2 },
      3: { data: data.col, size: 3, norm: true, stride: 8 },
      4: { data: data.skin, size: 4, int: true },
      [ROW_LOCATION]: { data: rows, size: 1, type: gl.INT, int: true, div: 1 },
    },
    data.index,
  );
  return { rows, solid: data.solid, m };
}

/** A strip along a hair: position along it (0..1) and side (-1 or 1). */
function hairStrip(segments: number) {
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= segments; i++) positions.push(i / segments, -1, 0, i / segments, 1, 0);
  for (let i = 0; i < segments; i++) {
    const k = i * 2;
    index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  return { positions: new Float32Array(positions), index };
}

function hairSet(hair: HairData): HairSet {
  const values = instanceBuffer({ data: hair.a, size: 3, stride: HAIR_BYTES, div: 1 });
  const skins = instanceBuffer({ data: hair.skin, size: 4, int: true, div: 1 });
  const hairMesh = (segments: number) => {
    const { positions, index } = hairStrip(segments);
    const attributes: Record<number, Attr> = {
      0: { data: positions, size: 3 },
      [HAIR_SKIN_LOCATION]: { data: skins, size: 4, int: true, div: 1, type: gl.UNSIGNED_BYTE },
    };
    for (const { location, size, offset } of HAIR_ATTRIBUTES)
      attributes[location] = { data: values, size, stride: HAIR_BYTES, offset, div: 1, type: gl.FLOAT };
    return mesh(attributes, index);
  };
  return { m5: hairMesh(5), m2: hairMesh(2), count: hair.count };
}

/** `models` are the levels of detail, from fine to coarse. The hairs may come from any of them. */
export function createSpecies(
  models: BeeModel[],
  maxInstances: number,
  wings: Uint8Array[],
  [wingWidth, wingHeight]: [number, number],
  look: SpeciesLook,
): Species {
  const finest = models[0]!;
  const lods = models.map((model) => bodyLod(model.mesh, maxInstances));
  const hair = models.find((model) => model.hair)?.hair;
  const hairs = hair ? hairSet(hair) : null;
  const mat = new Float32Array(MAX_MATERIALS * 4);
  const bump = new Float32Array(MAX_MATERIALS * 2);
  finest.materials.forEach((material, i) => {
    mat.set(material.slice(0, 4), i * 4);
    bump.set(material.slice(4, 6), i * 2);
  });
  return {
    sk: finest.sk,
    lods,
    hair: hairs,
    mat,
    bump,
    wing: textureArray(wingWidth, wingHeight, wings, { filter: 'mip' }),
    wingPos: new Float32Array(finest.sk.wings.flatMap((wing) => wing.pos)),
    ...look,
  };
}

/** Flat grid for a wing. `rows` is the buffer with the data of the instances. */
export function wingGrid(columns: number, lines: number, rows: WebGLBuffer): Mesh {
  const uv: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= lines; j++) for (let i = 0; i <= columns; i++) uv.push(i / columns, 1 - j / lines);
  for (let j = 0; j < lines; j++)
    for (let i = 0; i < columns; i++) {
      const a = i + (columns + 1) * j;
      const b = a + columns + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  return mesh(
    {
      2: { data: new Float32Array(uv), size: 2 },
      [ROW_LOCATION]: { data: rows, size: 4, type: gl.INT, int: true, div: 1 },
    },
    index,
  );
}
