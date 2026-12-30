// Where the check of the solid surfaces looks from: around every kind of body, and inside the hollows.
import { type Prim, World } from '../../../shared/world.ts';
import type { Point, SurfaceView, View } from './types.ts';

/** Bodies of these kinds are not looked at one by one: they have views of their own, or no fixed surface. */
const SKIPPED_BODIES = new Set(['flower', 'oak', 'nest', 'comb', 'paper', 'pedicel']);
/** About as many bodies of each kind are looked at. */
const BODIES_PER_TYPE = 14;
/** The surfaces of trees are numbered from here (`Prim.ref`). */
const FIRST_TREE = 100;
/** Turning by about this angle each time spreads points evenly over a disc. */
const SPREAD_ANGLE = 2.4;

const world = new World();
const nest = world.prims.find((prim) => prim.draw?.type === 'nest')!;
/** Middle of the hornet nest and direction of its axis, which lies almost level. */
const NEST_MIDDLE: Point = [(nest.x0 + nest.x1) / 2, world.nestY, (nest.z0 + nest.z1) / 2];
const NEST_AXIS: Point = [-0.955, 0.02, 0.296];

const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const range = (count: number) => Array.from({ length: count }, (_, index) => index);

function* viewsAroundTree(type: string, prim: Prim, turn: number): Generator<SurfaceView> {
  const tree = world.trees[prim.ref - FIRST_TREE]!;
  const distance = tree.r + 70;
  for (const side of range(3)) {
    const angle = side * 2.1 + turn;
    for (const height of [10, 60]) {
      const from: Point = [
        tree.x + Math.cos(angle) * distance,
        tree.y + height + 8,
        tree.z + Math.sin(angle) * distance,
      ];
      yield { type, from, to: [tree.x, tree.y + height, tree.z], maxDistance: 160 };
    }
  }
}

function* viewsAroundBody(type: string, prim: Prim): Generator<SurfaceView> {
  const middle: Point = [(prim.x0 + prim.x1) / 2, (prim.y0 + prim.y1) / 2, (prim.z0 + prim.z1) / 2];
  const radius = Math.hypot(prim.x1 - prim.x0, prim.y1 - prim.y0, prim.z1 - prim.z0) / 2;
  for (const [angle, elevation] of [
    [0.4, 0.35],
    [1.9, 0.25],
    [3.5, 0.4],
    [5, 0.2],
    [2.7, 1.2],
    [1, -0.35],
  ] as const) {
    const from: Point = [
      middle[0] + Math.cos(angle) * Math.cos(elevation) * radius * 2.3,
      middle[1] + Math.sin(elevation) * radius * 2.3,
      middle[2] + Math.sin(angle) * Math.cos(elevation) * radius * 2.3,
    ];
    yield { type, from, to: middle, maxDistance: radius * 3.6 };
  }
}

function* viewsAroundBodies(isWanted: (type: string) => boolean): Generator<SurfaceView> {
  const bodies = Map.groupBy(world.prims, (prim) => prim.draw?.type ?? '');
  for (const [type, prims] of bodies) {
    if (!type || SKIPPED_BODIES.has(type) || !isWanted(type)) continue;
    const step = Math.max(1, Math.floor(prims.length / BODIES_PER_TYPE));
    for (let index = 0; index < prims.length; index += step) {
      if (type === 'tree') yield* viewsAroundTree(type, prims[index]!, index);
      else yield* viewsAroundBody(type, prims[index]!);
    }
  }
}

function* viewsInHive(): Generator<SurfaceView> {
  // distance from the entrance (negative: inside), then sideways and up
  for (const [out, x, y] of [
    [-34, 0, 0],
    [-26, 1, 1],
    [-20, 0, -1.5],
    [-12, 1, 0],
    [-6, 0, 1],
    [-62, 9, 4],
    [-80, -9, -6],
    [-62, -10, 20],
    [-50, 26, 10],
  ] as const) {
    const from = add(world.gate(out), [x, y, 0]);
    for (const direction of [
      [0, 0, 200],
      [0, 0, -200],
      [60, 10, 40],
      [-60, -20, 40],
      [0, -80, 60],
      [50, 60, -60],
    ] as Point[])
      yield { type: 'hive', from, to: add(from, direction), maxDistance: 120 };
  }
}

function* viewsOfHiveEntrance(): Generator<SurfaceView> {
  const entrance = world.gate(0);
  for (const [angle, elevation, distance] of [
    [0, 0, 26],
    [0.6, 0.1, 24],
    [-0.6, 0.2, 24],
    [0, 0.7, 24],
    [0.9, 0.3, 40],
    [-0.9, 0, 40],
    [0, -0.4, 34],
    [0, 0, 60],
  ] as const) {
    const from = add(entrance, [
      Math.sin(angle) * distance,
      Math.sin(elevation) * distance,
      Math.cos(angle) * distance,
    ]);
    yield { type: 'hive entrance', from, to: add(entrance, [0, -1, 0]), maxDistance: 90 };
  }
}

/** A point on the axis of the nest, lifted by a height. */
const onNestAxis = (along: number, height = 0): Point => [
  NEST_MIDDLE[0] + NEST_AXIS[0] * along,
  NEST_MIDDLE[1] + NEST_AXIS[1] * along + height,
  NEST_MIDDLE[2] + NEST_AXIS[2] * along,
];

function* viewsOfNest(): Generator<SurfaceView> {
  for (const [along, height] of [
    [60, 0],
    [40, 4],
    [20, -6],
    [-10, 14],
    [-34, 1],
    [10, 12],
  ] as const) {
    const from = onNestAxis(along, height);
    // along the axis, up, across the axis
    for (const [forward, up, across] of [
      [200, 0, 0],
      [-200, 0, 0],
      [0, 60, 40],
      [0, -60, 40],
      [0, -40, -60],
      [0, 60, -40],
    ] as const) {
      const direction: Point = [
        NEST_AXIS[0] * forward - NEST_AXIS[2] * across,
        up,
        NEST_AXIS[2] * forward + NEST_AXIS[0] * across,
      ];
      yield { type: 'nest', from, to: add(from, direction), maxDistance: 130 };
    }
  }
  for (const angle of range(6)) {
    const from = add(NEST_MIDDLE, [Math.cos(angle) * 130, 30, Math.sin(angle) * 130]);
    yield { type: 'outside the nest', from, to: NEST_MIDDLE, maxDistance: 190 };
  }
}

function* viewsOfGround(): Generator<SurfaceView> {
  for (const index of range(40)) {
    const angle = index * SPREAD_ANGLE;
    const radius = 150 + index * 42;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    yield {
      type: 'ground',
      from: [x, world.height(x, z) + 22, z],
      to: [x + 40, world.height(x + 40, z) - 4, z],
      maxDistance: 90,
    };
  }
}

/**
 * Views that compare the visible surface with the solid one.
 * @param isWanted chooses by kind of body or by area: hive, hive entrance, nest (inside and outside), ground
 */
export function* surfaceViews(isWanted: (type: string) => boolean): Generator<SurfaceView> {
  yield* viewsAroundBodies(isWanted);
  if (isWanted('hive')) yield* viewsInHive();
  if (isWanted('hive entrance')) yield* viewsOfHiveEntrance();
  if (isWanted('nest')) yield* viewsOfNest();
  if (isWanted('ground')) yield* viewsOfGround();
}

function* cullingViewsAtHive(): Generator<View> {
  for (const [out, x, y] of [
    [-34, 0, 0],
    [-20, 0, -1.5],
    [-8, 0, 0],
    [-62, 9, 4],
    [-85, -9, -6],
    [-62, -10, 20],
    [4, 0, 0],
    [20, 6, 2],
    [60, -20, 10],
  ] as const) {
    const from = add(world.gate(out), [x, y, 0]);
    for (const turn of range(8)) {
      const angle = turn * 0.785;
      yield { from, to: add(from, [Math.sin(angle) * 90, (turn % 3) * 25 - 25, Math.cos(angle) * 90]) };
    }
  }
}

function* cullingViewsAtNest(): Generator<View> {
  for (const along of [55, 20, -30, 80, 160]) {
    const from = onNestAxis(along);
    for (const turn of range(6)) {
      const angle = turn * 1.047;
      yield { from, to: add(from, [Math.cos(angle) * 90, (turn % 2) * 30 - 15, Math.sin(angle) * 90]) };
    }
  }
}

function* cullingViewsOutside(): Generator<View> {
  for (const index of range(24)) {
    const angle = index * SPREAD_ANGLE;
    const radius = 200 + index * 70;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const ground = world.height(x, z);
    yield {
      from: [x, ground + 30 + (index % 4) * 45, z],
      to: [x + Math.cos(angle * 3) * 90, ground + 30, z + Math.sin(angle * 3) * 90],
    };
  }
}

/** Views that are drawn with and without culling: around hollows, where whole parts of the world are left out. */
export function* cullingViews(): Generator<View> {
  yield* cullingViewsAtHive();
  yield* cullingViewsAtNest();
  yield* cullingViewsOutside();
}
