import { gl } from '../../engine/gl.ts';

/** Empty buffer for data per instance that changes while the game runs. */
export function createInstanceBuffer(byteSize: number): WebGLBuffer {
  const buffer = gl.createBuffer()!;
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, byteSize, gl.DYNAMIC_DRAW);
  return buffer;
}
