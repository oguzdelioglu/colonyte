// Honeycomb: 28,800 cells on six flat faces. What a cell contains (egg, larva, cap, pollen, nectar, honey) is read from
// a texture with the state sent by the server. The cells of young queens stand out of it, they are meshes of their own.
import { Cell } from '../../../shared/comb.ts';
import { CELLS, COMB, HIVE, type World } from '../../../shared/world.ts';
import { drawMesh, gl, type Mesh, Program, texture, type UniVal, updateTexture } from '../engine/gl.ts';
import type { Camera } from '../engine/pipeline.ts';
import { Cradles } from './comb/cradles.ts';
import { combMesh } from './comb/mesh.ts';
import { CornerSeals } from './comb/seals.ts';
import { COMB_VERTEX, combFragment, HATCHING, MAX_OPEN_CELLS } from './comb/shader.ts';

/** Number of bees with a contact shadow on the comb. */
const BEE_SHADOWS = 20;
const BEE_SHADOWS_LOW = 8;

export class Comb {
  private readonly program: Program;
  /** Used while a bee leaves its cell: writes the depth of the open cell, so that the body in it can be seen. */
  private readonly hatchingProgram: Program;
  private readonly mesh: Mesh;
  /** one byte per cell; the faces lie below each other */
  private readonly cellTexture: WebGLTexture;
  private readonly world: World;
  private readonly shadowCount: number;
  private readonly shadowBuffer: Float32Array;
  /** true when the cell bytes have changed and must be uploaded again */
  dirty = true;
  /** selected cell, -1 for none */
  selectedCell = -1;
  /** cells that the current task needs: content, lowest and highest level, the nearest one */
  wantedCell: [number, number, number, number] = [-1, 0, 0, -1];
  /** cells of hatching bees: number of the cell and size of the hole in its cap */
  openCells: readonly (readonly [number, number])[] = [];
  /** The corners of the families. */
  readonly corners: CornerSeals;
  private readonly cradles: Cradles;
  private readonly openBuffer = new Float32Array(MAX_OPEN_CELLS * 2);
  private clock = 0;

  constructor(world: World, low: boolean) {
    this.world = world;
    this.shadowCount = low ? BEE_SHADOWS_LOW : BEE_SHADOWS;
    this.shadowBuffer = new Float32Array(this.shadowCount * 4);
    this.program = new Program('comb', COMB_VERTEX, combFragment(this.shadowCount));
    this.hatchingProgram = new Program('hatching', COMB_VERTEX, combFragment(this.shadowCount), HATCHING);
    this.cellTexture = texture(COMB.cols, COMB.rows * COMB.sides, new Uint8Array(CELLS), {
      fmt: gl.R8UI,
      filter: 'nearest',
    });
    this.mesh = combMesh(world);
    this.corners = new CornerSeals(world, this.shadowCount);
    this.cradles = new Cradles(world);
  }

  /** Is the camera close enough to the hive to see the comb? */
  near(cam: Camera) {
    return (
      Math.hypot(cam.pos.x - HIVE.x, cam.pos.y - this.world.hiveY, cam.pos.z - HIVE.z) < 130 && cam.pos.z < HIVE.z + 120
    );
  }

  /** bees: x, y, z (relative to the camera) and radius of every bee that casts a contact shadow. */
  draw(cam: Camera, u: Record<string, UniVal>, bytes: Uint8Array, bees: number[], dt: number) {
    if (!this.near(cam)) return;
    if (this.dirty) {
      this.dirty = false;
      updateTexture(this.cellTexture, 0, 0, COMB.cols, COMB.rows * COMB.sides, bytes, gl.R8UI);
      this.cradles.read(bytes);
    }
    this.clock += dt;
    this.shadowBuffer.fill(0);
    this.shadowBuffer.set([...this.cradles.shadows(cam), ...bees].slice(0, this.shadowCount * 4));
    gl.disable(gl.CULL_FACE);
    this.openBuffer.fill(-1);
    this.openBuffer.set(this.openCells.slice(0, MAX_OPEN_CELLS).flat());
    const program = this.openCells.length ? this.hatchingProgram : this.program;
    program.set({
      uComb: this.cellTexture,
      uNoise: u.uNoise,
      uEnv: u.uEnv,
      uEnvHive: u.uEnvHive,
      uBlob: this.shadowBuffer,
      uSel: this.selectedCell,
      uWant: this.wantedCell,
      uPulse: this.clock,
      uOpen: this.openBuffer,
    });
    drawMesh(this.mesh);
    const neededCells = [this.selectedCell, this.wantedCell[3]];
    this.corners.draw(cam, u, this.shadowBuffer, neededCells, dt);
    this.cradles.draw(cam, u, this.clock, neededCells, this.wantedCell[0] === Cell.queen);
  }
}
