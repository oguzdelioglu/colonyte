// Render targets and passes that cover the whole screen.
import { canvas, caps, gl } from './context.ts';
import { drawFullscreenTriangle } from './mesh.ts';
import type { Program } from './program.ts';
import { bindForEditing, forgetBoundTextures, setTextureParameters, texture } from './texture.ts';

export interface Target {
  w: number;
  h: number;
  /** the framebuffer to draw to */
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  depth?: WebGLTexture;
  /** with multisampling: the framebuffer that holds the textures */
  resolve?: WebGLFramebuffer;
  free(): void;
}

interface TargetOptions {
  /** internal format, RGBA16F by default */
  fmt?: number;
  depth?: 'none' | 'buffer' | 'texture';
  samples?: number;
  filter?: 'nearest' | 'linear';
}

export function target(w: number, h: number, options: TargetOptions = {}): Target {
  const format = options.fmt ?? gl.RGBA16F;
  const cleanup: (() => void)[] = [];

  const createDepthTexture = () => {
    const created = gl.createTexture()!;
    bindForEditing(gl.TEXTURE_2D, created);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
    setTextureParameters(gl.TEXTURE_2D, { filter: 'nearest' });
    cleanup.push(() => gl.deleteTexture(created));
    return created;
  };
  const createFramebuffer = () => {
    const created = gl.createFramebuffer()!;
    cleanup.push(() => gl.deleteFramebuffer(created));
    gl.bindFramebuffer(gl.FRAMEBUFFER, created);
    return created;
  };
  const attachRenderbuffer = (internalFormat: number, attachment: number, samples: number) => {
    const created = gl.createRenderbuffer()!;
    cleanup.push(() => gl.deleteRenderbuffer(created));
    gl.bindRenderbuffer(gl.RENDERBUFFER, created);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, internalFormat, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, created);
  };

  const tex = texture(w, h, null, { fmt: format, filter: options.filter ?? 'nearest' });
  cleanup.push(() => gl.deleteTexture(tex));
  const depth = options.depth === 'texture' ? createDepthTexture() : undefined;
  let fbo = createFramebuffer();
  let resolve: WebGLFramebuffer | undefined;
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);

  const samples = Math.min(options.samples ?? 0, caps.maxSamples);
  if (samples) {
    resolve = fbo;
    fbo = createFramebuffer();
    attachRenderbuffer(format, gl.COLOR_ATTACHMENT0, samples);
    if (options.depth && options.depth !== 'none')
      attachRenderbuffer(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, samples);
  } else if (options.depth === 'buffer') attachRenderbuffer(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, 0);

  return {
    w,
    h,
    fbo,
    tex,
    ...(depth && { depth }),
    ...(resolve && { resolve }),
    free() {
      for (const remove of cleanup) remove();
      forgetBoundTextures();
    },
  };
}

/** Directs drawing to a target, or to the screen for null. The rectangle covers all of it by default. */
export function bindTarget(t: Target | null, x = 0, y = 0, w = t ? t.w : canvas.width, h = t ? t.h : canvas.height) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
  gl.viewport(x, y, w, h);
}

/** Copies the multisampled picture into the textures of the target. */
export function resolveTarget(t: Target) {
  if (!t.resolve) return;
  const { w, h } = t;
  const buffers = gl.COLOR_BUFFER_BIT | (t.depth ? gl.DEPTH_BUFFER_BIT : 0);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.fbo);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.resolve);
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, buffers, gl.NEAREST);
}

/**
 * Vertex shader of one triangle that covers the screen. The sky replaces the text `0.,1.)` to draw at the far plane,
 * so its spelling must stay as it is.
 */
export const FULLSCREEN_VERTEX = `
out vec2 u;

void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  u = p * 2.;
  gl_Position = vec4(p * 4. - 1., 0.,1.);
}`;

/** Runs a program with the vertex shader `FULL` over a target, or over the screen for null. */
export function fullscreen(program: Program, t: Target | null) {
  program.use();
  bindTarget(t);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  drawFullscreenTriangle();
}
