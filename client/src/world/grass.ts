// Grass and clover. The vertex shader places the plants; the CPU only selects the visible tiles. With the distance the
// number of blades falls steadily and the remaining ones get wider, so that no change of detail is visible.
import { drawMesh, gl, Program, type UniVal } from '../engine/gl.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import {
  BLADE_FRAGMENT,
  BLADE_VERTEX,
  CLOVER_FRAGMENT,
  CLOVER_VERTEX,
  type Glade,
  MAX_GLADES,
  TILE_SIZE,
} from './grass/shader.ts';
import {
  addTile,
  addTileByDistance,
  bladePlant,
  cloverPlant,
  createTileLevel,
  MAX_TILES,
  type TileLevel,
} from './grass/tiles.ts';

/** Blades per tile near the camera at full quality. */
const BLADES_PER_TILE = 1100;

/** Up to this distance the grass has its full density. */
const FULL_DENSITY_DISTANCE = 15;

/** Range of the grass at full quality. */
const GRASS_RANGE = 950;

/** Clover plants per tile at full quality, and how far they are visible. */
const CLOVERS_PER_TILE = 150;
const CLOVER_FULL_DENSITY_DISTANCE = 16;
const CLOVER_RANGE = 120;

/** Tiles are tested in square blocks first. */
const TILES_PER_BLOCK = 4;
const BLOCK_SIZE = TILE_SIZE * TILES_PER_BLOCK;

/** Beyond this distance whole blocks go to the farthest level of detail. */
const WHOLE_BLOCK_DISTANCE = 420;

export class Grass {
  private readonly bladeProgram = new Program('grass', BLADE_VERTEX, BLADE_FRAGMENT);
  private readonly depthProgram = new Program('grass-depth', BLADE_VERTEX, 'void main(){}', '#define DEPTH\n');
  private readonly cloverProgram = new Program('clover', CLOVER_VERTEX, CLOVER_FRAGMENT);
  private readonly bladeLevels: TileLevel[];
  private readonly cloverLevels: TileLevel[];
  private readonly allLevels: TileLevel[];
  private readonly bladesPerTile: number;
  private readonly range: number;
  /** uG in the shader: blades per tile, distance of full density, range, altitude squared */
  private density = [0, 0, 0, 0];
  /** bee relative to the camera, radius in which it pushes blades aside */
  private bee = [0, 0, 0, 0];
  /** bee relative to the camera, half width of the line of sight that stays clear */
  private focus = [0, 0, 0, 0];
  /** Short grass around small animals: position relative to the camera and radius of each, and their strengths. */
  private readonly glades = new Float32Array(MAX_GLADES * 4);
  private readonly gladeStrengths = new Float32Array(MAX_GLADES);
  private visible = false;

  constructor(q: Quality) {
    this.bladesPerTile = Math.round(BLADES_PER_TILE * q.grass);
    this.range = GRASS_RANGE * q.grassDist;
    this.bladeLevels = [
      createTileLevel(bladePlant(5), this.bladesPerTile, 26),
      createTileLevel(bladePlant(4), this.bladesAt(26), 48),
      createTileLevel(bladePlant(3), this.bladesAt(48), 95),
      createTileLevel(bladePlant(2), this.bladesAt(95), 185),
      createTileLevel(bladePlant(1), this.bladesAt(185), WHOLE_BLOCK_DISTANCE),
      createTileLevel(bladePlant(1), this.bladesAt(WHOLE_BLOCK_DISTANCE), 1e9),
    ];
    const clover = cloverPlant();
    const cloversPerTile = Math.round(CLOVERS_PER_TILE * Math.max(0.35, q.grass));
    this.cloverLevels = [
      createTileLevel(clover, cloversPerTile, 30),
      createTileLevel(clover, Math.ceil(cloversPerTile * 0.52) + 1, 62),
      createTileLevel(clover, Math.ceil(cloversPerTile * 0.26) + 1, CLOVER_RANGE),
    ];
    this.allLevels = [...this.bladeLevels, ...this.cloverLevels];
  }

  /** Blades per tile that the shader still shows at a distance. */
  private bladesAt(distance: number): number {
    return Math.max(4, Math.ceil(this.bladesPerTile * Math.min(1, FULL_DENSITY_DISTANCE / distance)) + 1);
  }

  /**
   * Sorts the visible tiles into the levels of detail.
   * ground: height below the camera; bee: relative to the camera; push: radius in which the bee pushes blades aside;
   * wide: half width of the line of sight that stays clear; glades: places with short grass.
   */
  select(
    cam: Camera,
    ground: number,
    bee: [number, number, number],
    push: number,
    wide: number,
    glades: readonly Glade[],
  ) {
    this.placeGlades(cam, glades);
    const altitude = Math.max(0, cam.pos.y - ground);
    const altitudeSquared = altitude * altitude;
    this.density = [this.bladesPerTile, FULL_DENSITY_DISTANCE, this.range, altitudeSquared];
    this.bee = [...bee, push];
    this.focus = [...bee, wide];
    for (const level of this.allLevels) level.tileCount = 0;
    this.visible = altitude < this.range;
    if (!this.visible) return;
    const reach = Math.sqrt(this.range * this.range - altitudeSquared);
    const firstColumn = Math.floor((cam.pos.x - reach) / BLOCK_SIZE);
    const lastColumn = Math.floor((cam.pos.x + reach) / BLOCK_SIZE);
    const firstRow = Math.floor((cam.pos.z - reach) / BLOCK_SIZE);
    const lastRow = Math.floor((cam.pos.z + reach) / BLOCK_SIZE);
    for (let row = firstRow; row <= lastRow; row++)
      for (let column = firstColumn; column <= lastColumn; column++)
        this.selectBlock(cam, ground, altitudeSquared, column, row);
    this.uploadTiles();
  }

  private placeGlades({ pos }: Camera, glades: readonly Glade[]) {
    this.gladeStrengths.fill(0);
    glades.forEach(({ x, y, z, radius, strength }, index) => {
      this.glades.set([x - pos.x, y - pos.y, z - pos.z, radius], index * 4);
      this.gladeStrengths[index] = strength;
    });
  }

  private selectBlock(cam: Camera, ground: number, altitudeSquared: number, column: number, row: number) {
    const x = (column + 0.5) * BLOCK_SIZE - cam.pos.x;
    const z = (row + 0.5) * BLOCK_SIZE - cam.pos.z;
    const distance = distanceToSquare(x, z, BLOCK_SIZE, altitudeSquared);
    if (distance > this.range) return;
    if (!cam.sees(x, ground - cam.pos.y + 6, z, 62 + distance * 0.16)) return;
    if (distance > WHOLE_BLOCK_DISTANCE) {
      this.addWholeBlock(column, row);
      return;
    }
    const firstTileColumn = column * TILES_PER_BLOCK;
    const firstTileRow = row * TILES_PER_BLOCK;
    for (let tileRow = firstTileRow; tileRow < firstTileRow + TILES_PER_BLOCK; tileRow++)
      for (let tileColumn = firstTileColumn; tileColumn < firstTileColumn + TILES_PER_BLOCK; tileColumn++)
        this.selectTile(cam, ground, altitudeSquared, tileColumn * TILE_SIZE, tileRow * TILE_SIZE);
  }

  private addWholeBlock(column: number, row: number) {
    const farthest = this.bladeLevels[this.bladeLevels.length - 1]!;
    for (let tile = 0; tile < TILES_PER_BLOCK * TILES_PER_BLOCK && farthest.tileCount < MAX_TILES; tile++) {
      const tileColumn = column * TILES_PER_BLOCK + (tile & 3);
      const tileRow = row * TILES_PER_BLOCK + (tile >> 2);
      addTile(farthest, tileColumn * TILE_SIZE, tileRow * TILE_SIZE);
    }
  }

  private selectTile(cam: Camera, ground: number, altitudeSquared: number, cornerX: number, cornerZ: number) {
    const x = cornerX + TILE_SIZE / 2 - cam.pos.x;
    const z = cornerZ + TILE_SIZE / 2 - cam.pos.z;
    const distance = distanceToSquare(x, z, TILE_SIZE, altitudeSquared);
    if (distance > this.range) return;
    const slack = 6 + distance * 0.16;
    if (!cam.sees(x, ground - cam.pos.y + 6, z, 14 + slack)) return;
    addTileByDistance(this.bladeLevels, distance, cornerX, cornerZ);
    if (distance < CLOVER_RANGE) addTileByDistance(this.cloverLevels, distance, cornerX, cornerZ);
  }

  private uploadTiles() {
    for (const level of this.allLevels) {
      if (!level.tileCount) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, level.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, level.corners, 0, level.tileCount * 2);
    }
  }

  draw(u: Record<string, UniVal>) {
    if (!this.visible) return;
    gl.disable(gl.CULL_FACE);
    const glades = { uGlade: this.glades, uGladeOn: this.gladeStrengths };
    this.bladeProgram.set({ ...u, ...glades, uG: this.density, uBee: this.bee, uFocus: this.focus });
    drawLevels(this.bladeProgram, this.bladeLevels, this.bladeLevels.length);
    const cloversPerTile = this.cloverLevels[0]!.plantsPerTile;
    this.cloverProgram.set({
      ...u,
      ...glades,
      uG: [cloversPerTile, CLOVER_FULL_DENSITY_DISTANCE, CLOVER_RANGE, this.density[3]!],
      uBee: this.bee,
      uFocus: this.focus,
    });
    drawLevels(this.cloverProgram, this.cloverLevels, this.cloverLevels.length);
  }

  /** Only the blades near the camera cast shadows, in the first two cascades. */
  shadow(light: ArrayLike<number>, cascade: number, u: Record<string, UniVal>) {
    if (!this.visible || cascade > 1) return;
    gl.disable(gl.CULL_FACE);
    this.depthProgram.set({
      uNoise: u.uNoise,
      uHeight: u.uHeight,
      uBiome: u.uBiome,
      uSea: u.uSea,
      uG: this.density,
      uBee: this.bee,
      uFocus: this.focus,
      uGlade: this.glades,
      uGladeOn: this.gladeStrengths,
      uLight: light,
    });
    drawLevels(this.depthProgram, this.bladeLevels, cascade ? 2 : 1);
  }
}

/** Distance from the camera to a square on the ground; x and z: its centre relative to the camera. */
function distanceToSquare(x: number, z: number, size: number, altitudeSquared: number): number {
  const dx = Math.max(0, Math.abs(x) - size / 2);
  const dz = Math.max(0, Math.abs(z) - size / 2);
  return Math.sqrt(dx * dx + dz * dz + altitudeSquared);
}

/** Draws the first `levelCount` levels of detail. */
function drawLevels(program: Program, levels: TileLevel[], levelCount: number) {
  for (let i = 0; i < levelCount; i++) {
    const level = levels[i]!;
    if (!level.tileCount) continue;
    program.set({ uK: level.plantsPerTile });
    drawMesh(level.mesh, level.tileCount * level.plantsPerTile);
  }
}
