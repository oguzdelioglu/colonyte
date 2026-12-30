// Places the leaf cards: crowns of the oaks, pines, and ivy on the trunks.
import { clamp, hash, lerp, Rng, TAU } from '../../../../shared/rng.ts';
import {
  type Flower,
  HIVE,
  type Limb,
  oakRadius,
  Species,
  type Tree,
  treeRadius,
  type World,
} from '../../../../shared/world.ts';

/** Numbers per card in `LeafCards.data`. */
export const CARD_FLOATS = 12;

/** Cells of the leaf atlas. */
const OAK_CELL = 0;
const PINE_CELL = 1;
const IVY_CELL = 2;

/** Angle between two neighbours that spreads points evenly around a trunk, in radians. */
const GOLDEN_ANGLE = 2.399963;

/** The hive tree in `Limb.tree`. */
const HIVE_TREE = -1;

/** Cards that are shown or hidden together, with their bounding sphere. */
export interface CardGroup {
  x: number;
  y: number;
  z: number;
  radius: number;
  firstCard: number;
  cardCount: number;
}

/** Bracket fungus on the hive tree: centre and radius. */
interface Shelf {
  x: number;
  y: number;
  z: number;
  radius: number;
}

interface Card {
  x: number;
  y: number;
  z: number;
  size: number;
  normal: [number, number, number];
  seed: number;
  cell: number;
  rotation: number;
  /** 1: lies on a surface, 0: turns to the camera */
  fixed: number;
  /** light that reaches the card, 0..1 */
  occlusion: number;
}

/** Leaf cards of the whole world. density 0..1: share of the cards; the remaining ones get larger. */
export class LeafCards {
  readonly data: number[] = [];
  readonly groups: CardGroup[] = [];
  private readonly world: World;
  private readonly density: number;

  constructor(world: World, density: number) {
    this.world = world;
    this.density = density;
    this.addHiveTreeCrown();
    world.trees.forEach((tree, index) => {
      if (tree.pine) this.addPine(tree, new Rng(hash(index, 23)));
      else this.addOakCrown(tree, index);
    });
    this.addIvy();
  }

  private addGroup(x: number, y: number, z: number, radius: number, addCards: () => void) {
    const firstCard = this.data.length / CARD_FLOATS;
    addCards();
    this.groups.push({ x, y, z, radius, firstCard, cardCount: this.data.length / CARD_FLOATS - firstCard });
  }

  private addCard(card: Card) {
    const [normalX, normalY, normalZ] = card.normal;
    this.data.push(card.x, card.y, card.z, card.size, normalX, normalY, normalZ, card.seed);
    this.data.push(card.cell, card.rotation, card.fixed, card.occlusion);
  }

  private addHiveTreeCrown() {
    const y = this.world.hiveY - HIVE.chamberY + 520;
    this.addCrown(HIVE_TREE, [HIVE.x, y, HIVE.z], 340, 760, 62);
  }

  private addOakCrown(tree: Tree, index: number) {
    this.addCrown(index, [tree.x, tree.y + tree.h * 0.78, tree.z], tree.h * 0.36, 170, tree.h * 0.085);
  }

  /** Leaves around the branches of a tree. */
  private addCrown(
    treeIndex: number,
    center: [number, number, number],
    radius: number,
    fullCount: number,
    size: number,
  ) {
    const limbs = this.world.limbs.filter((limb) => limb.tree === treeIndex);
    const random = new Rng(hash(treeIndex + 3, 17));
    const [centerX, centerY, centerZ] = center;
    this.addGroup(centerX, centerY, centerZ, radius * 1.35, () => {
      const count = Math.round(fullCount * this.density);
      for (let i = 0; i < count; i++) this.addCrownCard(limbs[i % limbs.length]!, random, center, radius, size);
    });
  }

  private addCrownCard(limb: Limb, random: Rng, center: [number, number, number], radius: number, size: number) {
    // place on the branch, more often towards its end
    const t = random.next() ** 0.55 * 0.75 + 0.27;
    const pieceCount = limb.pts.length - 1;
    const piece = Math.min(limb.pts.length - 2, Math.floor(t * pieceCount));
    const fraction = t * pieceCount - piece;
    const start = limb.pts[piece]!;
    const end = limb.pts[piece + 1]!;
    const spread = size * 0.85;
    const x = lerp(start[0], end[0], fraction) + random.range(-spread, spread);
    const y = lerp(start[1], end[1], fraction) + random.range(-spread * 0.6, spread * 0.9);
    const z = lerp(start[2], end[2], fraction) + random.range(-spread, spread);
    // the normal points away from the centre of the crown, so that the crown is lit like a ball
    const outX = x - center[0];
    const outY = (y - center[1]) * 1.2 + radius * 0.25;
    const outZ = z - center[2];
    const distance = Math.hypot(outX, outY, outZ) || 1;
    this.addCard({
      x,
      y,
      z,
      size: (size * random.range(0.7, 1.2)) / Math.sqrt(this.density),
      normal: [outX / distance, outY / distance, outZ / distance],
      seed: random.next(),
      cell: OAK_CELL,
      rotation: random.range(0, TAU),
      fixed: 0,
      occlusion: 0.45 + 0.55 * clamp(distance / radius),
    });
  }

  private addPine(tree: Tree, random: Rng) {
    this.addGroup(tree.x, tree.y + tree.h * 0.62, tree.z, tree.h * 0.5, () => {
      const count = Math.round(190 * this.density);
      for (let i = 0; i < count; i++) {
        // from the lowest branch (0) to the tip (1)
        const t = (i + 0.5) / count;
        const height = tree.h * lerp(0.24, 1.0, t ** 0.92);
        const angle = i * GOLDEN_ANGLE + random.range(-0.3, 0.3);
        const width = tree.h * 0.2 * (1 - t * 0.93) ** 0.85 * random.range(0.75, 1.1);
        const distance = treeRadius(tree.r, tree.h, height) + width * 0.52;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        this.addCard({
          x: tree.x + cos * distance,
          y: tree.y + height - width * 0.16,
          z: tree.z + sin * distance,
          size: (width * 0.62) / Math.sqrt(this.density),
          normal: [cos * 0.75, 0.65, sin * 0.75],
          seed: random.next(),
          cell: PINE_CELL,
          rotation: 0,
          fixed: 0,
          occlusion: 0.55 + 0.45 * t,
        });
      }
    });
  }

  /** Ivy leaves lie on the trunk around the ivy flowers. */
  private addIvy() {
    const shelves = this.fungusShelves();
    for (const flowers of ivyClusters(this.world)) {
      const first = flowers[0]!;
      const random = new Rng(hash(first.id, 5));
      // without a tree near by the cluster grows on the hive tree
      const tree = this.world.trees
        .filter((candidate) => !candidate.pine)
        .find((candidate) => Math.hypot(candidate.x - first.rootX, candidate.z - first.rootZ) < candidate.r * 2);
      const x = flowers.reduce((sum, flower) => sum + flower.x, 0) / flowers.length;
      const y = flowers.reduce((sum, flower) => sum + flower.y, 0) / flowers.length;
      const z = flowers.reduce((sum, flower) => sum + flower.z, 0) / flowers.length;
      this.addGroup(x, y, z, 95, () => {
        const leavesPerFlower = Math.round(16 * this.density);
        for (const flower of flowers)
          for (let i = 0; i < leavesPerFlower; i++) this.addIvyLeaf(flower, tree, random, shelves);
      });
    }
  }

  private fungusShelves(): Shelf[] {
    return this.world.prims
      .filter((prim) => prim.draw?.type === 'fungus')
      .map((prim) => ({
        x: (prim.x0 + prim.x1) / 2,
        y: (prim.y0 + prim.y1) / 2,
        z: (prim.z0 + prim.z1) / 2,
        radius: (prim.x1 - prim.x0) / 2,
      }));
  }

  private addIvyLeaf(flower: Flower, tree: Tree | undefined, random: Rng, shelves: Shelf[]) {
    const { world } = this;
    const trunkX = tree ? tree.x : HIVE.x;
    const trunkZ = tree ? tree.z : HIVE.z;
    const groundY = world.height(trunkX, trunkZ);
    const flowerAngle = Math.atan2(flower.rootZ - trunkZ, flower.rootX - trunkX);
    const angle = flowerAngle + random.range(-0.24, 0.24) * (tree ? 1.6 : 1);
    const height = flower.y - groundY + random.range(-15, 11);
    if (height < 0.5) return;
    const trunkRadius = tree ? treeRadius(tree.r, tree.h, height) : oakRadius(height);
    const distance = trunkRadius + random.range(0.35, 1.5);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const x = trunkX + cos * distance;
    const y = groundY + height;
    const z = trunkZ + sin * distance;
    if (!tree) {
      // the entrance of the hive and the fungus stay free
      if (Math.hypot(x - HIVE.x, y - world.hiveY - HIVE.mouthY) < 13 && sin > 0) return;
      const onShelf = (shelf: Shelf) =>
        Math.abs(y - shelf.y) < 5 && Math.hypot(x - shelf.x, z - shelf.z) < shelf.radius + 4;
      if (shelves.some(onShelf)) return;
    }
    this.addCard({
      x,
      y,
      z,
      size: random.range(3.2, 5.4),
      normal: [cos, 0.25, sin],
      seed: random.next(),
      cell: IVY_CELL,
      rotation: random.range(-0.6, 0.6),
      fixed: 1,
      occlusion: 0.85,
    });
  }
}

/** Ivy flowers in groups that stand close together. */
function ivyClusters(world: World): Flower[][] {
  const clusters = new Map<string, Flower[]>();
  for (const flower of world.flowers) {
    if (flower.species !== Species.ivy) continue;
    const key = `${Math.round(flower.rootX / 150)},${Math.round(flower.rootZ / 150)}`;
    const cluster = clusters.get(key);
    if (cluster) cluster.push(flower);
    else clusters.set(key, [flower]);
  }
  return [...clusters.values()];
}
