// The pond and the bird bath: waves, reflection of the sky, colour by depth, foam at the shore, rings of rain drops.
import { POND, type World } from '../../../shared/world.ts';
import { drawVerts, gl, Program, type UniVal } from '../engine/gl.ts';
import type { Camera } from '../engine/pipeline.ts';
import { WATER_FRAGMENT, WATER_VERTEX } from './water/shader.ts';

/** Vertices of the disc: 96 segments, 6 rings, 6 vertices per quad. */
const DISC_VERTICES = 96 * 6 * 6;

/** Number of ripples that are visible at the same time, as in the shader. */
const RIPPLE_COUNT = 8;

/** Period of the shader clock in seconds. */
const CLOCK_PERIOD = 3600;

/** Farthest distance at which the water in the bird bath is drawn. */
const BATH_VIEW_DISTANCE = 700;

export class Water {
  private readonly program = new Program('water', WATER_VERTEX, WATER_FRAGMENT);
  /** x, z, start time and strength per ripple */
  private readonly ripples = new Float32Array(RIPPLE_COUNT * 4);
  private nextRipple = 0;
  /** centre and radius of the bird bath */
  private readonly bath: [number, number, number, number];
  /** share of ice, 0..1 */
  ice = 0;

  constructor(world: World) {
    this.bath = world.birdbath;
    this.ripples.fill(-99);
    for (let i = 0; i < RIPPLE_COUNT; i++) this.ripples[i * 4 + 3] = 0;
  }

  /** Starts a ring where something touches the water. It replaces the oldest one. */
  ripple(x: number, z: number, time: number, strength = 1) {
    this.ripples.set([x, z, time % CLOCK_PERIOD, strength], (this.nextRipple % RIPPLE_COUNT) * 4);
    this.nextRipple++;
  }

  private seesBath(cam: Camera): boolean {
    const [x, y, z] = this.bath;
    return cam.seesWorld(x, y, z, 30) && Math.hypot(cam.pos.x - x, cam.pos.z - z) < BATH_VIEW_DISTANCE;
  }

  draw(cam: Camera, u: Record<string, UniVal>) {
    const seesPond = cam.seesWorld(POND.x, POND.level, POND.z, POND.r * 1.3);
    const seesBath = this.seesBath(cam);
    if (!seesPond && !seesBath) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
    this.program.set({ ...u, uRip: this.ripples, uIce: this.ice });
    if (seesPond) {
      this.program.set({ uDisc: [POND.x, POND.level, POND.z, POND.r * 1.24], uDeep: 1 });
      drawVerts(DISC_VERTICES);
    }
    if (seesBath) {
      this.program.set({ uDisc: this.bath, uDeep: 0 });
      drawVerts(DISC_VERTICES);
    }
    gl.disable(gl.BLEND);
  }
}
