// The way around the combs: it never leads through wax, it takes the nearest edge, and it says where the target is.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type CombWay, findCombWay, isBlocked } from '../../client/src/game/comb-way.ts';
import type { Vec3 } from '../../client/src/game/guide-finder.ts';
import { Mode } from '../../shared/actions.ts';
import { type Body, newBody } from '../../shared/move.ts';
import { CELLS_PER_SIDE, COMB, COMB_BOTTOM, HIVE, Hit, Surface, World } from '../../shared/world.ts';

const world = new World();
const { hiveY } = world;
const hit = new Hit();

const SIDES = Array.from({ length: COMB.sides }, (_, side) => side);
/** Rows and columns from all parts of a side: near every edge and in the middle. */
const SPOTS = [
  [2, 3],
  [2, 56],
  [6, 30],
  [40, 30],
  [47, 8],
  [47, 52],
  [76, 30],
] as const;

const cellAt = (side: number, row: number, column: number) => side * CELLS_PER_SIDE + row * COMB.cols + column;

/** The point in front of a cell, as the guide shows it. */
function pointAt(side: number, row: number, column: number): Vec3 {
  const [x, y, z, facing] = world.cell(cellAt(side, row, column)) as [number, number, number, number];
  return [x + facing * 0.7, y, z];
}

function walker(side: number, row: number, column: number): Body {
  const [x, y, z, facing] = world.cell(cellAt(side, row, column)) as [number, number, number, number];
  const body = newBody();
  return Object.assign(body, {
    mode: Mode.walk,
    tag: Surface.comb,
    ref: side >> 1,
    x: x + facing * 0.34,
    y,
    z,
    nx: facing,
    ny: 0,
    nz: 0,
  });
}

/** A bee in the air, so far in front of the cell. */
function flyer(side: number, row: number, column: number, distance: number): Body {
  const [x, y, z, facing] = world.cell(cellAt(side, row, column)) as [number, number, number, number];
  return Object.assign(newBody(), { mode: Mode.fly, x: x + facing * distance, y, z });
}

/** The lanes are the rooms beside and between the combs. */
const laneOf = (side: number) => (side >> 1) + (side & 1);

/** The smallest distance to wax and wood on the whole way, measured with the surfaces on which the bees walk. */
function smallestDistance(from: Vec3, way: CombWay, to: Vec3): number {
  const points = [from, ...way.corners, to];
  let smallest = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    for (let step = 0; step <= 60; step++) {
      const at = (axis: number) => a[axis]! + ((b[axis]! - a[axis]!) * step) / 60;
      smallest = Math.min(smallest, world.nearest(at(0), at(1), at(2), hit).d);
    }
  }
  return smallest;
}

const placeOf = (body: Body): Vec3 => [body.x, body.y, body.z];
const straight = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('From every side to every side, on foot and in the air, the way never leads through wax', () => {
  let ways = 0;
  for (const fromSide of SIDES) {
    for (const toSide of SIDES) {
      for (const [row, column] of SPOTS) {
        for (const [toRow, toColumn] of SPOTS) {
          const target = pointAt(toSide, toRow, toColumn);
          for (const body of [walker(fromSide, row, column), flyer(fromSide, row, column, 6)]) {
            const way = findCombWay(body, target, hiveY);
            const from = placeOf(body);
            const name = `side ${fromSide} (${row}, ${column}) to side ${toSide} (${toRow}, ${toColumn}), mode ${body.mode}`;
            const points = [from, ...way.corners, target];
            for (let i = 1; i < points.length; i++) assert.ok(!isBlocked(points[i - 1]!, points[i]!, hiveY), name);
            assert.ok(smallestDistance(from, way, target) > 0.1, `${name}: ${smallestDistance(from, way, target)}`);
            assert.ok(way.length >= straight(from, target) - 1e-6, name);
            if (laneOf(fromSide) === laneOf(toSide)) assert.equal(way.corners.length, 0, name);
            else assert.ok(way.corners.length > 0 && way.edge, name);
            ways++;
          }
        }
      }
    }
  }
  assert.equal(ways, 36 * SPOTS.length * SPOTS.length * 2);
});

test('It takes the nearest edge', () => {
  // from one side of the middle comb to the other, at the same place
  const edgeOf = (row: number, column: number) =>
    findCombWay(walker(2, row, column), pointAt(3, row, column), hiveY).edge;
  assert.equal(edgeOf(47, 52), 'front', 'the entrance is at the front');
  assert.equal(edgeOf(47, 8), 'rear');
  assert.equal(edgeOf(3, 30), 'bottom');
  // at the top the comb hangs from the ceiling
  assert.notEqual(edgeOf(78, 30), 'bottom');
});

test('The way around an edge is as long as it is for the bee that walks it', () => {
  const row = 47;
  const column = 50;
  const body = walker(2, row, column);
  const way = findCombWay(body, pointAt(3, row, column), hiveY);
  const toEdge = HIVE.z + COMB.halfZ - body.z;
  assert.ok(way.length > 2 * toEdge + 2 * COMB.halfT && way.length < 2 * toEdge + 9, String(way.length));
});

test('The way does not jump between two edges that are equally far', () => {
  const target = pointAt(3, 47, 30);
  const edges = new Set<string | null>();
  let last: CombWay['edge'] = null;
  for (let i = 0; i < 60; i++) {
    const body = walker(2, 47, 29 + (i % 3));
    last = findCombWay(body, target, hiveY, last).edge;
    edges.add(last);
  }
  assert.equal(edges.size, 1);
  // whoever walks on to the other edge is led around that one
  assert.equal(findCombWay(walker(2, 47, 5), target, hiveY, 'front').edge, 'rear');
});

test('Once around the edge the target is in sight', () => {
  const target = pointAt(3, 47, 40);
  const [x] = pointAt(2, 47, 40);
  const edge = HIVE.z + COMB.halfZ;
  const body = walker(2, 47, 40);
  const turnsAt = (place: Partial<Body>) => findCombWay({ ...body, ...place }, target, hiveY).corners.length;
  assert.equal(turnsAt({}), 2);
  assert.equal(turnsAt({ x: HIVE.x, z: edge + 0.34, nx: 0, nz: 1 }), 1, 'on the narrow edge');
  assert.equal(turnsAt({ x: 2 * HIVE.x - x + 0.3, z: edge - 1, nx: 1 }), 0, 'on the other side');
});

test('It tells where the target is', () => {
  const placeFor = (body: Body, side: number) => findCombWay(body, pointAt(side, 40, 30), hiveY).place;
  const onMiddle = walker(2, 40, 40);
  assert.equal(placeFor(onMiddle, 2), null, 'on this side');
  assert.deepEqual(placeFor(onMiddle, 3), { comb: 'behind', isFarSide: false });
  assert.deepEqual(placeFor(onMiddle, 1), { comb: 'left', isFarSide: false }, 'the side that looks here');
  assert.deepEqual(placeFor(onMiddle, 0), { comb: 'left', isFarSide: true });
  assert.deepEqual(placeFor(onMiddle, 4), { comb: 'right', isFarSide: false });
  assert.deepEqual(placeFor(onMiddle, 5), { comb: 'right', isFarSide: true });
  // in the air the comb always has a name
  const between = flyer(1, 40, 40, 9);
  assert.deepEqual(placeFor(between, 1), { comb: 'left', isFarSide: false });
  assert.deepEqual(placeFor(between, 2), { comb: 'middle', isFarSide: false });
  assert.deepEqual(placeFor(between, 3), { comb: 'middle', isFarSide: true });
  // in front of the combs all sides are equally open
  const entering = Object.assign(newBody(), { mode: Mode.fly, x: HIVE.x, y: hiveY, z: HIVE.z + 26 });
  assert.deepEqual(placeFor(entering, 0), { comb: 'left', isFarSide: false });
  assert.deepEqual(placeFor(entering, 5), { comb: 'right', isFarSide: false });
});

test('To the entrance it leads past the edge of the comb, without a name', () => {
  const way = findCombWay(walker(0, 40, 30), world.gate(-8), hiveY);
  assert.equal(way.edge, 'front');
  assert.equal(way.place, null);
  assert.equal(way.corners.length, 1);
});

test('A bee in its cell and a bee below the combs find the way as well', () => {
  const inCell = walker(2, 47, 40);
  inCell.mode = Mode.cell;
  inCell.x += 0.9;
  assert.equal(findCombWay(inCell, pointAt(2, 47, 30), hiveY).corners.length, 0);
  assert.equal(findCombWay(inCell, pointAt(3, 47, 30), hiveY).corners.length, 2);
  const below = Object.assign(newBody(), { mode: Mode.fly, x: -10, y: hiveY + COMB_BOTTOM - 8, z: HIVE.z });
  const way = findCombWay(below, pointAt(3, 6, 30), hiveY);
  assert.equal(way.edge, 'bottom');
  assert.equal(way.corners.length, 1);
});
