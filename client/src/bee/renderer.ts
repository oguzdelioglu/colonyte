// Draws all bees from one data texture. Each level of detail of a body is a single instanced draw call.
import { drawMesh, gl, type Mesh, Program, texture, textureArray, type UniVal, updateTexture } from '../engine/gl.ts';
import type { BeeModel } from './builder.ts';
import {
  type BodyLod,
  createSpecies,
  dynamicBuffer,
  type HairSet,
  type Species,
  wingGrid,
} from './renderer/species.ts';
import { ROW } from './rig.ts';
import { BODY_F, BODY_V, DEPTH_F, DEPTH_V, HAIR_F, HAIR_V, WING_F, WING_V } from './shaders.ts';

export type { Species } from './renderer/species.ts';

/** One animal that is drawn in this frame. */
export interface Draw {
  /** row in the data texture */
  row: number;
  sp: number;
  lod: number;
  hairs: number;
  /** factor for the width of the hairs */
  hairW: number;
  /** copies of each wing, for the blur of the beat */
  wings: number;
  /** negative: the camera is on the right side */
  side: number;
  dist: number;
  shadow: boolean;
  /** position relative to the camera */
  x?: number;
  y?: number;
  z?: number;
  /** below 1: drawn transparent */
  alpha?: number;
}

/** Sphere of a shadow cascade, relative to the camera. min: finest level of detail that is used for shadows. */
interface ShadowCull {
  x: number;
  y: number;
  z: number;
  r: number;
  min: number;
}

/** Limits of the instances per draw call. */
const MAX_ROWS = 1024;
const MAX_WINGS = 4096;
const WING_NUMBERS = 4;
const RELIEF_SIZE = 256;
/** Fewer hairs are not drawn. */
const MIN_HAIRS = 8;
/** From this number on the hairs are drawn with five segments instead of two. */
const FINE_HAIRS = 14000;
/** How much the colour of the skin shows the missing hairs, per level of detail. */
const FUR_SHARE = [0, 0, 0.35, 0.8];

const isFaded = (draw: Draw) => (draw.alpha ?? 1) < 1;
const farthestFirst = (a: Draw, b: Draw) => b.dist - a.dist;

export class BeeRenderer {
  max: number;
  /** content of the data texture: one row per animal, see ROW and PARAM in rig.ts */
  data: Float32Array;
  tex: WebGLTexture;
  species: Species[] = [];
  draws: Draw[] = [];
  private body: Program;
  private hair: Program;
  private wing: Program;
  private depth: Program;
  private relief: WebGLTexture;
  private fineWing: Mesh;
  private coarseWing: Mesh;
  /** per wing: row, number of the wing, number of the copy, number of copies */
  private wingBuffer: WebGLBuffer;
  private wingData = new Int32Array(MAX_WINGS * WING_NUMBERS);
  private rowData = new Int32Array(MAX_ROWS);
  /** number of rows that are used in this frame */
  private usedRows = 0;

  /** golden: exactly as the original scene. lowq: without relief. */
  constructor(max: number, bump: Uint8Array[], golden = false, lowq = false) {
    this.max = max;
    const defines = (golden ? '#define GOLDEN\n' : '') + (lowq ? '#define NOBUMP\n' : '');
    this.body = new Program('bee-body', BODY_V, BODY_F, defines);
    this.hair = new Program('bee-hair', HAIR_V, HAIR_F, defines);
    this.wing = new Program('bee-wing', WING_V, WING_F, defines);
    this.depth = new Program('bee-depth', DEPTH_V, DEPTH_F);
    this.data = new Float32Array(ROW.width * 4 * max);
    this.tex = texture(ROW.width, max, null, { fmt: gl.RGBA32F, filter: 'nearest' });
    this.relief = textureArray(RELIEF_SIZE, RELIEF_SIZE, bump, { filter: 'mip', wrap: 'repeat' });
    this.wingBuffer = dynamicBuffer(this.wingData.byteLength);
    this.fineWing = wingGrid(64, 28, this.wingBuffer);
    this.coarseWing = wingGrid(14, 7, this.wingBuffer);
  }

  /** `models` are the levels of detail, from fine to coarse. Returns the number of the species. */
  addSpecies(
    models: BeeModel[],
    wings: Uint8Array[],
    wingSize: [number, number],
    pollenMat: number,
    wingTint: [number, number, number],
    wingK: [number, number, number] = [1, 1, 1],
    fur: [number, number, number] = [0.2, 0.115, 0.04],
  ) {
    this.species.push(createSpecies(models, this.max, wings, wingSize, { pollenMat, wingTint, wingK, fur }));
    return this.species.length - 1;
  }

  // ---- the list of a frame ----

  begin() {
    this.draws.length = 0;
    this.usedRows = 0;
  }

  submit(draw: Draw) {
    this.draws.push(draw);
    if (draw.row >= this.usedRows) this.usedRows = draw.row + 1;
  }

  upload() {
    const { usedRows } = this;
    if (!usedRows) return;
    const used = this.data.subarray(0, usedRows * ROW.width * 4);
    updateTexture(this.tex, 0, 0, ROW.width, usedRows, used, gl.RGBA32F);
  }

  /** Uploads the first rows of `rowData` as the instances of a level of detail. */
  private uploadRows(lod: BodyLod, count: number) {
    gl.bindBuffer(gl.ARRAY_BUFFER, lod.rows);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.rowData, 0, count);
  }

  /** Collects the opaque animals of a species and level of detail and returns their number. */
  private groupBodies(sp: number, lod: number): number {
    let count = 0;
    for (const draw of this.draws)
      if (draw.sp === sp && draw.lod === lod && !isFaded(draw)) this.rowData[count++] = draw.row;
    if (count) this.uploadRows(this.species[sp]!.lods[lod]!, count);
    return count;
  }

  /** Collects the animals whose shadow falls into a cascade. */
  private groupShadows(sp: number, lod: number, cull: ShadowCull): number {
    const { lods } = this.species[sp]!;
    const finest = Math.min(cull.min, lods.length - 1);
    let count = 0;
    for (const draw of this.draws) {
      if (draw.sp !== sp || !draw.shadow || Math.max(draw.lod, finest) !== lod) continue;
      const distance = Math.hypot((draw.x ?? 0) - cull.x, (draw.y ?? 0) - cull.y, (draw.z ?? 0) - cull.z);
      if (distance <= cull.r) this.rowData[count++] = draw.row;
    }
    if (count) this.uploadRows(lods[lod]!, count);
    return count;
  }

  // ---- drawing ----

  /** cull: centre (relative to the camera) and radius of the cascade; min: finest level of detail for shadows. */
  drawDepth(light: ArrayLike<number>, cull: ShadowCull = { x: 0, y: 0, z: 0, r: 1e9, min: 0 }) {
    this.depth.set({ uBees: this.tex, uLight: light });
    this.species.forEach((species, sp) => {
      species.lods.forEach(({ m, solid }, i) => {
        const count = this.groupShadows(sp, i, cull);
        if (!count) return;
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT);
        drawMesh(m, count, 0, solid);
        gl.disable(gl.CULL_FACE);
        drawMesh(m, count, solid, m.indexCount - solid);
      });
    });
  }

  drawBodies(u: Record<string, UniVal>) {
    this.body.set({ ...u, uBees: this.tex, uBumpTex: this.relief });
    this.species.forEach((species, sp) => {
      species.lods.forEach((lod, i) => {
        const count = this.groupBodies(sp, i);
        if (!count) return;
        this.body.set({
          uMat: species.mat,
          uBump: species.bump,
          uDouble: 0,
          uPollenMat: species.pollenMat,
          uFur: [...species.fur, FUR_SHARE[i] ?? 0],
        });
        this.drawSkin(lod, count);
      });
    });
  }

  /** Draws the closed parts and then the double-sided ones. Expects uDouble = 0. */
  private drawSkin({ m, solid }: BodyLod, count: number) {
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    drawMesh(m, count, 0, solid);
    this.body.set({ uDouble: 1 });
    gl.disable(gl.CULL_FACE);
    drawMesh(m, count, solid, m.indexCount - solid);
  }

  drawHairs(u: Record<string, UniVal>) {
    gl.disable(gl.CULL_FACE);
    this.hair.set({ ...u, uBees: this.tex });
    for (const draw of this.draws) {
      const { hair } = this.species[draw.sp]!;
      if (!hair || draw.hairs < MIN_HAIRS || isFaded(draw)) continue;
      this.hair.set({ uRow: draw.row, uHairW: draw.hairW });
      this.drawHairSet(hair, draw.hairs);
    }
  }

  private drawHairSet(hair: HairSet, wanted: number) {
    const count = Math.min(hair.count, wanted);
    drawMesh(count > FINE_HAIRS ? hair.m5 : hair.m2, count);
  }

  /**
   * Animals in the line of sight are drawn after all other bodies with a constant transparency. The first pass writes
   * only the depth, so that no inner surfaces are visible.
   */
  drawFaded(u: Record<string, UniVal>) {
    const faded = this.draws.filter(isFaded).sort(farthestFirst);
    if (!faded.length) return;
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    gl.depthMask(true);
    for (const draw of faded) this.drawFadedBody(draw, u);
    gl.disable(gl.BLEND);
  }

  private drawFadedBody(draw: Draw, u: Record<string, UniVal>) {
    const species = this.species[draw.sp]!;
    const lod = species.lods[draw.lod]!;
    this.rowData[0] = draw.row;
    this.uploadRows(lod, 1);
    this.body.set({
      ...u,
      uBees: this.tex,
      uBumpTex: this.relief,
      uMat: species.mat,
      uBump: species.bump,
      uPollenMat: species.pollenMat,
      uFur: [...species.fur, FUR_SHARE[draw.lod] ?? 0],
    });
    gl.disable(gl.BLEND);
    gl.colorMask(false, false, false, false);
    this.body.set({ uDouble: 0 });
    this.drawSkin(lod, 1);
    gl.colorMask(true, true, true, true);
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, draw.alpha!);
    this.body.set({ uDouble: 0 });
    this.drawSkin(lod, 1);
    if (species.hair && draw.hairs >= MIN_HAIRS) {
      this.hair.set({ ...u, uBees: this.tex, uRow: draw.row, uHairW: draw.hairW });
      this.drawHairSet(species.hair, draw.hairs);
    }
  }

  /** Transparent wings from far to near. The wings of one animal are ordered by the side of the camera. */
  drawWings(u: Record<string, UniVal>, jitter = 0) {
    const sorted = this.draws.filter((draw) => draw.wings > 0).sort(farthestFirst);
    if (!sorted.length) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    this.wing.set({ ...u, uBees: this.tex, uJit: jitter });
    let next = 0;
    while (next < sorted.length) next = this.drawWingBatch(sorted, next);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  /** Draws neighbours in the list with the same species and mesh in one call. Returns where the next batch begins. */
  private drawWingBatch(sorted: Draw[], start: number): number {
    const { sp, lod } = sorted[start]!;
    const isFine = lod < 2;
    let count = 0;
    let next = start;
    for (; next < sorted.length; next++) {
      const draw = sorted[next]!;
      if (draw.sp !== sp || draw.lod < 2 !== isFine || count + draw.wings * 4 > MAX_WINGS) break;
      count = this.addWings(draw, count);
    }
    const species = this.species[sp]!;
    this.wing.set({
      uWing: species.wing,
      uWingPos: species.wingPos,
      uWingTint: species.wingTint,
      uWingK: species.wingK,
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.wingBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.wingData, 0, count * WING_NUMBERS);
    drawMesh(isFine ? this.fineWing : this.coarseWing, count);
    return next;
  }

  /** Appends the four wings of an animal, the farther side first. Returns the new number of wings. */
  private addWings(draw: Draw, count: number): number {
    const order = draw.side < 0 ? [2, 3, 0, 1] : [0, 1, 2, 3];
    let next = count;
    for (const wing of order)
      for (let copy = 0; copy < draw.wings; copy++) {
        this.wingData.set([draw.row, wing, copy, draw.wings], next * WING_NUMBERS);
        next++;
      }
    return next;
  }

  /** Links the programs early, so that the first frame does not stall. */
  warm() {
    for (const program of [this.body, this.hair, this.wing, this.depth]) program.use();
  }
}
