// Ground: nested rings of a grid around the camera (clipmap). The vertex shader hides the joints of the rings.
import { drawMesh, gl, type Mesh, mesh, Program, type UniVal } from '../engine/gl.ts';
import type { Camera } from '../engine/pipeline.ts';
import { RING_QUADS, TERRAIN_FRAGMENT, TERRAIN_VERTEX } from './terrain/shader.ts';

/** Size of a quad in the innermost ring, in world units. */
const INNER_STEP = 1.5;

/** Number of rings; each has quads twice as large as the one inside it. */
const RING_COUNT = 7;

/** Flat square grid around the origin, one unit per quad. */
function gridMesh(): Mesh {
  const positions: number[] = [];
  const indexes: number[] = [];
  for (let row = 0; row <= RING_QUADS; row++)
    for (let column = 0; column <= RING_QUADS; column++) positions.push(column - RING_QUADS / 2, row - RING_QUADS / 2);
  for (let row = 0; row < RING_QUADS; row++)
    for (let column = 0; column < RING_QUADS; column++) {
      const a = row * (RING_QUADS + 1) + column;
      const b = a + 1;
      const c = a + RING_QUADS + 1;
      const d = c + 1;
      // the diagonal alternates from quad to quad
      if ((column + row) & 1) indexes.push(a, c, b, b, c, d);
      else indexes.push(a, c, d, a, d, b);
    }
  return mesh({ 0: { data: new Float32Array(positions), size: 2 } }, indexes);
}

/** The innermost ring that is needed; high above the ground the fine ones are left out. */
function firstRing(cameraHeight: number): number {
  const altitude = Math.max(0, cameraHeight - 160);
  if (altitude > 220) return 2;
  return altitude > 60 ? 1 : 0;
}

export class Terrain {
  private readonly program = new Program('terrain', TERRAIN_VERTEX, TERRAIN_FRAGMENT);
  private readonly grid = gridMesh();

  draw(cam: Camera, u: Record<string, UniVal>) {
    this.program.set(u);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    let holeX = 0;
    let holeZ = 0;
    let holeSize = 0;
    const first = firstRing(cam.pos.y);
    for (let ring = first; ring < RING_COUNT; ring++) {
      const step = INNER_STEP * 2 ** ring;
      const originX = Math.round(cam.pos.x / (2 * step)) * 2 * step;
      const originZ = Math.round(cam.pos.z / (2 * step)) * 2 * step;
      this.program.set({ uLv: [originX, originZ, step, 0], uHole: [holeX, holeZ, holeSize, ring > first ? 1 : 0] });
      drawMesh(this.grid);
      holeX = originX;
      holeZ = originZ;
      holeSize = (RING_QUADS / 2) * step;
    }
    gl.disable(gl.CULL_FACE);
  }
}
