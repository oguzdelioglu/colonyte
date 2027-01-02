// Flowers with nectar: the world gives the positions, meshes the shape, and a small texture the state (nectar, pollen,
// season).
import { clamp } from '../../../shared/rng.ts';
import { bloomAt } from '../../../shared/seasons.ts';
import { PETAL_HINGE } from '../../../shared/world/sunflower.ts';
import { FLOWERS, Species, type World } from '../../../shared/world.ts';
import { drawMesh, gl, type Mesh, mesh, Program, texture, type UniVal, updateTexture } from '../engine/gl.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import { createInstanceBuffer } from './common/instances.ts';
import { swayAt } from './common.ts';
import { flowerMesh } from './flower-mesh.ts';
import { FLOWER_FRAGMENT, FLOWER_VERTEX, HEAD_SWAY } from './flowers/shader.ts';

/** Seconds between two updates of the state texture. */
const SYNC_INTERVAL = 0.25;

/** Period of the shader clock in seconds. */
const CLOCK_PERIOD = 3600;

/** Seasons between the first and the last flower of a species to open. */
const SEASON_DEVIATION = 0.08;

/** Farther away only sunflowers are drawn. */
const VIEW_DISTANCE = 1700;

/** Radius on the screen in pixels: below the first value a flower is not drawn, below the others it gets a simpler mesh. */
const SMALLEST_RADIUS = 0.9;
const MIDDLE_DETAIL_RADIUS = 8;
const FULL_DETAIL_RADIUS = 34;
const FULL_DETAIL_RADIUS_SUNFLOWER = 90;

/** Mesh of one species in one level of detail, with the flowers that use it in this frame. */
interface DetailLevel {
  mesh: Mesh;
  ids: Int32Array;
  count: number;
  buffer: WebGLBuffer;
}

function createDetailLevel(species: number, level: number, flowerCount: number): DetailLevel {
  const shape = flowerMesh(species, level);
  const buffer = createInstanceBuffer(flowerCount * 4);
  return {
    buffer,
    count: 0,
    ids: new Int32Array(flowerCount),
    mesh: mesh(
      {
        0: { data: shape.pos, size: 3 },
        1: { data: shape.normals, size: 4, norm: true },
        2: { data: shape.colors, size: 4, norm: true },
        3: { data: shape.parameters, size: 4 },
        7: { data: buffer, size: 1, type: gl.INT, int: true, div: 1 },
      },
      shape.indices,
    ),
  };
}

/** Radius in the mesh where the petals are attached, as a share of the radius of the flower. */
function petalRoot(species: number): number {
  if (species === Species.sunflower) return PETAL_HINGE;
  return species === Species.daisy ? FLOWERS[species]!.domeRadius * 0.8 : 0;
}

export class Flowers {
  private readonly program = new Program('flower', FLOWER_VERTEX, FLOWER_FRAGMENT);
  private readonly depthProgram = new Program('flower-depth', FLOWER_VERTEX, 'void main(){}', '#define DEPTH\n');
  private readonly placeTexture: WebGLTexture;
  private readonly stateTexture: WebGLTexture;
  /** nectar, pollen and bloom of every flower, 4 bytes each */
  private readonly state: Uint8Array;
  /** by species, then by level of detail (0 is the finest) */
  private readonly levels: DetailLevel[][] = [];
  private readonly world: World;
  /** size of a pixel at distance 1 */
  private pixelSize = 0.001;
  private untilSync = 0;
  /** true when the flower bytes have changed */
  dirty = true;
  private season = -9;
  quality: Quality;

  constructor(world: World, q: Quality) {
    this.world = world;
    this.quality = q;
    const flowerCount = world.flowers.length;
    const places = new Float32Array(flowerCount * 12);
    const speciesCounts: number[] = [];
    this.state = new Uint8Array(flowerCount * 4);
    world.flowers.forEach((f, i) => {
      places.set([f.rootX, f.rootY, f.rootZ, f.species, f.x, f.y, f.z, f.radius, f.nx, f.ny, f.nz, f.seed], i * 12);
      this.state[i * 4] = 255;
      this.state[i * 4 + 1] = 255;
      speciesCounts[f.species] = (speciesCounts[f.species] ?? 0) + 1;
    });
    this.placeTexture = texture(3, flowerCount, places, { fmt: gl.RGBA32F, filter: 'nearest' });
    this.stateTexture = texture(1, flowerCount, this.state, { filter: 'nearest' });
    for (let species = 0; species < FLOWERS.length; species++) {
      const count = speciesCounts[species] ?? 0;
      this.levels.push([0, 1, 2].map((level) => createDetailLevel(species, level, count)));
    }
  }

  /** bytes: one per flower from the server, nectar in the lower 4 bits and pollen in the upper 4. */
  sync(bytes: Uint8Array | null, season: number, dt: number) {
    this.untilSync -= dt;
    if (this.untilSync > 0 || (!this.dirty && Math.abs(season - this.season) < 0.004)) return;
    this.untilSync = SYNC_INTERVAL;
    this.dirty = false;
    this.season = season;
    const state = this.state;
    for (const flower of this.world.flowers) {
      const offset = flower.id * 4;
      const byte = bytes?.[flower.id] ?? 255;
      // every flower is a little ahead of the season or behind it, but the sunflowers are solid and keep in step
      const deviation = flower.species === Species.sunflower ? 0 : (flower.seed - 0.5) * SEASON_DEVIATION;
      const ownSeason = clamp(season + deviation, 0, 3.999);
      state[offset] = (byte & 15) * 17;
      state[offset + 1] = (byte >> 4) * 17;
      state[offset + 2] = Math.round(255 * bloomAt(FLOWERS[flower.species]!.bloom, ownSeason));
    }
    updateTexture(this.stateTexture, 0, 0, 1, this.world.flowers.length, state, gl.RGBA8);
  }

  /** Writes to `out` how far the wind moves a flower sideways (x, z). The bees on it move together with it. */
  sway(id: number, time: number, wind: ArrayLike<number>, out: number[]) {
    const flower = this.world.flowers[id];
    if (!flower) {
      out[0] = 0;
      out[1] = 0;
      return;
    }
    const strength = FLOWERS[flower.species]!.sway * (flower.y - flower.rootY) * HEAD_SWAY;
    swayAt(flower.rootX, flower.rootZ, time % CLOCK_PERIOD, wind[0]!, wind[2]!, out);
    out[0]! *= strength;
    out[1]! *= strength;
  }

  /** Finds the visible flowers and sorts them into the levels of detail. screenHeight: in pixels. */
  select(cam: Camera, screenHeight: number) {
    const pixelsPerUnit = screenHeight / (2 * Math.tan(cam.fov / 2));
    // on weak devices only the flower under the bee gets the detailed mesh
    const detailFactor = this.quality.heroLod > 1 ? 1.7 : 1;
    this.pixelSize = 1 / pixelsPerUnit;
    for (const levels of this.levels) for (const level of levels) level.count = 0;
    const eye = cam.pos;
    for (const flower of this.world.flowers) {
      const x = flower.x - eye.x;
      const y = flower.y - eye.y;
      const z = flower.z - eye.z;
      const distance = Math.sqrt(x * x + y * y + z * z);
      const isSunflower = flower.species === Species.sunflower;
      if (distance > VIEW_DISTANCE && !isSunflower) continue;
      if ((flower.radius * pixelsPerUnit) / distance < SMALLEST_RADIUS) continue;
      const height = flower.y - flower.rootY;
      const radius = height * 0.62 + flower.radius * (flower.species === Species.lavender ? 6 : 1.2);
      if (!cam.sees(x, y - height * 0.5, z, radius) && distance > 40) continue;
      const pixels = (flower.radius * pixelsPerUnit) / Math.max(distance, 0.5);
      const fullDetailFrom = (isSunflower ? FULL_DETAIL_RADIUS_SUNFLOWER : FULL_DETAIL_RADIUS) * detailFactor;
      let detail = 2;
      if (pixels > fullDetailFrom) detail = 0;
      else if (pixels > MIDDLE_DETAIL_RADIUS) detail = 1;
      const level = this.levels[flower.species]![detail]!;
      level.ids[level.count] = flower.id;
      level.count++;
    }
    this.uploadSelection();
  }

  private uploadSelection() {
    for (const levels of this.levels)
      for (const level of levels) {
        if (!level.count) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, level.buffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, level.ids, 0, level.count);
      }
  }

  /** Draws the levels of detail up to `lastLevel`, for one species or (-1) for all. */
  private drawLevels(program: Program, lastLevel: number, onlySpecies = -1) {
    this.levels.forEach((levels, species) => {
      if (onlySpecies >= 0 && species !== onlySpecies) return;
      const isSunflower = species === Species.sunflower ? 1 : 0;
      const isLavender = species === Species.lavender ? 1 : 0;
      levels.forEach((level, detail) => {
        if (!level.count || detail > lastLevel) return;
        program.set({ uSp: [FLOWERS[species]!.sway, isSunflower, isLavender, petalRoot(species)] });
        drawMesh(level.mesh, level.count);
      });
    });
  }

  /** focus: vector from the camera to the bee and its size; leaves in between dissolve. night: 0 day … 1 night. */
  draw(u: Record<string, UniVal>, focus: number[], night: number) {
    gl.disable(gl.CULL_FACE);
    this.program.set({
      ...u,
      uFocus: focus,
      uFl: this.placeTexture,
      uFs: this.stateTexture,
      uPx: this.pixelSize,
      uNight: night,
    });
    this.drawLevels(this.program, 2);
  }

  /** The farther a shadow cascade reaches, the simpler the flowers in it; the last one has sunflowers only. */
  shadow(light: ArrayLike<number>, cascade: number, u: Record<string, UniVal>) {
    gl.disable(gl.CULL_FACE);
    this.depthProgram.set({
      uFl: this.placeTexture,
      uFs: this.stateTexture,
      uPx: this.pixelSize,
      uLight: light,
      uNoise: u.uNoise,
      uSea: u.uSea,
      uHeight: u.uHeight,
      uBiome: u.uBiome,
    });
    if (cascade === 2) this.drawLevels(this.depthProgram, 2, Species.sunflower);
    else this.drawLevels(this.depthProgram, cascade === 0 ? 0 : 1);
  }
}
