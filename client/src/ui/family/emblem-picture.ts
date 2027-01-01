// All emblems in one picture, from which the comb takes those of the families.
import { EMBLEMS } from '../../../../shared/family.ts';
import { EMBLEM_TILES } from '../../world/comb/seals.ts';
import { ICON_PATHS } from '../dom.ts';
import { EMBLEM_LOOKS, isLine, LINE_WIDTH } from './looks.ts';

/** Side of a symbol in its own units. */
const SYMBOL = 24;

/** One byte for each pixel, see `EMBLEM_TILES`. */
export function drawEmblems(): Uint8Array {
  const { columns, rows, size, margin } = EMBLEM_TILES;
  const canvas = document.createElement('canvas');
  canvas.width = columns * size;
  canvas.height = rows * size;
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  const scale = (size - 2 * margin) / SYMBOL;
  pen.lineWidth = LINE_WIDTH;
  pen.lineCap = 'round';
  pen.lineJoin = 'round';
  EMBLEMS.forEach((emblem, index) => {
    const { icon } = EMBLEM_LOOKS[emblem];
    const left = (index % columns) * size + margin;
    const top = Math.floor(index / columns) * size + margin;
    pen.setTransform(scale, 0, 0, scale, left, top);
    const shape = new Path2D(ICON_PATHS[icon]);
    if (isLine(icon)) pen.stroke(shape);
    else pen.fill(shape, 'evenodd');
  });
  const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
  // only the opacity counts, the fourth byte of every pixel
  return Uint8Array.from({ length: columns * rows * size * size }, (_, pixel) => data[pixel * 4 + 3]!);
}
