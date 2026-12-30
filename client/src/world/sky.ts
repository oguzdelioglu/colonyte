// The visible sky. The light it gives is calculated in sky/atmosphere.ts.
import { drawVerts, FULLSCREEN_VERTEX, gl, Program } from '../engine/gl.ts';
import type { Atmosphere } from './sky/atmosphere.ts';
import { BACKGROUND_FRAGMENT, ENVIRONMENT_SKY } from './sky/shader.ts';

export { type Atmosphere, atmosphere, sunDirection } from './sky/atmosphere.ts';
export { SKY_GLSL } from './sky/shader.ts';

/** GLSL function `sky(direction)` for the reflections of the landscape. */
export const envSky = ENVIRONMENT_SKY;

/** Full-screen triangle at the farthest depth. */
const FARTHEST_TRIANGLE = FULLSCREEN_VERTEX.replace('0.,1.)', '1.,1.)');

export class Sky {
  private readonly program = new Program('sky', FARTHEST_TRIANGLE, BACKGROUND_FRAGMENT);

  /** Drawn after all opaque things. ray: matrix that turns screen positions into directions; tree: height of the trees. */
  draw(at: Atmosphere, ray: number[], tree = 1) {
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    this.program.set({ uSky: at.sky, uRay: ray, uTree: tree });
    drawVerts(3);
    gl.depthMask(true);
  }
}
