// Texture with leaves and needles, drawn in the browser when the game starts.
import { clamp, lerp, Rng, TAU } from '../../../../shared/rng.ts';
import { texture } from '../../engine/gl.ts';

/** Cells of the atlas, 2×2. */
const Cell = { oak: 0, pine: 1, ivy: 2, singleLeaf: 3 } as const;

type Point = readonly [number, number];

/** Outline of an ivy leaf; its stalk is at (0, 0) and its tip at (1, 0). */
const IVY_OUTLINE: Point[] = [
  [-0.1, -0.42],
  [0.18, -0.62],
  [0.42, -0.34],
  [0.62, -0.3],
  [1, 0],
  [0.62, 0.3],
  [0.42, 0.34],
  [0.18, 0.62],
  [-0.1, 0.42],
];

/** Ends of the veins of an ivy leaf. */
const IVY_VEINS: Point[] = [
  [0.92, 0],
  [0.4, -0.3],
  [0.4, 0.3],
  [0.14, -0.5],
  [0.14, 0.5],
];

/** Lobes on each side of an oak leaf. */
const OAK_LOBES = 4;

/** Position, size and colour of a leaf. */
interface Leaf {
  x: number;
  y: number;
  angle: number;
  length: number;
  /** 0..1 */
  brightness: number;
  /** 0..1, shifts the colour in the shader */
  hue: number;
}

/** Colours in the channels of the atlas: brightness, 1 for a leaf, shift of the colour. */
const leafStyle = (leaf: Leaf, factor: number) =>
  `rgb(${Math.round(clamp(leaf.brightness * factor) * 255)},255,${Math.round(leaf.hue * 255)})`;

/** Outline of an oak leaf with round lobes, from the stalk at (0, 0) to the tip at (length, 0). */
function oakOutline(length: number, halfWidth: number): Path2D {
  const outline = new Path2D();
  outline.moveTo(0, 0);
  for (const side of [1, -1]) {
    const points: Point[] = [];
    for (let i = 0; i <= OAK_LOBES * 2; i++) {
      const t = i / (OAK_LOBES * 2);
      const width = Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.08)) * halfWidth * (i % 2 ? 1.12 : 0.62);
      points.push([t * length, side * width]);
    }
    if (side < 0) points.reverse();
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i]!;
      const [nextX, nextY] = points[Math.min(points.length - 1, i + 1)]!;
      outline.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
    }
    if (side > 0) outline.quadraticCurveTo(length * 1.04, 0, length, 0);
  }
  outline.closePath();
  return outline;
}

/** Draws the four cells. The order of the random numbers decides how the leaves look. */
class LeafPainter {
  private readonly canvas: CanvasRenderingContext2D;
  private readonly cellSize: number;
  private readonly random = new Rng(77);

  constructor(canvas: CanvasRenderingContext2D, cellSize: number) {
    this.canvas = canvas;
    this.cellSize = cellSize;
  }

  paintAll() {
    this.inCell(Cell.oak, () => this.oakTwig());
    this.inCell(Cell.pine, () => this.pineTwig());
    this.inCell(Cell.ivy, () => this.ivyTwig());
    this.inCell(Cell.singleLeaf, () => {
      const size = this.cellSize;
      this.oakLeaf({ x: -size * 0.42, y: 0, angle: 0, length: size * 0.84, brightness: 0.68, hue: 0.5 });
    });
  }

  /** Clips the drawing to a cell and puts the origin into its centre. */
  private inCell(cell: number, paint: () => void) {
    const { canvas, cellSize } = this;
    const x = (cell & 1) * cellSize;
    const y = (cell >> 1) * cellSize;
    canvas.save();
    canvas.beginPath();
    canvas.rect(x, y, cellSize, cellSize);
    canvas.clip();
    canvas.translate(x + cellSize / 2, y + cellSize / 2);
    paint();
    canvas.restore();
  }

  private oakTwig() {
    const { random, cellSize: size } = this;
    const twigCount = 9;
    for (let i = 0; i < twigCount; i++) {
      const angle = (i / twigCount) * TAU + random.range(-0.2, 0.2);
      const length = size * random.range(0.24, 0.4);
      this.twig(0, 0, Math.cos(angle) * length, Math.sin(angle) * length, size * 0.013);
    }
    const leafCount = 46;
    const places: [x: number, y: number, angle: number, length: number][] = [];
    for (let i = 0; i < leafCount; i++) {
      const angle = i * 2.4;
      const distance = size * 0.36 * Math.sqrt((i + 0.5) / leafCount);
      places.push([
        Math.cos(angle) * distance,
        Math.sin(angle) * distance,
        angle + random.range(-0.9, 0.9),
        size * random.range(0.13, 0.19),
      ]);
    }
    // from the outside to the centre: the inner leaves are on top and brighter
    places.reverse().forEach(([x, y, angle, length], i) => {
      const brightness = lerp(0.36, 0.78, i / leafCount) * random.range(0.85, 1.1);
      this.oakLeaf({ x, y, angle, length, brightness, hue: random.next() });
    });
  }

  private pineTwig() {
    const { random, cellSize: size } = this;
    for (let branch = 0; branch < 7; branch++) {
      const angle = -Math.PI / 2 + (branch - 3) * 0.42 + random.range(-0.1, 0.1);
      const length = size * (0.44 - Math.abs(branch - 3) * 0.035);
      const endX = Math.cos(angle) * length;
      const endY = size * 0.42 + Math.sin(angle) * length * 1.55;
      this.twig(0, size * 0.45, endX, endY, size * 0.016);
      for (let i = 0; i < 90; i++) this.pineNeedle(angle, endX, endY);
    }
  }

  /** One needle at a random place of a branch. */
  private pineNeedle(branchAngle: number, endX: number, endY: number) {
    const { canvas, random, cellSize: size } = this;
    const t = random.range(0.12, 1);
    const x = endX * t;
    const y = lerp(size * 0.45, endY, t);
    const angle = branchAngle + (random.chance(0.5) ? 1 : -1) * random.range(0.35, 1.15);
    const length = size * random.range(0.06, 0.11) * (1.15 - 0.4 * t);
    const brightness = random.range(0.35, 0.95);
    canvas.strokeStyle = `rgb(${Math.round(brightness * 200)},255,${random.int(255)})`;
    canvas.lineWidth = size * 0.0075;
    canvas.beginPath();
    canvas.moveTo(x, y);
    canvas.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    canvas.stroke();
  }

  private ivyTwig() {
    const { random, cellSize: size } = this;
    this.twig(-size * 0.42, size * 0.3, size * 0.4, -size * 0.32, size * 0.016);
    this.twig(-size * 0.1, 0, size * 0.25, size * 0.34, size * 0.011);
    const leafCount = 15;
    const places: [number, number][] = [];
    for (let i = 0; i < leafCount; i++)
      places.push([random.range(-0.33, 0.33) * size, random.range(-0.33, 0.33) * size]);
    places.forEach(([x, y], i) => {
      const angle = random.range(0, TAU);
      const length = size * random.range(0.12, 0.18);
      this.ivyLeaf({ x, y, angle, length, brightness: lerp(0.34, 0.66, i / leafCount), hue: random.next() });
    });
  }

  private twig(x0: number, y0: number, x1: number, y1: number, width: number) {
    const canvas = this.canvas;
    canvas.strokeStyle = 'rgb(105,0,128)';
    canvas.lineWidth = width;
    canvas.lineCap = 'round';
    canvas.beginPath();
    canvas.moveTo(x0, y0);
    canvas.quadraticCurveTo((x0 + x1) / 2 + (y1 - y0) * 0.12, (y0 + y1) / 2 - (x1 - x0) * 0.12, x1, y1);
    canvas.stroke();
  }

  private oakLeaf(leaf: Leaf) {
    const { canvas } = this;
    const { length } = leaf;
    const halfWidth = length * 0.3;
    canvas.save();
    canvas.translate(leaf.x, leaf.y);
    canvas.rotate(leaf.angle);
    const outline = oakOutline(length, halfWidth);
    // one half is darker than the other, with a bright rib in the middle
    const shade = canvas.createLinearGradient(0, -halfWidth, 0, halfWidth);
    shade.addColorStop(0, leafStyle(leaf, 0.78));
    shade.addColorStop(0.48, leafStyle(leaf, 1));
    shade.addColorStop(0.5, leafStyle(leaf, 1.25));
    shade.addColorStop(0.52, leafStyle(leaf, 0.86));
    shade.addColorStop(1, leafStyle(leaf, 0.66));
    canvas.fillStyle = shade;
    canvas.fill(outline);
    canvas.strokeStyle = leafStyle(leaf, 1.22);
    canvas.lineWidth = length * 0.014;
    for (let vein = 1; vein <= OAK_LOBES; vein++)
      for (const side of [1, -1]) {
        canvas.beginPath();
        canvas.moveTo(length * vein * 0.17, 0);
        canvas.lineTo(length * (vein * 0.17 + 0.13), side * halfWidth * 0.72);
        canvas.stroke();
      }
    canvas.restore();
  }

  private ivyLeaf(leaf: Leaf) {
    const { canvas } = this;
    const { length } = leaf;
    canvas.save();
    canvas.translate(leaf.x, leaf.y);
    canvas.rotate(leaf.angle);
    canvas.fillStyle = leafStyle(leaf, 1);
    canvas.beginPath();
    canvas.moveTo(0, 0);
    for (const [x, y] of IVY_OUTLINE) canvas.lineTo(x * length, y * length);
    canvas.closePath();
    canvas.fill();
    canvas.lineJoin = 'round';
    canvas.lineWidth = length * 0.1;
    canvas.strokeStyle = leafStyle(leaf, 0.92);
    canvas.stroke();
    canvas.strokeStyle = leafStyle(leaf, 1.55);
    canvas.lineWidth = length * 0.028;
    for (const [x, y] of IVY_VEINS) {
      canvas.beginPath();
      canvas.moveTo(0, 0);
      canvas.lineTo(x * length, y * length);
      canvas.stroke();
    }
    canvas.restore();
  }
}

/** Gives empty pixels the colour of a leaf, so that the edges do not get black when the texture is filtered. */
function fillEmptyPixels(pixels: Uint8ClampedArray) {
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3]! >= 8) continue;
    pixels[i] = 110;
    pixels[i + 1] = 255;
    pixels[i + 2] = 128;
  }
}

/** Channels: r brightness, g 1 leaf / 0 twig, b shift of the colour, a opacity. */
export function leafAtlas(size = 1024): WebGLTexture {
  const element = document.createElement('canvas');
  element.width = size;
  element.height = size;
  const canvas = element.getContext('2d', { willReadFrequently: true })!;
  canvas.clearRect(0, 0, size, size);
  new LeafPainter(canvas, size / 2).paintAll();
  const pixels = canvas.getImageData(0, 0, size, size).data;
  fillEmptyPixels(pixels);
  return texture(size, size, new Uint8Array(pixels.buffer), { filter: 'mip' });
}
