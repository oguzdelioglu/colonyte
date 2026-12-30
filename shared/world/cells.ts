// Where the cells of the comb are. Side = comb × 2, plus 1 for the side that faces +x.
import { CELLS_PER_SIDE, COMB, COMB_BOTTOM, HIVE } from './landmarks.ts';

/** Column in the middle of a row. */
const MIDDLE_COLUMN = 29.5;
/** Every other row is shifted by half a cell. */
const rowShift = (row: number) => (row & 1 ? 0.25 : -0.25);

/** Position of a cell. out: [x, y, z, direction the opening faces on the x axis (1 or -1)]. */
export function cellPosition(hiveY: number, id: number, out: number[]): number[] {
  const side = Math.floor(id / CELLS_PER_SIDE);
  const indexOnSide = id % CELLS_PER_SIDE;
  const row = Math.floor(indexOnSide / COMB.cols);
  const column = indexOnSide % COMB.cols;
  const facing = side & 1 ? 1 : -1;
  out[0] = HIVE.x + ((side >> 1) - 1) * COMB.gap + facing * COMB.halfT;
  out[1] = hiveY + COMB_BOTTOM + (row + 0.5) * COMB.row;
  out[2] = HIVE.z + (column - MIDDLE_COLUMN + rowShift(row)) * COMB.cell;
  out[3] = facing;
  return out;
}

/** The cell nearest to a point on a comb, or -1. nx: normal of the surface at that point. */
export function nearestCell(hiveY: number, comb: number, nx: number, y: number, z: number): number {
  // The narrow edges of a comb have no cells.
  if (Math.abs(nx) < 0.5) return -1;
  const side = comb * 2 + (nx > 0 ? 1 : 0);
  const rowPosition = (y - hiveY - COMB_BOTTOM) / COMB.row - 0.5;
  const columnPosition = (z - HIVE.z) / COMB.cell + MIDDLE_COLUMN;
  let nearest = -1;
  let nearestDistance = 9;
  for (let row = Math.floor(rowPosition); row <= Math.floor(rowPosition) + 1; row++) {
    if (row < 0 || row >= COMB.rows) continue;
    const shift = rowShift(row);
    const column = Math.round(columnPosition - shift);
    if (column < 0 || column >= COMB.cols) continue;
    const dz = (columnPosition - shift - column) * COMB.cell;
    const dy = (rowPosition - row) * COMB.row;
    const distance = dz * dz + dy * dy;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = side * CELLS_PER_SIDE + row * COMB.cols + column;
    }
  }
  return nearest;
}
