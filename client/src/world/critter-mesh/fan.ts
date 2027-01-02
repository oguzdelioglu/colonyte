// A wing that spreads like a fan around its root, as butterflies and moths have them.
import { lerp } from '../../../../shared/rng.ts';
import type { Paint, Point } from './types.ts';

export interface Fan {
  root: Point;
  /** angles of the front edge and of the back one, from straight ahead (radians) */
  from: number;
  to: number;
  /** how far the wing reaches, from the front edge (0) to the back one (1) */
  reach: (across: number) => number;
  /** the pattern, from the root (0) to the outer edge (1) and from the front edge (0) to the back one (1) */
  paint: (u: number, v: number, isTop: boolean) => Paint;
}

const ROWS = 15;
const COLUMNS = 15;
/** The wing is a little vaulted: so high in its middle, and so long that it is highest there. */
const VAULT = { height: 0.12, length: 2.5 } as const;

/** side: 1 for the right wing, -1 for the left one. */
export function fanRows({ root, from, to, reach }: Fan, side: number): Point[][] {
  return Array.from({ length: ROWS + 1 }, (_, row) =>
    Array.from({ length: COLUMNS + 1 }, (_unused, column): Point => {
      const across = column / COLUMNS;
      const angle = lerp(from, to, across);
      const out = (row / ROWS) * reach(across);
      const rise = VAULT.height * Math.sin(Math.PI * Math.min(1, out / VAULT.length));
      return [root[0] + Math.cos(angle) * out, root[1] + rise, side * (root[2] + Math.sin(angle) * out)];
    }),
  );
}
