// The relief texture of the bodies: chitin with pits, and the facets of the eyes.
import { latticeNoise } from '../../engine/geo.ts';
import { clamp, smooth } from '../../engine/math.ts';

/** Height 0..1 at a position of the texture. The pattern repeats after 1. */
type Relief = (u: number, v: number) => number;

const PIT_CELLS = 22;
const FACETS = 8;

/** Distance to the nearest of the points that are scattered over a grid. */
const pits: Relief = (u, v) => {
  const column = Math.floor(u * PIT_CELLS);
  const row = Math.floor(v * PIT_CELLS);
  let nearest = 1;
  for (let a = -1; a < 2; a++)
    for (let b = -1; b < 2; b++) {
      const i = (column + a + PIT_CELLS) % PIT_CELLS;
      const j = (row + b + PIT_CELLS) % PIT_CELLS;
      const x = column + a + latticeNoise(i, j, 1);
      const y = row + b + latticeNoise(i, j, 2);
      nearest = Math.min(nearest, Math.hypot(u * PIT_CELLS - x, v * PIT_CELLS - y));
    }
  return smooth(0.05, 0.5, nearest);
};

/** Distance to the nearest centre of two shifted grids, which together form hexagons. */
const facets: Relief = (u, v) => {
  let nearest = 9;
  for (const shift of [0, 0.5]) {
    const x = u * FACETS + shift;
    const y = v * FACETS + shift;
    nearest = Math.min(nearest, Math.hypot(x - Math.round(x), (y - Math.round(y)) * Math.sqrt(3) * 0.58));
  }
  return 1 - smooth(0.1, 0.52, nearest);
};

/** Draws a relief as a grey RGBA image. The rows run from bottom to top as in the original scene. */
function paint(relief: Relief, size: number): Uint8Array {
  const pixels = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++)
    for (let column = 0; column < size; column++) {
      const grey = Math.round(clamp(relief(column / size, row / size)) * 255);
      const offset = ((size - 1 - row) * size + column) * 4;
      pixels[offset] = grey;
      pixels[offset + 1] = grey;
      pixels[offset + 2] = grey;
      pixels[offset + 3] = 255;
    }
  return pixels;
}

/** The two layers of the relief texture: 0 chitin with pits, 1 facets of the eyes. */
export const bumpLayers = (n = 256): Uint8Array[] => [paint(pits, n), paint(facets, n)];
