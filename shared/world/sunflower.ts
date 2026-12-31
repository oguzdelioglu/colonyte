// The body of a sunflower: the head with its thick disc, the stem and the large leaves. The mesh and the solid bodies
// use the same measures in every season, so that a bee stands on what the player sees.
import { clamp } from '../rng.ts';
import type { World } from '../world.ts';
import {
  closedShare,
  FLOWERS,
  type Flower,
  OPEN_BLOOM,
  PETAL_CLOSED_ANGLE,
  WITHERED_DROP,
  WITHERED_SIZE,
  witheredShare,
} from './flowers.ts';
import { capsule, outlineDistance } from './sdf.ts';
import { Surface } from './surfaces.ts';

/** `ref` of the stem and the leaves. */
const STEM_REF = 900;

// ---- head, as shares of its radius ----

/**
 * Outline of the disc with its seeds, the green back and the green leaves behind the petals: distance from the axis and
 * height, from the middle of the front around the rim to the middle of the back.
 */
const DISC_OUTLINE = [
  [0, 0.045],
  [0.26, 0.054],
  [0.42, 0.057],
  [0.57, 0.062],
  [0.6, 0.045],
  [0.65, -0.03],
  [0.76, -0.118],
  [0.7, -0.135],
  [0.42, -0.145],
  [0.2, -0.167],
  [0, -0.172],
] as const;
const PETAL = { start: 0.5, end: 0.97, height: -0.004, curl: 0.02, halfThickness: 0.012 } as const;
/** The petals bend here when they close. The shader of the flowers uses it as well. */
export const PETAL_HINGE = 0.56;

// ---- stem ----

const STEM_RADIUS = { root: 1.5, head: 1.05 } as const;

/** The stem ends inside the green back, this far behind the petals. The shader of the flowers uses it as well. */
export const STEM_DEPTH = 0.1;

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
const LOBE = { back: 0.06, widthAt: 0.07 } as const;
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

/** What the season does to a sunflower. All its bodies read this, so that they stay where the plant is drawn. */
interface Condition {
  bloom: number;
  /** Middle of the head: a withered one hangs lower. */
  headY: number;
  /** Radius of the head: a withered one has shrunk. */
  radius: number;
  stemEnd: readonly [number, number, number];
  /** Outline of the petals, which stand up around the disc when the flower is closed. */
  petals: number[][];
}

/** Adds the bodies of a sunflower. The result brings them into line with its bloom (0..1). */
export function addSunflowerBody(world: World, flower: Flower): (bloom: number) => void {
  const condition: Condition = { bloom: -1, headY: 0, radius: 0, stemEnd: [0, 0, 0], petals: [] };
  const follow = (bloom: number) => followBloom(flower, condition, bloom);
  follow(1);
  const head = addHead(world, flower, condition);
  addStem(world, flower, condition);
  for (let index = 0; index < LEAF_COUNT; index++) addLeaf(world, flower, leafMeasures(index), condition);
  return (bloom) => {
    follow(bloom);
    // there is nothing to gather on a closed flower, it is just something to sit on
    const isOpen = bloom > OPEN_BLOOM;
    head.tag = isOpen ? Surface.flower : Surface.wood;
    head.ref = isOpen ? flower.id : STEM_REF;
  };
}

/** The same formulas as in the shader of the flowers. */
function followBloom({ species, x, y, z, rootY, nx, ny, nz, radius }: Flower, condition: Condition, bloom: number) {
  if (Math.abs(bloom - condition.bloom) < 0.002) return;
  condition.bloom = bloom;
  const withered = witheredShare(bloom);
  condition.headY = y - withered * WITHERED_DROP * (y - rootY);
  condition.radius = radius * (1 - withered * (1 - WITHERED_SIZE));
  const depth = condition.radius * STEM_DEPTH;
  condition.stemEnd = [x - nx * depth, condition.headY - ny * depth, z - nz * depth];
  const { curvature } = FLOWERS[species]!;
  const angle = closedShare(bloom) * PETAL_CLOSED_ANGLE;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  condition.petals = [PETAL.start, PETAL_HINGE, PETAL.end].map((fromAxis) => {
    const curl = fromAxis === PETAL.end ? PETAL.curl : 0;
    const height = curvature * fromAxis * fromAxis + PETAL.height + curl;
    const beyondHinge = fromAxis - PETAL_HINGE;
    return beyondHinge < 0
      ? [fromAxis, height * cos]
      : [PETAL_HINGE + beyondHinge * cos - height * sin * 0.4, beyondHinge * sin + height * cos];
  });
}

const outlineHit = { distance: 0, out: 0, up: 0 };

/** The disc and the petals: two outlines that are turned around the axis of the head. */
function addHead(world: World, flower: Flower, condition: Condition) {
  const { id, species, x: cx, z: cz, nx, ny, nz, radius } = flower;
  const { curvature } = FLOWERS[species]!;
  const disc = DISC_OUTLINE.map(([fromAxis, height]) => [fromAxis, height + curvature * fromAxis * fromAxis]);
  const lowest = flower.y - WITHERED_DROP * (flower.y - flower.rootY);
  return world.add({
    tag: Surface.flower,
    ref: id,
    x0: cx - radius - 1,
    x1: cx + radius + 1,
    y0: lowest - radius - 1,
    y1: flower.y + radius + 1,
    z0: cz - radius - 1,
    z1: cz + radius + 1,
    draw: { type: 'flower' },
    distance(x, y, z, out) {
      const size = condition.radius;
      const dx = (x - cx) / size;
      const dy = (y - condition.headY) / size;
      const dz = (z - cz) / size;
      const height = dx * nx + dy * ny + dz * nz;
      const ax = dx - nx * height;
      const ay = dy - ny * height;
      const az = dz - nz * height;
      const fromAxis = Math.sqrt(ax * ax + ay * ay + az * az);
      outlineDistance(disc, fromAxis, height, true, outlineHit);
      let { distance, out: outwards, up } = outlineHit;
      outlineDistance(condition.petals, fromAxis, height, false, outlineHit);
      if (outlineHit.distance - PETAL.halfThickness < distance) {
        distance = outlineHit.distance - PETAL.halfThickness;
        outwards = outlineHit.out;
        up = outlineHit.up;
      }
      out.d = distance * size;
      const perAxis = outwards / (fromAxis || 1e-9);
      out.nx = nx * up + ax * perAxis;
      out.ny = ny * up + ay * perAxis;
      out.nz = nz * up + az * perAxis;
      const scale = 1 / (Math.sqrt(out.nx * out.nx + out.ny * out.ny + out.nz * out.nz) || 1);
      out.nx *= scale;
      out.ny *= scale;
      out.nz *= scale;
    },
  });
}

/** The stem from the root to the head, whose height depends on the season. */
function addStem(world: World, flower: Flower, condition: Condition) {
  let end = condition.stemEnd;
  const build = () => {
    const [bx, by, bz] = end;
    const root = { ax: flower.rootX, ay: flower.rootY, az: flower.rootZ, ra: STEM_RADIUS.root };
    return capsule(Surface.wood, STEM_REF, { ...root, bx, by, bz, rb: STEM_RADIUS.head }, { type: 'flower' });
  };
  let stem = build();
  world.add({
    ...stem,
    distance(px, py, pz, out) {
      if (end !== condition.stemEnd) {
        end = condition.stemEnd;
        stem = build();
      }
      stem.distance(px, py, pz, out);
    },
  });
}

function addLeaf(world: World, flower: Flower, measures: LeafMeasures, condition: Condition) {
  const { angle, length, width, stemPosition } = measures;
  const { rootX, rootY, rootZ, seed } = flower;
  const size = flower.y - rootY;
  const [endX, endY, endZ] = condition.stemEnd;
  const cx = rootX + (endX - rootX) * stemPosition;
  const highest = rootY + (endY - rootY) * stemPosition;
  const lowest = highest - WITHERED_DROP * size * stemPosition;
  const cz = rootZ + (endZ - rootZ) * stemPosition;
  const cos = Math.cos(angle + seed * LEAF_TURN);
  const sin = Math.sin(angle + seed * LEAF_TURN);
  const reach = length * size;
  const halfWidth = width * size;
  // the leaf and its bounds: from the stem to the tip, on both sides of the rib, and wherever the stem leans
  const margin = halfWidth + 3;
  const tipX = cx + cos * reach;
  const tipZ = cz + sin * reach;
  world.add({
    tag: Surface.wood,
    ref: STEM_REF,
    x0: Math.min(cx, tipX) - margin,
    x1: Math.max(cx, tipX) + margin,
    y0: lowest + leafHeight(1, 0) * size - 1,
    y1: highest + (0.012 + width * LEAF_FOLD) * size + 1,
    z0: Math.min(cz, tipZ) - margin,
    z1: Math.max(cz, tipZ) + margin,
    draw: { type: 'flower' },
    distance(x, y, z, out) {
      const [endX, endY, endZ] = condition.stemEnd;
      const dx = x - rootX - (endX - rootX) * stemPosition;
      const dz = z - rootZ - (endZ - rootZ) * stemPosition;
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
      const cy = rootY + (endY - rootY) * stemPosition;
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
