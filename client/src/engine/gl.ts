// WebGL 2 helpers: context, programs, meshes, textures, render targets and the shared uniform block.
import { gl, openContext } from './gl/context.ts';
import { frame } from './gl/frame.ts';
import { createEmptyVertexArray } from './gl/mesh.ts';
import { forgetActiveProgram } from './gl/program.ts';
import { resetTextureUnits } from './gl/texture.ts';

export { canvas, caps, gl } from './gl/context.ts';
export { FRAME, frame } from './gl/frame.ts';
export { type Attr, buffer, drawMesh, drawVerts, type Mesh, mesh, stats } from './gl/mesh.ts';
export { checkPrograms, HEAD, Program, programs, type UniVal } from './gl/program.ts';
export { bindTarget, FULLSCREEN_VERTEX, fullscreen, resolveTarget, type Target, target } from './gl/target.ts';
export { bindForEditing, type TexOpt, texture, textureArray, updateTexture } from './gl/texture.ts';

/** Prepares WebGL on a canvas. Returns false if the browser cannot run the game. */
export function initGL(element: HTMLCanvasElement, options: WebGLContextAttributes = {}): boolean {
  if (!openContext(element, options)) return false;
  gl.depthFunc(gl.LEQUAL);
  createEmptyVertexArray();
  frame.buf = null;
  frame.upload();
  return true;
}

/** Forgets which program and textures are active, so that the next use binds them again. */
export function resetState() {
  forgetActiveProgram();
  resetTextureUnits();
}
