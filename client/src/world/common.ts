// Textures that all surfaces of the world share (noise, height, ground cover), and the wind.
import { HEIGHTMAP_SIZE, type World } from '../../../shared/world.ts';
import {
  bindForEditing,
  bindTarget,
  caps,
  FULLSCREEN_VERTEX,
  fullscreen,
  gl,
  Program,
  target,
  texture,
  type UniVal,
} from '../engine/gl.ts';
import { BIOME_MAP_SIZE, biomeMap } from './common/biome.ts';
import { HEIGHT_FRAGMENT, NOISE_FRAGMENT } from './common/texture-shaders.ts';

export { BIOME_MAP_SIZE } from './common/biome.ts';
export { CLEAR, WIND, WORLD } from './common/glsl.ts';

/** Side of the height texture in texels. */
const HEIGHT_SIZE = 1024;

/** Side of the noise texture in texels. */
const NOISE_SIZE = 512;

/** Number of mip levels of the noise texture. */
const NOISE_LEVELS = 10;

/** TEXTURE_MAX_ANISOTROPY_EXT of the extension EXT_texture_filter_anisotropic. */
const TEXTURE_MAX_ANISOTROPY = 0x84fe;

/** Same as `swayAt` in the shaders: bees on a flower move together with it. Writes x and z to `out`. */
export function swayAt(x: number, z: number, time: number, windX: number, windZ: number, out: number[]) {
  const gust = Math.sin(x * 0.021 + z * 0.017 - time * 1.9) + 0.6 * Math.sin(-x * 0.043 + z * 0.037 - time * 2.7 + 1.3);
  const flutter = Math.sin(x * 0.31 + time * 5.1 + z * 0.27) * 0.35;
  const strength = 0.45 + 0.4 * gust + flutter * 0.5;
  out[0] = windX * strength - windZ * flutter * 0.6;
  out[1] = windZ * strength + windX * flutter * 0.6;
}

let emptyVertexArray: WebGLVertexArrayObject | null = null;

/** Draws the triangle that covers the whole target. */
function drawFullTriangle() {
  emptyVertexArray ??= gl.createVertexArray()!;
  gl.bindVertexArray(emptyVertexArray);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/** Tileable noise. It has mip levels, so that it does not flicker in the distance. */
function createNoiseTexture(): WebGLTexture {
  const noise = gl.createTexture()!;
  bindForEditing(gl.TEXTURE_2D, noise);
  gl.texStorage2D(gl.TEXTURE_2D, NOISE_LEVELS, gl.RGBA8, NOISE_SIZE, NOISE_SIZE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (caps.aniso) gl.texParameterf(gl.TEXTURE_2D, TEXTURE_MAX_ANISOTROPY, Math.min(4, caps.aniso));
  const framebuffer = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, noise, 0);
  const program = new Program('noise', FULLSCREEN_VERTEX, NOISE_FRAGMENT);
  program.use();
  gl.viewport(0, 0, NOISE_SIZE, NOISE_SIZE);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  drawFullTriangle();
  gl.deleteFramebuffer(framebuffer);
  bindForEditing(gl.TEXTURE_2D, noise);
  gl.generateMipmap(gl.TEXTURE_2D);
  return noise;
}

/** Creates the shared textures and holds the uniforms of `WORLD`. */
export class Shared {
  /** uniforms for all programs of the world */
  uniforms: Record<string, UniVal> = {};
  world: World;
  private readonly heightTarget = target(HEIGHT_SIZE, HEIGHT_SIZE, { fmt: gl.RGBA16F });

  constructor(world: World) {
    this.world = world;
    gl.disable(gl.BLEND);
    this.renderHeight();
    this.uniforms.uNoise = createNoiseTexture();
    this.uniforms.uHeight = this.heightTarget.tex;
    this.uniforms.uBiome = texture(BIOME_MAP_SIZE, BIOME_MAP_SIZE, biomeMap(world), { filter: 'linear' });
    this.uniforms.uSea = [1, 0, 0, 0];
    bindTarget(null);
  }

  /** Smooths the coarse height map into the height texture. */
  private renderHeight() {
    const heightMap = texture(HEIGHTMAP_SIZE, HEIGHTMAP_SIZE, this.world.heights, { fmt: gl.R32F, filter: 'nearest' });
    const program = new Program('height', FULLSCREEN_VERTEX, HEIGHT_FRAGMENT);
    program.set({ uHm: heightMap });
    fullscreen(program, this.heightTarget);
    gl.deleteTexture(heightMap);
    bindForEditing(gl.TEXTURE_2D, this.heightTarget.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
}
