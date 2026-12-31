// The body of a sunflower: the head with its thick disc, the stem and the large leaves. The mesh and the solid bodies
// use the same measures, so that a bee stands on what the player sees.
import { clamp } from '../rng.ts';
import type { World } from '../world.ts';
import { FLOWERS, type Flower } from './flowers.ts';
import { capsule, dish } from './sdf.ts';
import { Surface } from './surfaces.ts';

/** `ref` of the stem and the leaves. */
const STEM_REF = 900;

// ---- head, as shares of its radius ----

/** The disc with the seeds and the green back: radius, thickness, and height of its middle relative to the petals. */
const DISC = { radius: 0.5, halfThickness: 0.1, middle: -0.045 } as const;
const PETAL_HALF_THICKNESS = 0.22;

// ---- stem ----

const STEM_RADIUS = { root: 1.5, head: 1.05 } as const;

/** The stem ends inside the green back, this far behind the petals. The shader of the flowers uses it as well. */
export const STEM_DEPTH = 0.1;
export const stemEnd = ({ x, y, z, nx, ny, nz, radius }: Flower) => {
  const depth = radius * STEM_DEPTH;
  return [x - nx * depth, y - ny * depth, z - nz * depth] as const;
};

// ---- leaves, as shares of the height of the plant ----

export const LEAF_COUNT = 7;
/** Share of a leaf that is only stalk. */
export const LEAF_STALK = 0.24;
/** Half width of the stalk as a share of the length of the leaf. */
export const STALK_WIDTH = 0.018;
/** How steeply the two halves of a leaf rise from the rib in the middle. */
const LEAF_FOLD = 0.22;
const LEAF_HALF_THICKNESS = 0.14;
/** The two lobes beside the stalk reach back this far, and are as wide as the blade is a little further out. */
const LOBE = { back: 0.045, widthAt: 0.07 } as const;
/** The seed of the flower turns all its leaves by this angle. */
const LEAF_TURN = 17;

export interface LeafMeasures {
  /** Direction around the stem. */
  angle: number;
  length: number;
  /** Half width at the widest place. */
  width: number;
  /** Place on the stem, 0 at the root. */
  stemPosition: number;
}

export const leafMeasures = (index: number): LeafMeasures => ({
  angle: index * 2.3 + 0.5,
  length: 0.27 - index * 0.022,
  width: 0.095 - index * 0.007,
  stemPosition: 0.16 + index * 0.105,
});

/** Half width of the blade as a share of the widest place. along: 0 at the stem, 1 at the tip. */
export function leafProfile(along: number): number {
  const alongBlade = clamp((along - LEAF_STALK) / (1 - LEAF_STALK));
  return Math.sin(Math.PI * clamp(alongBlade ** 0.62 * 0.97 + 0.02)) ** 0.8;
}

/** Height of a leaf above its place on the stem. sideways: distance from the rib. */
export const leafHeight = (along: number, sideways: number) =>
  0.09 * along - 0.17 * along * along + Math.abs(sideways) * LEAF_FOLD;

const leafSlope = (along: number, length: number) => (0.09 - 0.34 * along) / length;

// ---- solid bodies ----

export function addSunflowerBody(world: World, flower: Flower) {
  addHead(world, flower);
  addStem(world, flower);
  for (let index = 0; index < LEAF_COUNT; index++) addLeaf(world, flower, leafMeasures(index));
}

function addHead(world: World, { id, species, x, y, z, nx, ny, nz, radius }: Flower) {
  const { curvature } = FLOWERS[species]!;
  const petals = { cx: x, cy: y, cz: z, nx, ny, nz, radius, curve: curvature, halfThickness: PETAL_HALF_THICKNESS };
  world.add(dish(Surface.flower, id, petals, { type: 'flower' }));
  const middle = DISC.middle * radius;
  const disc = {
    cx: x + nx * middle,
    cy: y + ny * middle,
    cz: z + nz * middle,
    nx,
    ny,
    nz,
    radius: radius * DISC.radius,
    curve: curvature * DISC.radius,
    halfThickness: radius * DISC.halfThickness,
  };
  world.add(dish(Surface.flower, id, disc, { type: 'flower' }));
}

function addStem(world: World, flower: Flower) {
  const [bx, by, bz] = stemEnd(flower);
  const measures = {
    ax: flower.rootX,
    ay: flower.rootY,
    az: flower.rootZ,
    bx,
    by,
    bz,
    ra: STEM_RADIUS.root,
    rb: STEM_RADIUS.head,
  };
  world.add(capsule(Surface.wood, STEM_REF, measures, { type: 'flower' }));
}

function addLeaf(world: World, flower: Flower, { angle, length, width, stemPosition }: LeafMeasures) {
  const { rootX, rootY, rootZ, seed } = flower;
  const size = flower.y - rootY;
  const [endX, endY, endZ] = stemEnd(flower);
  const cx = rootX + (endX - rootX) * stemPosition;
  const cy = rootY + (endY - rootY) * stemPosition;
  const cz = rootZ + (endZ - rootZ) * stemPosition;
  const cos = Math.cos(angle + seed * LEAF_TURN);
  const sin = Math.sin(angle + seed * LEAF_TURN);
  const reach = length * size;
  const halfWidth = width * size;
  // the leaf and its bounds: from the stem to the tip, on both sides of the rib
  const margin = halfWidth + 1;
  const tipX = cx + cos * reach;
  const tipZ = cz + sin * reach;
  world.add({
    tag: Surface.wood,
    ref: STEM_REF,
    flower: flower.id,
    x0: Math.min(cx, tipX) - margin,
    x1: Math.max(cx, tipX) + margin,
    y0: cy + leafHeight(1, 0) * size - 1,
    y1: cy + (0.012 + width * LEAF_FOLD) * size + 1,
    z0: Math.min(cz, tipZ) - margin,
    z1: Math.max(cz, tipZ) + margin,
    draw: { type: 'flower' },
    distance(x, y, z, out) {
      const dx = x - cx;
      const dz = z - cz;
      const outwards = dx * cos + dz * sin;
      const sideways = dz * cos - dx * sin;
      const along = clamp(outwards / reach, 0, 0.97);
      const isBlade = along > LEAF_STALK - LOBE.back;
      const edge = isBlade ? halfWidth * leafProfile(Math.max(along, LEAF_STALK + LOBE.widthAt)) : reach * STALK_WIDTH;
      const across = clamp(sideways, -edge, edge);
      const slopeOut = leafSlope(along, length);
      // the rib is a soft fold, so that nothing trembles on it
      const slopeSide = LEAF_FOLD * clamp(across / 1.5, -1, 1);
      const steepness = 1 / Math.sqrt(1 + slopeOut * slopeOut + slopeSide * slopeSide);
      const height = (y - cy - leafHeight(along, across / size) * size) * steepness;
      const beyondOut = outwards - along * reach;
      const beyondSide = sideways - across;
      const beyond = Math.sqrt(beyondOut * beyondOut + beyondSide * beyondSide);
      const distance = Math.sqrt(beyond * beyond + height * height) || 1e-9;
      out.d = distance - LEAF_HALF_THICKNESS;
      // on the blade the normal of the blade, beside it the direction away from its edge
      const share = height / distance;
      const normalOut = -slopeOut * steepness * share + beyondOut / distance;
      const normalSide = -slopeSide * steepness * share + beyondSide / distance;
      const ny = steepness * share;
      const nx = normalOut * cos - normalSide * sin;
      const nz = normalOut * sin + normalSide * cos;
      const scale = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      out.nx = nx * scale;
      out.ny = ny * scale;
      out.nz = nz * scale;
    },
  });
}
