// Mesh of the combs: one thin box per comb. The fragment shader cuts the cells into its two large faces.
import { COMB, COMB_BOTTOM, HIVE, type World } from '../../../../shared/world.ts';
import { type Mesh, mesh } from '../../engine/gl.ts';

const COMB_HEIGHT = COMB.rows * COMB.row;

/** Size of the narrow edges in the coordinates of the wax texture. */
const EDGE_WIDTH = COMB.halfT * 2;
const EDGE_LENGTH = COMB.halfZ * 2;

type Point = [number, number, number];
/** Position on the comb (along z and up), number of the face or comb, 1 on an edge. */
type CombCoordinate = [number, number, number, number];
type Four<T> = [T, T, T, T];

/** Collects the quads of all combs. */
class QuadList {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly coordinates: number[] = [];
  readonly indexes: number[] = [];

  add(corners: Four<Point>, normal: Point, coordinates: Four<CombCoordinate>) {
    const first = this.positions.length / 3;
    corners.forEach((corner, i) => {
      this.positions.push(...corner);
      this.normals.push(...normal);
      this.coordinates.push(...coordinates[i]!);
    });
    this.indexes.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
}

/** The two faces with cells, at -x and +x. */
function addFaces(quads: QuadList, comb: number, centerX: number, bottom: number) {
  const top = bottom + COMB_HEIGHT;
  const halfZ = COMB.halfZ;
  const z0 = HIVE.z - halfZ;
  const z1 = HIVE.z + halfZ;
  for (const side of [-1, 1]) {
    const x = centerX + side * COMB.halfT;
    const face = comb * 2 + (side > 0 ? 1 : 0);
    quads.add(
      [
        [x, bottom, z0],
        [x, bottom, z1],
        [x, top, z1],
        [x, top, z0],
      ],
      [side, 0, 0],
      [
        [-halfZ, 0, face, 0],
        [halfZ, 0, face, 0],
        [halfZ, COMB_HEIGHT, face, 0],
        [-halfZ, COMB_HEIGHT, face, 0],
      ],
    );
  }
}

/** The narrow edges at -z and +z. */
function addSideEdges(quads: QuadList, comb: number, centerX: number, bottom: number) {
  const top = bottom + COMB_HEIGHT;
  const x0 = centerX - COMB.halfT;
  const x1 = centerX + COMB.halfT;
  for (const side of [-1, 1]) {
    const z = HIVE.z + side * COMB.halfZ;
    quads.add(
      [
        [x0, bottom, z],
        [x1, bottom, z],
        [x1, top, z],
        [x0, top, z],
      ],
      [0, 0, side],
      [
        [0, 0, comb, 1],
        [EDGE_WIDTH, 0, comb, 1],
        [EDGE_WIDTH, COMB_HEIGHT, comb, 1],
        [0, COMB_HEIGHT, comb, 1],
      ],
    );
  }
}

function addBottomEdge(quads: QuadList, comb: number, centerX: number, bottom: number) {
  const x0 = centerX - COMB.halfT;
  const x1 = centerX + COMB.halfT;
  const z0 = HIVE.z - COMB.halfZ;
  const z1 = HIVE.z + COMB.halfZ;
  quads.add(
    [
      [x0, bottom, z0],
      [x1, bottom, z0],
      [x1, bottom, z1],
      [x0, bottom, z1],
    ],
    [0, -1, 0],
    [
      [0, 0, comb, 1],
      [EDGE_WIDTH, 0, comb, 1],
      [EDGE_WIDTH, EDGE_LENGTH, comb, 1],
      [0, EDGE_LENGTH, comb, 1],
    ],
  );
}

export function combMesh(world: World): Mesh {
  const quads = new QuadList();
  const bottom = world.hiveY + COMB_BOTTOM;
  for (let comb = 0; comb < COMB.count; comb++) {
    const centerX = HIVE.x + (comb - 1) * COMB.gap;
    addFaces(quads, comb, centerX, bottom);
    addSideEdges(quads, comb, centerX, bottom);
    addBottomEdge(quads, comb, centerX, bottom);
  }
  return mesh(
    {
      0: { data: new Float32Array(quads.positions), size: 3 },
      1: { data: new Float32Array(quads.normals), size: 3 },
      2: { data: new Float32Array(quads.coordinates), size: 4 },
    },
    quads.indexes,
  );
}
