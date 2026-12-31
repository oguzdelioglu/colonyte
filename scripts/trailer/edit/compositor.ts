// Draws the recordings: crops, grades and joins them on the graphics card.
import { BLUR, COMPOSE, COVER } from './shaders.ts';

export interface Look {
  /** Zoom, shift to the right, shift down (shares of the picture) and turn (radians). */
  view: [number, number, number, number];
  /** Exposure, contrast, saturation, warmth. */
  grade: [number, number, number, number];
  /** Darkness from the top, the bottom, the left, and everywhere. */
  shade: [number, number, number, number];
  /** Vignette, glow, blur, brighter shadows. */
  light: [number, number, number, number];
}

export const PLAIN: Look = { view: [1, 0, 0, 0], grade: [1, 0, 1, 0], shade: [0, 0, 0, 0], light: [0, 0, 0, 0] };

export const TRANSITIONS = { none: 0, cells: 1, facets: 2, fade: 3 } as const;
export type TransitionName = keyof typeof TRANSITIONS;

export interface Layer {
  picture: VideoFrame | ImageBitmap;
  look: Look;
}

export interface Composition {
  layers: [Layer, Layer?];
  transition: TransitionName;
  progress: number;
  /** Where the transition begins (0..1). */
  origin: [number, number];
  /** Red, green, blue and strength of a flash of light. */
  flash: [number, number, number, number];
}

/** The blurred copy has this many times fewer pixels. */
const SOFT_SHARE = 8;

interface Target {
  texture: WebGLTexture;
  frame: WebGLFramebuffer;
}

export class Compositor {
  readonly canvas: OffscreenCanvas;
  private readonly gl: WebGL2RenderingContext;
  private readonly blur: WebGLProgram;
  private readonly compose: WebGLProgram;
  private readonly pictures: WebGLTexture[] = [];
  private readonly soft: Target[] = [];
  private readonly between: Target;
  private readonly softSize: [number, number];

  constructor(width: number, height: number) {
    this.canvas = new OffscreenCanvas(width, height);
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true })!;
    this.gl = gl;
    this.blur = this.program(BLUR);
    this.compose = this.program(COMPOSE);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.softSize = [Math.round(width / SOFT_SHARE), Math.round(height / SOFT_SHARE)];
    this.between = this.target();
    for (let i = 0; i < 2; i++) {
      this.pictures.push(this.texture(gl.LINEAR_MIPMAP_LINEAR));
      this.soft.push(this.target());
    }
  }

  draw({ layers, transition, progress, origin, flash }: Composition) {
    const { gl, canvas } = this;
    for (const [index, layer] of layers.entries()) if (layer) this.load(index, layer.picture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(this.compose);
    const place = (name: string) => gl.getUniformLocation(this.compose, name);
    const [first, second = first] = layers;
    for (const [index, name] of ['A', 'B'].entries()) {
      const used = layers[index] ? index : 0;
      this.bind(index * 2, this.pictures[used]!, place(`picture${name}`));
      this.bind(index * 2 + 1, this.soft[used]!.texture, place(`soft${name}`));
      const { look } = index ? second : first;
      for (const part of ['view', 'grade', 'shade', 'light'] as const)
        gl.uniform4fv(place(`look${name}.${part}`), look[part]);
    }
    gl.uniform2f(place('size'), canvas.width, canvas.height);
    gl.uniform1i(place('transition'), layers[1] ? TRANSITIONS[transition] : 0);
    gl.uniform1f(place('progress'), progress);
    gl.uniform2fv(place('origin'), origin);
    gl.uniform4fv(place('flash'), flash);
    gl.uniform1f(place('seed'), (progress * 7919) % 13);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Copies a picture to the graphics card and makes its blurred version. */
  private load(index: number, picture: VideoFrame | ImageBitmap) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.pictures[index]!);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    const width = 'displayWidth' in picture ? picture.displayWidth : picture.width;
    const [softWidth, softHeight] = this.softSize;
    gl.viewport(0, 0, softWidth, softHeight);
    gl.useProgram(this.blur);
    const place = (name: string) => gl.getUniformLocation(this.blur, name);
    const pass = (target: Target, source: WebGLTexture, x: number, y: number, lod: number) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
      this.bind(0, source, place('picture'));
      gl.uniform2f(place('direction'), x / softWidth, y / softHeight);
      gl.uniform1f(place('lod'), lod);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    // the targets are upside down, two passes per direction turn them back
    pass(this.between, this.pictures[index]!, 1, 0, Math.log2(width / softWidth));
    pass(this.soft[index]!, this.between.texture, 0, -1, 0);
  }

  private bind(unit: number, texture: WebGLTexture, place: WebGLUniformLocation | null) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(place, unit);
  }

  private texture(filter: number) {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    return texture;
  }

  private target(): Target {
    const { gl } = this;
    const texture = this.texture(gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ...this.softSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const frame = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, frame };
  }

  private program(fragment: string) {
    const { gl } = this;
    const program = gl.createProgram()!;
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, COVER],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'corner');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'program');
    return program;
  }
}
