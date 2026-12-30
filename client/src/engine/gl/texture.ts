// Textures, and which texture is bound to which unit.
import { caps, gl } from './context.ts';

export interface TexOpt {
  /** internal format, RGBA8 by default */
  fmt?: number;
  filter?: 'nearest' | 'linear' | 'mip';
  wrap?: 'clamp' | 'repeat';
  flipY?: boolean;
  aniso?: boolean;
}

// ---- texture units ----

/** The last unit is reserved for creating and updating textures. */
const EDIT_UNIT = 15;
/** TEXTURE_MAX_ANISOTROPY_EXT of the extension */
const TEXTURE_MAX_ANISOTROPY = 0x84fe;

const boundTextures: (WebGLTexture | null)[] = [];
let activeUnit = -1;

/** Forgets what is bound, for example after textures were deleted. */
export function forgetBoundTextures() {
  boundTextures.length = 0;
}

export function resetTextureUnits() {
  forgetBoundTextures();
  activeUnit = -1;
}

function activate(unit: number) {
  if (activeUnit === unit) return;
  gl.activeTexture(gl.TEXTURE0 + unit);
  activeUnit = unit;
}

/** Binds a texture for drawing; does nothing if it is already there. */
export function bindTexture(unit: number, target: number, texture: WebGLTexture | null) {
  if (boundTextures[unit] === texture) return;
  activate(unit);
  gl.bindTexture(target, texture);
  boundTextures[unit] = texture;
}

/** Binds a texture for creating or updating it, on a unit of its own: the state for drawing stays as it is. */
export function bindForEditing(target: number, texture: WebGLTexture) {
  activate(EDIT_UNIT);
  gl.bindTexture(target, texture);
  boundTextures[EDIT_UNIT] = texture;
}

// ---- creating and updating ----

type PixelFormat = readonly [format: number, type: number];
let pixelFormats: Record<number, PixelFormat> | null = null;

/** Format and type of the data that belong to an internal format. */
function pixelFormat(internalFormat: number): PixelFormat {
  pixelFormats ??= {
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
  };
  return pixelFormats[internalFormat]!;
}

function minFilter(filter: TexOpt['filter']): number {
  if (filter === 'mip') return gl.LINEAR_MIPMAP_LINEAR;
  return filter === 'linear' ? gl.LINEAR : gl.NEAREST;
}

export function setTextureParameters(target: number, options: TexOpt) {
  const filter = options.filter ?? 'linear';
  const wrap = options.wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, minFilter(filter));
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter === 'nearest' ? gl.NEAREST : gl.LINEAR);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
  if (options.aniso !== false && filter === 'mip' && caps.aniso)
    gl.texParameterf(target, TEXTURE_MAX_ANISOTROPY, caps.aniso);
}

const levelCount = (w: number, h: number, options: TexOpt) =>
  options.filter === 'mip' ? 1 + Math.floor(Math.log2(Math.max(w, h))) : 1;

export function texture(w: number, h: number, data: ArrayBufferView | null, options: TexOpt = {}): WebGLTexture {
  const internalFormat = options.fmt ?? gl.RGBA8;
  const created = gl.createTexture()!;
  bindForEditing(gl.TEXTURE_2D, created);
  gl.texStorage2D(gl.TEXTURE_2D, levelCount(w, h, options), internalFormat, w, h);
  if (data) {
    const [format, type] = pixelFormat(internalFormat);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!options.flipY);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, format, type, data);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }
  if (options.filter === 'mip' && data) gl.generateMipmap(gl.TEXTURE_2D);
  setTextureParameters(gl.TEXTURE_2D, options);
  return created;
}

/** Replaces a rectangle of a texture. */
export function updateTexture(
  t: WebGLTexture,
  x: number,
  y: number,
  w: number,
  h: number,
  data: ArrayBufferView,
  internalFormat: number,
) {
  bindForEditing(gl.TEXTURE_2D, t);
  const [format, type] = pixelFormat(internalFormat);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, format, type, data);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
}

export function textureArray(w: number, h: number, layers: ArrayBufferView[], options: TexOpt = {}): WebGLTexture {
  const internalFormat = options.fmt ?? gl.RGBA8;
  const created = gl.createTexture()!;
  bindForEditing(gl.TEXTURE_2D_ARRAY, created);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levelCount(w, h, options), internalFormat, w, h, layers.length);
  const [format, type] = pixelFormat(internalFormat);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  layers.forEach((data, layer) => {
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, w, h, 1, format, type, data);
  });
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  if (options.filter === 'mip') gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  setTextureParameters(gl.TEXTURE_2D_ARRAY, options);
  return created;
}
