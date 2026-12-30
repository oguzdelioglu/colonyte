// Shader programs with their uniforms.
import { V3 } from '../math.ts';
import { gl } from './context.ts';
import { FRAME, FRAME_BINDING } from './frame.ts';
import { bindTexture } from './texture.ts';

/** First lines of every shader. */
export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
precision highp sampler2DShadow;
precision highp usampler2D;
`;

/** Longest text of an error in `checkPrograms`. */
const MAX_ERROR_LENGTH = 900;

interface Uniform {
  loc: WebGLUniformLocation;
  type: number;
  size: number;
  /** texture unit of a sampler */
  unit: number;
}

export type UniVal = number | boolean | ArrayLike<number> | V3 | WebGLTexture | null | undefined;

let activeProgram: Program | null = null;
export function forgetActiveProgram() {
  activeProgram = null;
}

const isSampler = (type: number) =>
  type === gl.SAMPLER_2D ||
  type === gl.SAMPLER_2D_ARRAY ||
  type === gl.SAMPLER_2D_SHADOW ||
  type === gl.SAMPLER_CUBE ||
  type === gl.UNSIGNED_INT_SAMPLER_2D ||
  type === gl.SAMPLER_3D;

/** The compiler output of a shader, with the lines of source around the first error. */
function shaderLog(shader: WebGLShader): string {
  const log = gl.getShaderInfoLog(shader) ?? '';
  const errorLine = /ERROR: \d+:(\d+)/.exec(log)?.[1];
  if (errorLine === undefined) return log;
  const line = Number(errorLine);
  const source = (gl.getShaderSource(shader) ?? '').split('\n');
  return `${log}\n>> ${source.slice(Math.max(0, line - 3), line + 2).join('\n>> ')}`;
}

/** Sends a value to a uniform with the call that fits its type in the shader. */
function setUniform({ loc, type, unit }: Uniform, value: Exclude<UniVal, V3>) {
  const numbers = value as Float32List;
  const sampled = value as WebGLTexture | null;
  switch (type) {
    case gl.FLOAT:
      if (typeof value === 'number') gl.uniform1f(loc, value);
      else gl.uniform1fv(loc, numbers);
      break;
    case gl.INT:
    case gl.BOOL:
      gl.uniform1i(loc, Number(value));
      break;
    case gl.FLOAT_VEC2:
      gl.uniform2fv(loc, numbers);
      break;
    case gl.FLOAT_VEC3:
      gl.uniform3fv(loc, numbers);
      break;
    case gl.FLOAT_VEC4:
      gl.uniform4fv(loc, numbers);
      break;
    case gl.FLOAT_MAT3:
      gl.uniformMatrix3fv(loc, false, numbers);
      break;
    case gl.FLOAT_MAT4:
      gl.uniformMatrix4fv(loc, false, numbers);
      break;
    case gl.SAMPLER_2D:
    case gl.SAMPLER_2D_SHADOW:
    case gl.UNSIGNED_INT_SAMPLER_2D:
      bindTexture(unit, gl.TEXTURE_2D, sampled);
      break;
    case gl.SAMPLER_2D_ARRAY:
      bindTexture(unit, gl.TEXTURE_2D_ARRAY, sampled);
      break;
    case gl.SAMPLER_3D:
      bindTexture(unit, gl.TEXTURE_3D, sampled);
      break;
    case gl.SAMPLER_CUBE:
      bindTexture(unit, gl.TEXTURE_CUBE_MAP, sampled);
      break;
  }
}

/** All programs that were created, in order. */
export const programs: Program[] = [];

export class Program {
  /** the WebGL program */
  p: WebGLProgram;
  /** the active uniforms by name */
  uniforms: Record<string, Uniform> = {};
  name: string;
  private isReady = false;

  /** `defs` are lines with `#define` that go before both shaders. */
  constructor(name: string, vertexShader: string, fragmentShader: string, defs = '') {
    this.name = name;
    this.p = gl.createProgram()!;
    this.compile(gl.VERTEX_SHADER, defs, vertexShader);
    this.compile(gl.FRAGMENT_SHADER, defs, fragmentShader);
    gl.linkProgram(this.p);
    programs.push(this);
  }

  private compile(type: number, defs: string, source: string) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, HEAD + defs + FRAME + source);
    gl.compileShader(shader);
    gl.attachShader(this.p, shader);
  }

  /** Reads the result of linking. Waits until the first use, so that the driver can compile programs in parallel. */
  private finish() {
    this.isReady = true;
    const program = this.p;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const logs = (gl.getAttachedShaders(program) ?? []).map(shaderLog);
      throw new Error(`[${this.name}] ${gl.getProgramInfoLog(program)}\n${logs.join('\n')}`);
    }
    gl.useProgram(program);
    activeProgram = this;
    this.readUniforms();
    const block = gl.getUniformBlockIndex(program, 'Frame');
    if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, block, FRAME_BINDING);
  }

  private readUniforms() {
    let nextUnit = 0;
    for (let i = 0; i < gl.getProgramParameter(this.p, gl.ACTIVE_UNIFORMS); i++) {
      const { name, type, size } = gl.getActiveUniform(this.p, i)!;
      const loc = gl.getUniformLocation(this.p, name);
      if (!loc) continue; // members of the frame block have no location
      const uniform: Uniform = { loc, type, size, unit: 0 };
      this.uniforms[name.replace('[0]', '')] = uniform;
      if (isSampler(type)) {
        uniform.unit = nextUnit++;
        gl.uniform1i(loc, uniform.unit);
      }
    }
  }

  use() {
    if (!this.isReady) this.finish();
    if (activeProgram !== this) {
      activeProgram = this;
      gl.useProgram(this.p);
    }
    return this;
  }

  /** Activates the program and sets uniforms. Names that the shader does not use are ignored. */
  set(values: Record<string, UniVal>) {
    this.use();
    for (const name in values) {
      const uniform = this.uniforms[name];
      if (!uniform) continue;
      const value = values[name];
      setUniform(uniform, value instanceof V3 ? value.arr() : value);
    }
    return this;
  }
}

/** Links all programs and returns the errors as short texts (for tests). */
export function checkPrograms(): string[] {
  const errors: string[] = [];
  for (const program of programs)
    try {
      program.use();
    } catch (error) {
      errors.push(String((error as Error).message).slice(0, MAX_ERROR_LENGTH));
    }
  return errors;
}
