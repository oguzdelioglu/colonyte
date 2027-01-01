// The flower that a player can wear on the head. All bees share its mesh, but each one can wear another flower: so the
// vertices only know their petal and their place on it, and shaders/worn-flower.ts gives them their shape.
import { Geo } from '../../engine/geo.ts';
import { V3 } from '../../engine/math.ts';
import type { Builder } from '../builder.ts';
import { MAX_PETALS } from '../looks.ts';
import { BONE, FLOWER_MATERIAL } from '../rig.ts';
import type { Point } from './shape.ts';

interface FlowerPlace {
  /** where the stem comes out of the head, and the direction in which the flower looks, in body space */
  foot: Point;
  axis: Point;
  size: number;
}

/** What a vertex belongs to, as in the shader. */
const PART = { petal: 0, stem: 0.5, heart: 1 } as const;
/** The number of a petal is stored as a share of this. */
const PETAL_SCALE = 16;

/** Visible length of the stem, as a share of the size. The rest of it is in the fur. */
const STEM = 0.45;
/** Rough, not varnished, without relief. */
const PETAL_SURFACE = [0.62, 0, 0.3, 0.85, 0, 0];

export function addWornFlower(B: Builder, { foot, axis, size }: FlowerPlace) {
  const up = new V3(...axis).normalize();
  const middle = new V3(...foot).addScaled(up, STEM * size);
  const positions: number[] = [];
  const normals: number[] = [];
  const uv: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];

  /** A grid over one part: `along` goes from 0 to 1, `across` from `first` to 1. */
  const addGrid = (part: number, petal: number, rows: number, columns: number, first: number) => {
    const start = positions.length / 3;
    for (let row = 0; row <= rows; row++)
      for (let column = 0; column <= columns; column++) {
        positions.push(middle.x, middle.y, middle.z);
        normals.push(up.x, up.y, up.z);
        uv.push(row / rows, first + ((1 - first) * column) / columns);
        colors.push(petal / PETAL_SCALE, part, size);
      }
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const a = start + row * (columns + 1) + column;
        const b = a + columns + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
  };

  const { seg } = B;
  // an even number of columns: the tip of a petal and the points of the crown lie on the middle one
  const columns = 2 * seg(7, 1);
  for (let petal = 0; petal < MAX_PETALS; petal++) addGrid(PART.petal, petal, seg(18, 3), columns, -1);
  addGrid(PART.stem, 0, seg(6, 2), seg(12, 5), 0);
  addGrid(PART.heart, 0, seg(8, 2), seg(24, 8), 0);

  const geo = new Geo(positions, uv, index, normals);
  geo.colors.set(colors);
  B.materials[FLOWER_MATERIAL] = PETAL_SURFACE;
  B.add(geo, FLOWER_MATERIAL, BONE.head, new V3(), true);
}
