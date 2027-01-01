// Joins the parts of a body to one skinned mesh and their hairs to one list of instances.
import type { Geo } from '../engine/geo.ts';
import { Color, V3 } from '../engine/math.ts';
import { type HairData, HairList, type HairSpec, type SkinFn } from './builder/hair.ts';
import { BONES, FLOWER_MATERIAL, type Skeleton } from './rig.ts';

export { HAIR_STRIDE, type HairData, type HairSpec, type Skin, type SkinFn } from './builder/hair.ts';

export interface MeshData {
  pos: Float32Array;
  /** normal as signed 16-bit numbers, four per vertex */
  nrm: Int16Array;
  uv: Float32Array;
  /** linear colour as 16-bit numbers, four per vertex */
  col: Uint16Array;
  /** per vertex: bone A, bone B, weight of B (0..255), material */
  skin: Uint8Array;
  index: Uint32Array;
  /** number of indexes that belong to closed parts; the double-sided parts follow */
  solid: number;
}

export interface BeeModel {
  mesh: MeshData;
  hair: HairData | null;
  sk: Skeleton;
  /** per material: [roughness, coat, roughness of the coat, environment, relief, layer of the relief texture] */
  materials: number[][];
}

interface Part {
  geo: Geo;
  material: number;
  skin: SkinFn;
  offset: V3;
  doubleSided: boolean;
}

/** Position of the layer in a material. */
const MATERIAL_LAYER = 5;
/** Layer of the relief texture with the facets of the eyes. */
const EYE_LAYER = 1;
/** Repeats of the relief texture over a part. */
const EYE_REPEAT = [9, 13] as const;
const SKIN_REPEAT = [6, 4] as const;
/** The flower on the head has no relief but reads its own place on a petal. */
const FLOWER_REPEAT = [1, 1] as const;

function repeatOf(material: number, layer: number | undefined) {
  if (material === FLOWER_MATERIAL) return FLOWER_REPEAT;
  return layer === EYE_LAYER ? EYE_REPEAT : SKIN_REPEAT;
}

export class Builder {
  private seed = 7;
  /** Random number 0..1. The looks of a bee depend on the order of the calls. */
  rnd = () => {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  };
  pick = <T>(choices: T[]): T => choices[Math.floor(this.rnd() * choices.length)]!;
  private parts: Part[] = [];
  private hairList = new HairList(this.rnd);
  materials: number[][] = [];
  sk: Skeleton = { pivot: new Float32Array(BONES * 3), legs: [], wings: [], probTip: [0, 0, 0] };
  /** detail of the mesh (1 = original) */
  q: number;
  /** factor for the number of hairs; 0: none, because the low levels of detail use the hairs of the highest one */
  hairScale: number;

  constructor(q: number, hairScale: number) {
    this.q = q;
    this.hairScale = hairScale;
  }

  /** Scales a number of segments by the detail of the mesh. */
  seg = (n: number, min = 6) => Math.max(min, Math.round(n * this.q));

  /** Adds a material and returns its number. */
  material(rough: number, coat: number, coatR: number, env: number, bump: number, layer: number) {
    this.materials.push([rough, coat, coatR, env, bump, layer]);
    return this.materials.length - 1;
  }

  pivot(bone: number, x: number, y: number, z: number) {
    this.sk.pivot.set([x, y, z], bone * 3);
  }

  /** Lets `paint` set the colour of every vertex. */
  color(geo: Geo, paint: (v: V3, k: Color, i: number) => void) {
    const vertex = new V3();
    const color = new Color();
    for (let i = 0; i < geo.count; i++) {
      paint(vertex.from(geo.positions, i), color, i);
      geo.colors[i * 3] = color.r;
      geo.colors[i * 3 + 1] = color.g;
      geo.colors[i * 3 + 2] = color.b;
    }
    return geo;
  }

  add(geo: Geo, material: number, skin: SkinFn, offset = new V3(), doubleSided = false) {
    this.parts.push({ geo, material, skin, offset, doubleSided });
    return geo;
  }

  /** Hairs spread evenly over the surface of a part. */
  hairs(geo: Geo, count: number, offset: V3, skin: SkinFn, specify: (p: V3, n: V3) => HairSpec | null) {
    if (!this.hairScale) return;
    this.hairList.grow(geo, Math.round(count * this.hairScale), offset, skin, specify);
  }

  build(): BeeModel {
    return { mesh: this.buildMesh(), hair: this.hairList.pack(), sk: this.sk, materials: this.materials };
  }

  private buildMesh(): MeshData {
    const parts = this.parts.slice().sort((a, b) => +a.doubleSided - +b.doubleSided);
    let vertexCount = 0;
    let indexCount = 0;
    for (const { geo } of parts) {
      vertexCount += geo.count;
      indexCount += geo.indices.length;
    }
    const mesh: MeshData = {
      pos: new Float32Array(vertexCount * 3),
      nrm: new Int16Array(vertexCount * 4),
      uv: new Float32Array(vertexCount * 2),
      col: new Uint16Array(vertexCount * 4),
      skin: new Uint8Array(vertexCount * 4),
      index: new Uint32Array(indexCount),
      solid: 0,
    };
    let firstVertex = 0;
    let firstIndex = 0;
    for (const part of parts) {
      const { geo, doubleSided } = part;
      this.writeVertices(mesh, part, firstVertex);
      for (let i = 0; i < geo.indices.length; i++) mesh.index[firstIndex + i] = geo.indices[i]! + firstVertex;
      firstVertex += geo.count;
      firstIndex += geo.indices.length;
      if (!doubleSided) mesh.solid = firstIndex;
    }
    return mesh;
  }

  private writeVertices(mesh: MeshData, { geo, material, skin, offset }: Part, firstVertex: number) {
    const [repeatU, repeatV] = repeatOf(material, this.materials[material]![MATERIAL_LAYER]);
    const vertex = new V3();
    for (let i = 0; i < geo.count; i++) {
      const target = firstVertex + i;
      const [boneA, boneB, weight] =
        typeof skin === 'number' ? [skin, skin, 0] : skin(vertex.from(geo.positions, i), i);
      mesh.pos[target * 3] = geo.positions[i * 3]! + offset.x;
      mesh.pos[target * 3 + 1] = geo.positions[i * 3 + 1]! + offset.y;
      mesh.pos[target * 3 + 2] = geo.positions[i * 3 + 2]! + offset.z;
      for (let k = 0; k < 3; k++) {
        mesh.nrm[target * 4 + k] = Math.round(geo.normalData[i * 3 + k]! * 32767);
        mesh.col[target * 4 + k] = Math.round(Math.min(1, geo.colors[i * 3 + k]!) * 65535);
      }
      mesh.uv[target * 2] = geo.uv[i * 2]! * repeatU;
      mesh.uv[target * 2 + 1] = geo.uv[i * 2 + 1]! * repeatV;
      mesh.skin[target * 4] = boneA;
      mesh.skin[target * 4 + 1] = boneB;
      mesh.skin[target * 4 + 2] = Math.round(weight * 255);
      mesh.skin[target * 4 + 3] = material;
    }
  }
}
