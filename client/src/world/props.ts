// Solid things that do not move: trunks, stones, logs, the garden, mushrooms, the hornet nest and the walls of the hive.
// The meshes follow the measures in the world data; they are split into parts, and only visible parts are drawn.
import { HIVE, NEST, type World } from '../../../shared/world.ts';
import { drawMesh, gl, type Mesh, Program, type UniVal } from '../engine/gl.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import { meshDetail } from './props/detail.ts';
import { addBranches, addHollows, addTrees, addWebStalks } from './props/forest.ts';
import { buildEntrance, buildRoom, buildTrunk } from './props/hive-tree.ts';
import { buildHornetLog } from './props/hornet-log.ts';
import { SolidBuilder } from './props/mesh-builder.ts';
import { addObjects } from './props/objects.ts';
import { PROPS_FRAGMENT, PROPS_VERTEX } from './props/shader.ts';

export { Material } from './props/material.ts';

/** Meshes that are drawn together, with the sphere around them. */
interface Chunk {
  mesh: Mesh;
  x: number;
  y: number;
  z: number;
  radius: number;
  /** belongs to the inside of the hive */
  isInside: boolean;
}

/** Edge length of the squares into which the things outside are divided. */
const CHUNK_SIZE = 420;

/** From further away the inside of the hive is not drawn. */
const INSIDE_VIEW_DISTANCE = 420;

/** Numbers in uBlob: 8 insects with 4 values each. */
const BLOB_VALUES = 32;

const NEST_AXIS = [NEST.ax, NEST.ay, NEST.az];

export class Props {
  private readonly program = new Program('props', PROPS_VERTEX, PROPS_FRAGMENT);
  private readonly depthProgram = new Program('props-depth', PROPS_VERTEX, 'void main(){}', '#define DEPTH\n');
  chunks: Chunk[] = [];
  /** the chunks to draw in this frame */
  private vis: Chunk[] = [];
  /** how much snow lies in the entrance of the hive, 0..1 */
  drift = 0;
  /** nest of the hornets: 0..1, how far the cells reach, and the share of them that is in use */
  readonly brood = [0.5, 0];
  /** the entrance of the hive */
  private readonly gatePosition: number[];
  /** middle of the hornet log and half its length */
  private readonly nestPosition: number[];
  private readonly blobValues = new Float32Array(BLOB_VALUES);

  constructor(world: World, q: Quality) {
    this.gatePosition = [HIVE.x, world.hiveY + HIVE.mouthY, HIVE.z + 62];
    this.nestPosition = [NEST.x, world.nestY, NEST.z, NEST.half];
    const detail = meshDetail(q);
    const squares = new Map<string, SolidBuilder>();
    const builderAt = (x: number, z: number) => {
      const key = `${Math.floor(x / CHUNK_SIZE)},${Math.floor(z / CHUNK_SIZE)}`;
      let builder = squares.get(key);
      if (!builder) {
        builder = new SolidBuilder();
        squares.set(key, builder);
      }
      return builder;
    };
    this.addChunk(buildTrunk(world, detail), false);
    this.addChunk(buildRoom(world, detail), true);
    this.addChunk(buildEntrance(world, detail), true);
    this.addChunk(buildHornetLog(world, detail), false);
    addTrees(world, detail, builderAt);
    addHollows(world, detail, builderAt);
    this.addChunk(addBranches(world, detail, builderAt), false);
    addWebStalks(world, builderAt);
    addObjects(world, detail, builderAt);
    for (const builder of squares.values()) this.addChunk(builder, false);
  }

  private addChunk(builder: SolidBuilder, isInside: boolean) {
    if (builder.isEmpty) return;
    this.chunks.push({ mesh: builder.build(), ...builder.boundingSphere(), isInside });
  }

  /**
   * Finds the visible parts. From inside the hive the world is only visible through the entrance: if that is not in the
   * picture, the result is true and nothing outside has to be drawn.
   * inside: how far the bee is in the hive, 0..1.
   */
  select(cam: Camera, inside: number): boolean {
    const [gateX, gateY, gateZ] = this.gatePosition;
    const isWorldHidden = inside >= 1 && !cam.seesWorld(gateX!, gateY!, gateZ! - 14, 18);
    const isDrawn = (chunk: Chunk) => {
      if (!chunk.isInside) return !isWorldHidden;
      const distance = Math.hypot(chunk.x - cam.pos.x, chunk.y - cam.pos.y, chunk.z - cam.pos.z);
      return distance < INSIDE_VIEW_DISTANCE;
    };
    this.vis = this.chunks.filter((chunk) => isDrawn(chunk) && cam.seesWorld(chunk.x, chunk.y, chunk.z, chunk.radius));
    return isWorldHidden;
  }

  /**
   * blobs: insects on the paper comb, four values each. focus: vector from the camera to the bee and its size; reeds in
   * between dissolve.
   */
  draw(u: Record<string, UniVal>, blobs: number[], focus: number[]) {
    this.blobValues.fill(0);
    for (let i = 0; i < Math.min(BLOB_VALUES, blobs.length); i++) this.blobValues[i] = blobs[i]!;
    this.program.set({
      ...u,
      uGate: this.gatePosition,
      uDrift: this.drift,
      uBrood: this.brood,
      uNest: this.nestPosition,
      uBlob: this.blobValues,
      uNestAx: NEST_AXIS,
      uFocus: focus,
    });
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    for (const chunk of this.vis) drawMesh(chunk.mesh);
    gl.disable(gl.CULL_FACE);
  }

  /** Draws into a cascade of the shadow map, which covers a sphere. Cascade 0, the nearest, is left out. */
  shadow(light: ArrayLike<number>, cascade: number, center: { x: number; y: number; z: number }, radius: number) {
    if (!cascade) return;
    this.depthProgram.set({ uLight: light });
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    for (const chunk of this.chunks) {
      const distance = Math.hypot(chunk.x - center.x, chunk.z - center.z);
      if (chunk.isInside || distance > chunk.radius + radius * 1.5 + 60) continue;
      drawMesh(chunk.mesh);
    }
    gl.disable(gl.CULL_FACE);
  }
}
