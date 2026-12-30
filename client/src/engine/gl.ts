// WebGL 2 yardımcıları: program, köşe dizisi, doku, çizim hedefi, ortak uniform bloğu.
import { V3 } from './math.ts';

export let gl: WebGL2RenderingContext;
export let canvas: HTMLCanvasElement;
export const caps = {
  aniso: 0,
  floatBlend: false,
  floatColor: false,
  floatLinear: false,
  timer: null as any,
  maxSamples: 4,
  renderer: '',
};

export function initGL(c: HTMLCanvasElement, opts: WebGLContextAttributes = {}): boolean {
  const g = c.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    ...opts,
  }) as WebGL2RenderingContext | null;
  if (!g) return false;
  gl = g;
  canvas = c;
  caps.floatColor = !!g.getExtension('EXT_color_buffer_float');
  if (!caps.floatColor && !g.getExtension('EXT_color_buffer_half_float')) return false;
  caps.floatBlend = !!g.getExtension('EXT_float_blend');
  caps.floatLinear = !!g.getExtension('OES_texture_float_linear');
  const an = g.getExtension('EXT_texture_filter_anisotropic');
  caps.aniso = an ? Math.min(8, g.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 0;
  caps.timer = g.getExtension('EXT_disjoint_timer_query_webgl2');
  caps.maxSamples = g.getParameter(g.MAX_SAMPLES);
  const dbg = g.getExtension('WEBGL_debug_renderer_info');
  caps.renderer = dbg ? String(g.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(g.getParameter(g.RENDERER));
  g.depthFunc(g.LEQUAL);
  emptyVAO = g.createVertexArray()!;
  frame.buf = null;
  frame.upload();
  return true;
}

// ---- programlar ----
interface Uni {
  loc: WebGLUniformLocation;
  type: number;
  size: number;
  unit: number;
}
let active: Program | null = null;
const texBound: (WebGLTexture | null)[] = [];
let activeUnit = -1;
export function resetState() {
  active = null;
  texBound.length = 0;
  activeUnit = -1;
}

export const HEAD =
  '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;precision highp sampler2DShadow;precision highp usampler2D;\n';

/** Bütün programların paylaştığı kare verisi (std140). Kamera dünyanın merkezindedir; uCam gerçek konumdur. */
export const FRAME = `layout(std140) uniform Frame{mat4 uView,uProj,uVP,uShadow[3];vec4 uCam,uSunDir,uSunCol,uRimDir,uRimCol,uFogCol,uFogP,uWind,uMisc,uSplit,uAmb,uEnvK,uGoal,uGoalC;};\n`;
const FRAME_FLOATS = 16 * 6 + 4 * 14;
const FRAME_OFF = {
  uView: 0,
  uProj: 16,
  uVP: 32,
  uShadow: 48,
  uCam: 96,
  uSunDir: 100,
  uSunCol: 104,
  uRimDir: 108,
  uRimCol: 112,
  uFogCol: 116,
  uFogP: 120,
  uWind: 124,
  uMisc: 128,
  uSplit: 132,
  uAmb: 136,
  uEnvK: 140,
  /** görev bölgesi: merkez ve yarıçap (0 yok) */ uGoal: 144,
  /** rengi ve gücü */ uGoalC: 148,
} as const;
export const frame = {
  data: new Float32Array(FRAME_FLOATS),
  buf: null as WebGLBuffer | null,
  set(k: keyof typeof FRAME_OFF, v: ArrayLike<number>, at = 0) {
    this.data.set(v, FRAME_OFF[k] + at);
  },
  upload() {
    if (!this.buf) {
      this.buf = gl.createBuffer();
      gl.bindBuffer(gl.UNIFORM_BUFFER, this.buf);
      gl.bufferData(gl.UNIFORM_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    }
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.buf);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.data);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.buf);
  },
};

export type UniVal = number | boolean | ArrayLike<number> | V3 | WebGLTexture | null | undefined;
export const programs: Program[] = [];
export class Program {
  p: WebGLProgram;
  u: Record<string, Uni> = {};
  name: string;
  constructor(name: string, vs: string, fs: string, defs = '') {
    this.name = name;
    const p = (this.p = gl.createProgram()!);
    for (const [t, s] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const o = gl.createShader(t)!;
      gl.shaderSource(o, HEAD + defs + FRAME + s);
      gl.compileShader(o);
      gl.attachShader(p, o);
    }
    gl.linkProgram(p);
    programs.push(this);
  }
  private ready = false;
  /** Bağlama sonucu ilk kullanımda okunur; sürücü programları paralel derleyebilir. */
  private finish() {
    this.ready = true;
    const p = this.p;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const logs = (gl.getAttachedShaders(p) ?? []).map((s) => {
        const l = gl.getShaderInfoLog(s) ?? '';
        const m = /ERROR: \d+:(\d+)/.exec(l);
        const src = (gl.getShaderSource(s) ?? '').split('\n');
        return l + (m ? `\n>> ${src.slice(Math.max(0, +m[1]! - 3), +m[1]! + 2).join('\n>> ')}` : '');
      });
      throw new Error(`[${this.name}] ${gl.getProgramInfoLog(p)}\n${logs.join('\n')}`);
    }
    gl.useProgram(p);
    active = this;
    let unit = 0;
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const a = gl.getActiveUniform(p, i)!;
      const loc = gl.getUniformLocation(p, a.name);
      if (!loc) continue;
      const sampler =
        a.type === gl.SAMPLER_2D ||
        a.type === gl.SAMPLER_2D_ARRAY ||
        a.type === gl.SAMPLER_2D_SHADOW ||
        a.type === gl.SAMPLER_CUBE ||
        a.type === gl.UNSIGNED_INT_SAMPLER_2D ||
        a.type === gl.SAMPLER_3D;
      this.u[a.name.replace('[0]', '')] = { loc, type: a.type, size: a.size, unit: sampler ? unit : 0 };
      if (sampler) gl.uniform1i(loc, unit++);
    }
    const b = gl.getUniformBlockIndex(p, 'Frame');
    if (b !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, b, 0);
  }
  use() {
    if (!this.ready) this.finish();
    if (active !== this) {
      active = this;
      gl.useProgram(this.p);
    }
    return this;
  }
  set(o: Record<string, UniVal>) {
    this.use();
    for (const k in o) {
      const a = this.u[k];
      if (!a) continue;
      let v = o[k] as any;
      if (v instanceof V3) v = [v.x, v.y, v.z];
      switch (a.type) {
        case gl.FLOAT:
          if (typeof v === 'number') gl.uniform1f(a.loc, v);
          else gl.uniform1fv(a.loc, v);
          break;
        case gl.INT:
        case gl.BOOL:
          gl.uniform1i(a.loc, +v);
          break;
        case gl.FLOAT_VEC2:
          gl.uniform2fv(a.loc, v);
          break;
        case gl.FLOAT_VEC3:
          gl.uniform3fv(a.loc, v);
          break;
        case gl.FLOAT_VEC4:
          gl.uniform4fv(a.loc, v);
          break;
        case gl.FLOAT_MAT3:
          gl.uniformMatrix3fv(a.loc, false, v);
          break;
        case gl.FLOAT_MAT4:
          gl.uniformMatrix4fv(a.loc, false, v);
          break;
        case gl.SAMPLER_2D:
        case gl.SAMPLER_2D_SHADOW:
        case gl.UNSIGNED_INT_SAMPLER_2D:
          bindTex(a.unit, gl.TEXTURE_2D, v);
          break;
        case gl.SAMPLER_2D_ARRAY:
          bindTex(a.unit, gl.TEXTURE_2D_ARRAY, v);
          break;
        case gl.SAMPLER_3D:
          bindTex(a.unit, gl.TEXTURE_3D, v);
          break;
        case gl.SAMPLER_CUBE:
          bindTex(a.unit, gl.TEXTURE_CUBE_MAP, v);
          break;
      }
    }
    return this;
  }
}
/** Bütün programları bağlar; hataları kısa metin olarak döndürür (testler için). */
export function checkPrograms(): string[] {
  const out: string[] = [];
  for (const p of programs)
    try {
      p.use();
    } catch (e) {
      out.push(String((e as Error).message).slice(0, 900));
    }
  return out;
}
function bindTex(unit: number, target: number, t: WebGLTexture | null) {
  if (texBound[unit] === t) return;
  if (activeUnit !== unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    activeUnit = unit;
  }
  gl.bindTexture(target, t);
  texBound[unit] = t;
}
/** Doku oluşturma/güncelleme için ayrı birim: çizim durumunu bozmaz. */
export function editTex(target: number, t: WebGLTexture) {
  if (activeUnit !== 15) {
    gl.activeTexture(gl.TEXTURE15);
    activeUnit = 15;
  }
  gl.bindTexture(target, t);
  texBound[15] = t;
}

// ---- köşe dizileri ----
export interface Attr {
  data: ArrayBufferView | WebGLBuffer;
  size: number;
  type?: number;
  norm?: boolean;
  int?: boolean;
  div?: number;
  stride?: number;
  offset?: number;
}
export interface Mesh {
  vao: WebGLVertexArrayObject;
  n: number;
  type: number;
  bufs: Record<number, WebGLBuffer>;
}
let emptyVAO: WebGLVertexArrayObject;
export function buffer(data: ArrayBufferView | number, usage: number = gl.STATIC_DRAW) {
  const b = gl.createBuffer()!;
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  if (typeof data === 'number') gl.bufferData(gl.ARRAY_BUFFER, data, usage);
  else gl.bufferData(gl.ARRAY_BUFFER, data, usage);
  return b;
}
export function mesh(
  attrs: Record<number, Attr>,
  index?: ArrayLike<number> | WebGLBuffer,
  indexInfo?: { n: number; type: number },
): Mesh {
  const bufs: Record<number, WebGLBuffer> = {};
  for (const k in attrs) {
    const a = attrs[k]!;
    bufs[k] = ArrayBuffer.isView(a.data) ? buffer(a.data) : a.data;
  }
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  for (const k in attrs) {
    const a = attrs[k]!;
    const l = +k;
    const d = a.data;
    const ty =
      a.type ??
      (d instanceof Uint8Array || d instanceof Uint8ClampedArray
        ? gl.UNSIGNED_BYTE
        : d instanceof Int8Array
          ? gl.BYTE
          : d instanceof Uint16Array
            ? gl.UNSIGNED_SHORT
            : d instanceof Int16Array
              ? gl.SHORT
              : gl.FLOAT);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs[l]!);
    gl.enableVertexAttribArray(l);
    if (a.int) gl.vertexAttribIPointer(l, a.size, ty, a.stride ?? 0, a.offset ?? 0);
    else gl.vertexAttribPointer(l, a.size, ty, a.norm ?? false, a.stride ?? 0, a.offset ?? 0);
    if (a.div) gl.vertexAttribDivisor(l, a.div);
  }
  let n = 0;
  let type: number = gl.UNSIGNED_SHORT;
  if (index && 'length' in index) {
    let max = 0;
    for (let i = 0; i < index.length; i++) if (index[i]! > max) max = index[i]!;
    const d = max > 65535 ? new Uint32Array(index) : new Uint16Array(index);
    type = max > 65535 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    n = index.length;
    const eb = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d, gl.STATIC_DRAW);
    bufs[-1] = eb;
  } else if (index && indexInfo) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index as WebGLBuffer);
    n = indexInfo.n;
    type = indexInfo.type;
  }
  gl.bindVertexArray(null);
  return { vao, n, type, bufs };
}
export const stats = { calls: 0, tris: 0 };
export function drawMesh(m: Mesh, instances = 0, start = 0, count = m.n) {
  if (!count) return;
  gl.bindVertexArray(m.vao);
  const o = start * (m.type === gl.UNSIGNED_INT ? 4 : 2);
  if (instances) gl.drawElementsInstanced(gl.TRIANGLES, count, m.type, o, instances);
  else gl.drawElements(gl.TRIANGLES, count, m.type, o);
  stats.calls++;
  stats.tris += (count / 3) * (instances || 1);
}
export function drawVerts(n: number, instances = 0, mode: number = gl.TRIANGLES, vao = emptyVAO) {
  gl.bindVertexArray(vao);
  if (instances) gl.drawArraysInstanced(mode, 0, n, instances);
  else gl.drawArrays(mode, 0, n);
  stats.calls++;
  stats.tris += (mode === gl.TRIANGLE_STRIP ? n - 2 : n / 3) * (instances || 1);
}

// ---- dokular ----
export interface TexOpt {
  fmt?: number;
  filter?: 'nearest' | 'linear' | 'mip';
  wrap?: 'clamp' | 'repeat';
  flipY?: boolean;
  aniso?: boolean;
}
const FORMATS = () =>
  ({
    [gl.RGBA8]: [gl.RGBA, gl.UNSIGNED_BYTE],
    [gl.SRGB8_ALPHA8]: [gl.RGBA, gl.UNSIGNED_BYTE],
    [gl.R8]: [gl.RED, gl.UNSIGNED_BYTE],
    [gl.RG8]: [gl.RG, gl.UNSIGNED_BYTE],
    [gl.R8UI]: [gl.RED_INTEGER, gl.UNSIGNED_BYTE],
    [gl.RG8UI]: [gl.RG_INTEGER, gl.UNSIGNED_BYTE],
    [gl.RGBA16F]: [gl.RGBA, gl.HALF_FLOAT],
    [gl.RGBA32F]: [gl.RGBA, gl.FLOAT],
    [gl.R32F]: [gl.RED, gl.FLOAT],
    [gl.R16F]: [gl.RED, gl.HALF_FLOAT],
    [gl.RG16F]: [gl.RG, gl.HALF_FLOAT],
    [gl.R11F_G11F_B10F]: [gl.RGB, gl.UNSIGNED_INT_10F_11F_11F_REV],
  }) as Record<number, [number, number]>;
function params(target: number, o: TexOpt) {
  const f = o.filter ?? 'linear';
  const w = o.wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(
    target,
    gl.TEXTURE_MIN_FILTER,
    f === 'mip' ? gl.LINEAR_MIPMAP_LINEAR : f === 'linear' ? gl.LINEAR : gl.NEAREST,
  );
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, f === 'nearest' ? gl.NEAREST : gl.LINEAR);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, w);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, w);
  if (o.aniso !== false && f === 'mip' && caps.aniso) gl.texParameterf(target, 0x84fe, caps.aniso);
}
const mips = (w: number, h: number) => 1 + Math.floor(Math.log2(Math.max(w, h)));
export function texture(w: number, h: number, data: ArrayBufferView | null, o: TexOpt = {}): WebGLTexture {
  const fmt = o.fmt ?? gl.RGBA8;
  const t = gl.createTexture()!;
  editTex(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, o.filter === 'mip' ? mips(w, h) : 1, fmt, w, h);
  if (data) {
    const [f, ty] = FORMATS()[fmt]!;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!o.flipY);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, f, ty, data as any);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }
  if (o.filter === 'mip' && data) gl.generateMipmap(gl.TEXTURE_2D);
  params(gl.TEXTURE_2D, o);
  return t;
}
export function updateTexture(
  t: WebGLTexture,
  x: number,
  y: number,
  w: number,
  h: number,
  data: ArrayBufferView,
  fmt: number,
) {
  editTex(gl.TEXTURE_2D, t);
  const [f, ty] = FORMATS()[fmt]!;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, f, ty, data as any);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
}
export function textureArray(w: number, h: number, layers: ArrayBufferView[], o: TexOpt = {}): WebGLTexture {
  const fmt = o.fmt ?? gl.RGBA8;
  const t = gl.createTexture()!;
  editTex(gl.TEXTURE_2D_ARRAY, t);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, o.filter === 'mip' ? mips(w, h) : 1, fmt, w, h, layers.length);
  const [f, ty] = FORMATS()[fmt]!;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  layers.forEach((d, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, f, ty, d as any));
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  if (o.filter === 'mip') gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  params(gl.TEXTURE_2D_ARRAY, o);
  return t;
}

// ---- çizim hedefleri ----
export interface Target {
  w: number;
  h: number;
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  depth?: WebGLTexture;
  resolve?: WebGLFramebuffer;
  free(): void;
}
export function target(
  w: number,
  h: number,
  o: { fmt?: number; depth?: 'none' | 'buffer' | 'texture'; samples?: number; filter?: 'nearest' | 'linear' } = {},
): Target {
  const fmt = o.fmt ?? gl.RGBA16F;
  const trash: (() => void)[] = [];
  const tex = texture(w, h, null, { fmt, filter: o.filter ?? 'nearest' });
  trash.push(() => gl.deleteTexture(tex));
  let depth: WebGLTexture | undefined;
  if (o.depth === 'texture') {
    depth = gl.createTexture()!;
    const d = depth;
    editTex(gl.TEXTURE_2D, d);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
    params(gl.TEXTURE_2D, { filter: 'nearest' });
    trash.push(() => gl.deleteTexture(d));
  }
  const fb = () => {
    const f = gl.createFramebuffer()!;
    trash.push(() => gl.deleteFramebuffer(f));
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    return f;
  };
  const rb = (ic: number, at: number, s: number) => {
    const r = gl.createRenderbuffer()!;
    trash.push(() => gl.deleteRenderbuffer(r));
    gl.bindRenderbuffer(gl.RENDERBUFFER, r);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, ic, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r);
  };
  let fbo = fb();
  let resolve: WebGLFramebuffer | undefined;
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  const s = Math.min(o.samples ?? 0, caps.maxSamples);
  if (s) {
    resolve = fbo;
    fbo = fb();
    rb(fmt, gl.COLOR_ATTACHMENT0, s);
    if (o.depth && o.depth !== 'none') rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, s);
  } else if (o.depth === 'buffer') rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, 0);
  return {
    w,
    h,
    fbo,
    tex,
    ...(depth && { depth }),
    ...(resolve && { resolve }),
    free() {
      trash.forEach((f) => f());
      texBound.length = 0;
    },
  };
}
export function bindTarget(t: Target | null, x = 0, y = 0, w = t ? t.w : canvas.width, h = t ? t.h : canvas.height) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
  gl.viewport(x, y, w, h);
}
export function resolveTarget(t: Target) {
  if (!t.resolve) return;
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.fbo);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.resolve);
  gl.blitFramebuffer(
    0,
    0,
    t.w,
    t.h,
    0,
    0,
    t.w,
    t.h,
    gl.COLOR_BUFFER_BIT | (t.depth ? gl.DEPTH_BUFFER_BIT : 0),
    gl.NEAREST,
  );
}

/** Ekranı kaplayan tek üçgen. */
export const FULL =
  'out vec2 u;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1);u=p*2.;gl_Position=vec4(p*4.-1.,0.,1.);}';
export function fullscreen(p: Program, t: Target | null) {
  p.use();
  bindTarget(t);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.bindVertexArray(emptyVAO);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  stats.calls++;
}
