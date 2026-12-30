// Map of the ground cover: which places have grass, bare soil, litter or sand.
import { clamp, smooth } from '../../../../shared/rng.ts';
import { GARDEN, HIVE, HM_HALF, NEST, POND, Surf, type World } from '../../../../shared/world.ts';

/** Side of the map in cells. */
export const BIO = 512;

/** World units per cell. */
const CELL_SIZE = (HM_HALF * 2) / BIO;

/** Channels of the map. */
const Channel = { grass: 0, soil: 1, litter: 2, sand: 3 } as const;
type Channel = (typeof Channel)[keyof typeof Channel];

/** Cover of one place, each value 0..1. */
interface Cover {
  /** length of the grass */
  grass: number;
  soil: number;
  /** litter under trees */
  forest: number;
  /** sand and mud */
  sand: number;
}

/** World coordinate of the centre of a cell. */
const cellCenter = (index: number) => (index + 0.5) * CELL_SIZE - HM_HALF;

/** The forest in the corner of the world and the oak of the hive. */
function coverForest(cover: Cover, x: number, z: number) {
  cover.forest = smooth(1500, 2300, x - z) * 0.9;
  const hiveDistance = Math.hypot(x - HIVE.x, z - HIVE.z);
  cover.forest = Math.max(cover.forest, smooth(210, 90, hiveDistance) * 0.85);
  cover.soil = Math.max(cover.soil, smooth(84, 66, hiveDistance) * 0.5);
}

/** Short grass where the clover grows. */
function coverCloverMeadow(cover: Cover, x: number, z: number) {
  const distance = Math.hypot(x, z + 230);
  cover.grass = cover.grass + (0.34 - cover.grass) * smooth(480, 330, distance);
}

/** Bare soil between the rows of lavender. */
function coverLavenderField(cover: Cover, x: number, z: number) {
  const along = (x + 780) * 0.94 + (z - 280) * 0.34;
  const across = -(x + 780) * 0.34 + (z - 280) * 0.94;
  const distance = Math.hypot(along, across);
  if (distance >= 430) return;
  const row = Math.abs(((((across / 58) % 1) + 1.5) % 1) - 0.5);
  const share = smooth(430, 360, distance);
  cover.soil = Math.max(cover.soil, share * smooth(0.42, 0.24, row) * 0.85);
  cover.grass = cover.grass + (0.26 - cover.grass) * share;
}

function coverSunflowerField(cover: Cover, x: number, z: number) {
  const distance = Math.hypot(x + 240, z - 1250);
  const share = smooth(400, 300, distance);
  cover.soil = Math.max(cover.soil, share * 0.72);
  cover.grass = cover.grass + (0.3 - cover.grass) * share;
}

/** The lawn of the garden is mown. */
function coverGarden(cover: Cover, x: number, z: number) {
  const distance = Math.max(Math.abs(x - GARDEN.x), Math.abs(z - GARDEN.z));
  cover.grass = cover.grass + (0.2 - cover.grass) * smooth(330, 250, distance);
}

/** Sand on the shore of the pond, tall grass a little higher. */
function coverPond(cover: Cover, x: number, z: number, height: number) {
  if (Math.hypot(x - POND.x, z - POND.z) >= 520) return;
  cover.sand = smooth(POND.level + 9, POND.level + 1.5, height);
  cover.grass *= 1 - smooth(POND.level + 4, POND.level + 0.5, height);
  cover.grass +=
    (0.95 - cover.grass) *
    smooth(POND.level + 5, POND.level + 9, height) *
    smooth(POND.level + 24, POND.level + 12, height) *
    0.7;
}

/** Fills the whole map with the cover of the landscape. */
function paintLandscape(map: Uint8Array, world: World) {
  const cover: Cover = { grass: 0, soil: 0, forest: 0, sand: 0 };
  for (let row = 0; row < BIO; row++)
    for (let column = 0; column < BIO; column++) {
      const x = cellCenter(column);
      const z = cellCenter(row);
      cover.grass = 0.62 + 0.3 * Math.sin(x * 0.0061 + Math.sin(z * 0.004) * 2) * Math.cos(z * 0.0053 + 1);
      cover.soil = 0;
      cover.sand = 0;
      coverForest(cover, x, z);
      coverCloverMeadow(cover, x, z);
      coverLavenderField(cover, x, z);
      coverSunflowerField(cover, x, z);
      coverGarden(cover, x, z);
      coverPond(cover, x, z, world.height(x, z));
      cover.grass *= 1 - cover.forest * 0.62;
      cover.grass *= 1 - cover.soil * 0.7;
      const offset = (row * BIO + column) * 4;
      map[offset + Channel.grass] = Math.round(clamp(cover.grass) * 255);
      map[offset + Channel.soil] = Math.round(clamp(cover.soil) * 255);
      map[offset + Channel.litter] = Math.round(clamp(cover.forest) * 255);
      map[offset + Channel.sand] = Math.round(clamp(cover.sand) * 255);
    }
}

/** Blends one channel towards `value` in a circle. softness: width of the edge as a share of the radius. */
function paintCircle(
  map: Uint8Array,
  x: number,
  z: number,
  channel: Channel,
  radius: number,
  value: number,
  softness = 0.5,
) {
  const outerRadius = radius * (1 + softness);
  const firstColumn = Math.floor((x - outerRadius + HM_HALF) / CELL_SIZE);
  const lastColumn = Math.ceil((x + outerRadius + HM_HALF) / CELL_SIZE);
  const firstRow = Math.floor((z - outerRadius + HM_HALF) / CELL_SIZE);
  const lastRow = Math.ceil((z + outerRadius + HM_HALF) / CELL_SIZE);
  for (let row = Math.max(0, firstRow); row <= Math.min(BIO - 1, lastRow); row++)
    for (let column = Math.max(0, firstColumn); column <= Math.min(BIO - 1, lastColumn); column++) {
      const distance = Math.hypot(cellCenter(column) - x, cellCenter(row) - z);
      const share = smooth(outerRadius, radius * 0.7, distance);
      const offset = (row * BIO + column) * 4 + channel;
      map[offset] = Math.round(map[offset]! + (value * 255 - map[offset]!) * share);
    }
}

/** Little grass and much litter around the trunks, the nest and the stones. */
function paintObjects(map: Uint8Array, world: World) {
  for (const tree of world.trees) {
    paintCircle(map, tree.x, tree.z, Channel.litter, tree.r * 2.4, 0.9);
    paintCircle(map, tree.x, tree.z, Channel.grass, tree.r * 1.5, 0.05);
  }
  paintCircle(map, HIVE.x, HIVE.z, Channel.grass, 82, 0.02, 0.35);
  paintCircle(map, NEST.x, NEST.z, Channel.grass, 46, 0.25);
  paintCircle(map, NEST.x, NEST.z, Channel.litter, 90, 0.8);
  for (const prim of world.prims) {
    const shape = prim.draw;
    if (prim.tag !== Surf.stone || shape!.type !== 'stone') continue;
    paintCircle(map, shape!.cx, shape!.cz, Channel.grass, shape!.rx * 0.9, 0.12, 0.3);
  }
}

/** Removes the grass under the hornet log, so that no plants reach into it. */
function clearUnderNestLog(map: Uint8Array) {
  for (let row = 0; row < BIO; row++)
    for (let column = 0; column < BIO; column++) {
      const x = cellCenter(column) - NEST.x;
      const z = cellCenter(row) - NEST.z;
      if (Math.abs(x) + Math.abs(z) > 240) continue;
      const along = Math.abs(x * NEST.ax + z * NEST.az);
      const across = Math.abs(z * NEST.ax - x * NEST.az);
      const offset = (row * BIO + column) * 4 + Channel.grass;
      const share = smooth(44, 31, across) * smooth(NEST.half + 26, NEST.half + 12, along);
      map[offset] = Math.round(map[offset]! * (1 - share));
    }
}

/** The map as rgba bytes: length of the grass, bare soil, litter under the trees, sand and mud. */
export function biomeMap(world: World): Uint8Array {
  const map = new Uint8Array(BIO * BIO * 4);
  paintLandscape(map, world);
  paintObjects(map, world);
  clearUnderNestLog(map);
  return map;
}
