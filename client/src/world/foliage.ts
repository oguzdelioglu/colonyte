// Leaves as textured cards: crowns of the trees, pine needles and the ivy on the trunks.
import type { World } from '../../../shared/world.ts';
import { drawMesh, gl, type Mesh, mesh, Program, type UniVal } from '../engine/gl.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import { createInstanceBuffer } from './common/instances.ts';
import { leafAtlas } from './foliage/leaf-atlas.ts';
import { CARD_FLOATS, type CardGroup, LeafCards } from './foliage/placement.ts';
import { LEAF_DEPTH_FRAGMENT, LEAF_FRAGMENT, LEAF_VERTEX } from './foliage/shader.ts';

export { leafAtlas } from './foliage/leaf-atlas.ts';
export { ATLAS_CELL } from './foliage/shader.ts';

/** Crowns outside of the picture are kept up to this distance, because their shadows may be visible. */
const SHADOW_DISTANCE = 500;

/** Bytes per card in the instance buffer. */
const CARD_BYTES = CARD_FLOATS * 4;

/** Share of the leaf cards that is drawn at each quality. */
function cardDensity(q: Quality): number {
  if (q.heroLod > 1) return 0.45;
  return q.name === 'mid' ? 0.7 : 1;
}

/** One square card; everything else comes from the instance buffer. */
function cardMesh(buffer: WebGLBuffer): Mesh {
  const instance = { data: buffer, size: 4, stride: CARD_BYTES, div: 1, type: gl.FLOAT };
  return mesh(
    {
      0: { data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), size: 2 },
      1: { ...instance, offset: 0 },
      2: { ...instance, offset: 16 },
      3: { ...instance, offset: 32 },
    },
    [0, 1, 2, 1, 3, 2],
  );
}

export class Foliage {
  private readonly program = new Program('leaf', LEAF_VERTEX, LEAF_FRAGMENT);
  private readonly depthProgram = new Program('leaf-depth', LEAF_VERTEX, LEAF_DEPTH_FRAGMENT, '#define DEPTH\n');
  atlas: WebGLTexture;
  private readonly groups: CardGroup[];
  private readonly allCards: Float32Array;
  /** cards of the visible groups, without gaps */
  private readonly visibleCards: Float32Array;
  private visibleCount = 0;
  private readonly buffer: WebGLBuffer;
  private readonly mesh: Mesh;
  /** share of fallen leaves, 0..1 */
  fall = 0;
  /** axes of the cards in the shadow pass, across the direction of the light */
  private side = [1, 0, 0];
  private top = [0, 1, 0];

  constructor(world: World, q: Quality) {
    this.atlas = leafAtlas(q.heroLod > 1 ? 512 : 1024);
    const cards = new LeafCards(world, cardDensity(q));
    this.groups = cards.groups;
    this.allCards = new Float32Array(cards.data);
    this.visibleCards = new Float32Array(cards.data.length);
    this.buffer = createInstanceBuffer(this.allCards.byteLength);
    this.mesh = cardMesh(this.buffer);
  }

  /** Collects the crowns that are visible or close enough to cast a visible shadow. sun: direction of the light. */
  select(cam: Camera, sun: { x: number; y: number; z: number }) {
    let count = 0;
    for (const group of this.groups) {
      const x = group.x - cam.pos.x;
      const y = group.y - cam.pos.y;
      const z = group.z - cam.pos.z;
      if (!cam.sees(x, y, z, group.radius) && Math.hypot(x, z) > group.radius + SHADOW_DISTANCE) continue;
      const start = group.firstCard * CARD_FLOATS;
      const end = (group.firstCard + group.cardCount) * CARD_FLOATS;
      this.visibleCards.set(this.allCards.subarray(start, end), count * CARD_FLOATS);
      count += group.cardCount;
    }
    this.visibleCount = count;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.visibleCards, 0, count * CARD_FLOATS);
    this.turnToLight(sun);
  }

  private turnToLight(sun: { x: number; y: number; z: number }) {
    const horizontal = Math.hypot(sun.x, sun.z) || 1;
    const side = [-sun.z / horizontal, 0, sun.x / horizontal];
    this.side = side;
    this.top = [
      sun.y * side[2]! - sun.z * side[1]!,
      sun.z * side[0]! - sun.x * side[2]!,
      sun.x * side[1]! - sun.y * side[0]!,
    ];
  }

  /** focus: vector from the camera to the bee and its size; leaves in between dissolve. */
  draw(u: Record<string, UniVal>, focus: number[]) {
    if (!this.visibleCount) return;
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    this.program.set({ ...u, uFocus: focus, uLeaf: this.atlas, uFall: this.fall });
    drawMesh(this.mesh, this.visibleCount);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }

  /** The nearest cascade has no shadows of leaves. */
  shadow(light: ArrayLike<number>, cascade: number, u: Record<string, UniVal>) {
    if (!this.visibleCount || !cascade) return;
    gl.disable(gl.CULL_FACE);
    this.depthProgram.set({
      uLeaf: this.atlas,
      uFall: this.fall,
      uLight: light,
      uSide: this.side,
      uTop: this.top,
      uNoise: u.uNoise,
      uHeight: u.uHeight,
      uBiome: u.uBiome,
      uSea: u.uSea,
    });
    drawMesh(this.mesh, this.visibleCount);
  }
}
