// Vertex buffers, vertex arrays and draw calls.
import { gl } from './context.ts';

/** One vertex attribute. */
export interface Attr {
  data: ArrayBufferView | WebGLBuffer;
  /** number of components, 1 to 4 */
  size: number;
  /** component type; follows from the data by default */
  type?: number;
  /** integers become 0..1 or -1..1 */
  norm?: boolean;
  /** integer attribute in the shader */
  int?: boolean;
  /** 1: one value per instance */
  div?: number;
  stride?: number;
  offset?: number;
}

export interface Mesh {
  vao: WebGLVertexArrayObject;
  /** number of indexes */
  indexCount: number;
  /** type of the indexes */
  type: number;
  /** buffers by attribute location; the created index buffer is -1 */
  buffers: Record<number, WebGLBuffer>;
}

const INDEX_BUFFER = -1;
const MAX_SHORT_INDEX = 65535;

/** Draw calls and triangles since the counters were last cleared. */
export const stats = { calls: 0, tris: 0 };

/** For draw calls whose shader calculates the vertices from gl_VertexID. */
let emptyVertexArray: WebGLVertexArrayObject;
export function createEmptyVertexArray() {
  emptyVertexArray = gl.createVertexArray()!;
}

/** Creates a vertex buffer with data, or an empty one with that many bytes. */
export function buffer(data: ArrayBufferView | number, usage: number = gl.STATIC_DRAW) {
  const created = gl.createBuffer()!;
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, created);
  if (typeof data === 'number') gl.bufferData(gl.ARRAY_BUFFER, data, usage);
  else gl.bufferData(gl.ARRAY_BUFFER, data, usage);
  return created;
}

function componentType(data: Attr['data']): number {
  if (data instanceof Uint8Array || data instanceof Uint8ClampedArray) return gl.UNSIGNED_BYTE;
  if (data instanceof Int8Array) return gl.BYTE;
  if (data instanceof Uint16Array) return gl.UNSIGNED_SHORT;
  if (data instanceof Int16Array) return gl.SHORT;
  return gl.FLOAT;
}

function defineAttribute(location: number, attr: Attr, source: WebGLBuffer) {
  const type = attr.type ?? componentType(attr.data);
  const stride = attr.stride ?? 0;
  const offset = attr.offset ?? 0;
  gl.bindBuffer(gl.ARRAY_BUFFER, source);
  gl.enableVertexAttribArray(location);
  if (attr.int) gl.vertexAttribIPointer(location, attr.size, type, stride, offset);
  else gl.vertexAttribPointer(location, attr.size, type, attr.norm ?? false, stride, offset);
  if (attr.div) gl.vertexAttribDivisor(location, attr.div);
}

/** Uploads indexes in the smallest type that can hold them. */
function createIndexBuffer(index: ArrayLike<number>) {
  let highest = 0;
  for (let i = 0; i < index.length; i++) if (index[i]! > highest) highest = index[i]!;
  const isLong = highest > MAX_SHORT_INDEX;
  const data = isLong ? new Uint32Array(index) : new Uint16Array(index);
  const indexBuffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return { indexBuffer, type: isLong ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
}

/**
 * Creates a mesh from attributes by location. An existing index buffer needs `indexInfo` with the number and
 * the type of its indexes.
 */
export function mesh(
  attrs: Record<number, Attr>,
  index?: ArrayLike<number> | WebGLBuffer,
  indexInfo?: { n: number; type: number },
): Mesh {
  const buffers: Record<number, WebGLBuffer> = {};
  for (const location in attrs) {
    const { data } = attrs[location]!;
    buffers[location] = ArrayBuffer.isView(data) ? buffer(data) : data;
  }
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  for (const location in attrs) defineAttribute(Number(location), attrs[location]!, buffers[location]!);
  let indexCount = 0;
  let type: number = gl.UNSIGNED_SHORT;
  if (index && 'length' in index) {
    const created = createIndexBuffer(index);
    buffers[INDEX_BUFFER] = created.indexBuffer;
    indexCount = index.length;
    type = created.type;
  } else if (index && indexInfo) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index as WebGLBuffer);
    indexCount = indexInfo.n;
    type = indexInfo.type;
  }
  gl.bindVertexArray(null);
  return { vao, indexCount, type, buffers };
}

/** Draws the triangles of a mesh; `start` and `count` select a range of its indexes. */
export function drawMesh(m: Mesh, instances = 0, start = 0, count = m.indexCount) {
  if (!count) return;
  gl.bindVertexArray(m.vao);
  const byteOffset = start * (m.type === gl.UNSIGNED_INT ? 4 : 2);
  if (instances) gl.drawElementsInstanced(gl.TRIANGLES, count, m.type, byteOffset, instances);
  else gl.drawElements(gl.TRIANGLES, count, m.type, byteOffset);
  stats.calls++;
  stats.tris += (count / 3) * (instances || 1);
}

/** Draws `count` vertices without indexes. */
export function drawVerts(count: number, instances = 0, mode: number = gl.TRIANGLES, vao = emptyVertexArray) {
  gl.bindVertexArray(vao);
  if (instances) gl.drawArraysInstanced(mode, 0, count, instances);
  else gl.drawArrays(mode, 0, count);
  stats.calls++;
  stats.tris += (mode === gl.TRIANGLE_STRIP ? count - 2 : count / 3) * (instances || 1);
}

/** Draws the one triangle that covers the screen. */
export function drawFullscreenTriangle() {
  gl.bindVertexArray(emptyVertexArray);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  stats.calls++;
}
