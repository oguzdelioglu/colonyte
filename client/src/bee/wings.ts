// Texture of the wings: red are the veins, green the noise of the membrane, blue the area of the wing.
// The veins are drawn as in the original bee scene. Left and right wing share a texture.
import { fbm } from '../engine/geo.ts';
import { clamp } from '../engine/math.ts';
import { FRONT_WING, HIND_WING, type Point } from './wings/veins.ts';

export { bumpLayers } from './wings/relief.ts';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** The widths of the veins and the noise are made for this width of the texture. */
const DRAWING_WIDTH = 2048;
const OUTLINE_WIDTH = 4;
/** Size of the noise in pixels of the drawing. */
const NOISE_WIDTH = 170;
const NOISE_HEIGHT = 120;
const NOISE_STRENGTH = 1.05;
/** The fast noise is calculated once per block of this many pixels. */
const NOISE_BLOCK = 8;

function canvasContext(width: number, height: number): Context {
  if (typeof OffscreenCanvas !== 'undefined')
    return new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', { willReadFrequently: true })!;
}

/** Adds a smooth curve through the points to the path. */
function traceCurve(context: Context, points: readonly Point[], width: number, height: number) {
  const pixels = points.map(([x, y]) => [x * width, y * height] as const);
  const last = pixels.length - 1;
  context.moveTo(pixels[0]![0], pixels[0]![1]);
  for (let i = 0; i < last; i++) {
    const before = pixels[Math.max(0, i - 1)]!;
    const from = pixels[i]!;
    const to = pixels[i + 1]!;
    const after = pixels[Math.min(last, i + 2)]!;
    context.bezierCurveTo(
      from[0] + (to[0] - before[0]) / 6,
      from[1] + (to[1] - before[1]) / 6,
      to[0] - (after[0] - from[0]) / 6,
      to[1] - (after[1] - from[1]) / 6,
      to[0],
      to[1],
    );
  }
}

function drawWing(context: Context, hind: boolean, width: number, height: number) {
  const { outline, veins } = hind ? HIND_WING : FRONT_WING;
  context.fillStyle = '#000';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#00f';
  context.beginPath();
  traceCurve(context, outline, width, height);
  context.fill();
  context.globalCompositeOperation = 'lighter';
  context.strokeStyle = '#f00';
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const { width: lineWidth, lines } of [...veins, { width: OUTLINE_WIDTH, lines: [outline] }]) {
    context.lineWidth = lineWidth * (width / DRAWING_WIDTH);
    for (const line of lines) {
      context.beginPath();
      traceCurve(context, line, width, height);
      context.stroke();
    }
  }
}

/** Seed of the noise. */
const noisePlane = (hind: boolean) => (hind ? 3 : 1);

/** Writes the noise of the original scene into the green channel, pixel by pixel. */
function addExactNoise(pixels: Uint8ClampedArray, hind: boolean, width: number, height: number) {
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      if (pixels[offset + 2]! > 0)
        pixels[offset + 1] = clamp(fbm(x / NOISE_WIDTH, y / NOISE_HEIGHT, noisePlane(hind)) * NOISE_STRENGTH) * 255;
    }
}

/** The noise has a low frequency: it is calculated at 1/8 of the resolution and interpolated (64 times less work). */
function addFastNoise(pixels: Uint8ClampedArray, hind: boolean, width: number, height: number) {
  const scale = width / DRAWING_WIDTH;
  const columns = Math.ceil(width / NOISE_BLOCK) + 2;
  const rows = Math.ceil(height / NOISE_BLOCK) + 2;
  const grid = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++)
      grid[row * columns + column] = fbm(
        (column * NOISE_BLOCK) / scale / NOISE_WIDTH,
        (row * NOISE_BLOCK) / scale / NOISE_HEIGHT,
        noisePlane(hind),
      );
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / NOISE_BLOCK);
    const v = y / NOISE_BLOCK - row;
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      if (!(pixels[offset + 2]! > 0)) continue;
      const column = Math.floor(x / NOISE_BLOCK);
      const u = x / NOISE_BLOCK - column;
      const cell = row * columns + column;
      const upper = grid[cell]! * (1 - u) + grid[cell + 1]! * u;
      const lower = grid[cell + columns]! * (1 - u) + grid[cell + columns + 1]! * u;
      pixels[offset + 1] = clamp((upper * (1 - v) + lower * v) * NOISE_STRENGTH) * 255;
    }
  }
}

/** exact: with the noise of the original scene, which takes much longer. */
export function wingTexture(hind: boolean, w = 2048, h = 1024, exact = false): Uint8Array {
  const context = canvasContext(w, h);
  drawWing(context, hind, w, h);
  const { data } = context.getImageData(0, 0, w, h);
  if (exact) addExactNoise(data, hind, w, h);
  else addFastNoise(data, hind, w, h);
  return new Uint8Array(data.buffer.slice(0));
}
