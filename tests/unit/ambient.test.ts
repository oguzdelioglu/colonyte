// The extra bees on the comb walk around the corner of a family: nobody stands on the seal or on the sleepers.
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import type { Crew } from '../../client/src/bee/crew.ts';
import { Ambient } from '../../client/src/game/ambient.ts';
import { MOVE } from '../../shared/constants.ts';
import { cornerCell } from '../../shared/family.ts';
import { Rng } from '../../shared/rng.ts';
import { CELLS, World } from '../../shared/world.ts';

const FRAME = 1 / 30;
const WALKERS = 60;
const RADIUS = 4.5;
/** As high as the code of a cell with wax gets. */
const BUILT = 3;

// The walkers choose their ways at random. Here they choose the same ones every time.
beforeEach(() => {
  const rng = new Rng(Number(process.env.SEED ?? 1));
  mock.method(Math, 'random', () => rng.next());
});

/** The places at which a crew was asked to draw a bee, newest last. */
function recordingCrew() {
  const drawn: { x: number; y: number; z: number }[] = [];
  const crew = {
    actor: () => ({ input: {}, anim: { reset() {} } }),
    add: ({ input }: { input: { x: number; y: number; z: number } }) => drawn.push({ ...input }),
  };
  return { crew: crew as unknown as Crew, drawn };
}

/** The walkers near the corner after some seconds, and the corner. */
function walkersAfter(seconds: number, hasClearing: boolean) {
  const world = new World();
  const { crew, drawn } = recordingCrew();
  const ambient = new Ambient(crew, world, WALKERS, 0);
  const comb = new Uint8Array(CELLS).fill(BUILT);
  const [surface, y, z, facing] = world.cell(cornerCell(0)) as [number, number, number, number];
  const corner = { x: surface + facing * MOVE[0]!.stand, y, z, radius: RADIUS };
  const player = { x: corner.x, y: y + 9, z };
  // they have spread already when the family gets its corner
  for (let time = 0; time < 30; time += FRAME) ambient.inside(FRAME, time, player, [], comb);
  for (let time = 0; time < seconds; time += FRAME)
    ambient.inside(FRAME, time, player, [], comb, hasClearing ? corner : null);
  const isOnSide = (bee: { x: number }) => Math.abs(bee.x - corner.x) < 1;
  const last = drawn.slice(-WALKERS).filter(isOnSide);
  return last.map((bee) => Math.hypot(bee.y - y, bee.z - z));
}

test('the walkers leave the corner of a family and stay out of it', () => {
  const distances = Array.from({ length: 6 }, () => walkersAfter(12, true)).flat();
  assert.ok(distances.length > 20, `${distances.length} walkers on this side`);
  const nearest = Math.min(...distances);
  assert.ok(nearest > RADIUS - 0.8, `somebody stands ${nearest.toFixed(1)} cm from the seal`);
});

test('without a family they walk everywhere', () => {
  const distances = Array.from({ length: 6 }, () => walkersAfter(12, false)).flat();
  assert.ok(Math.min(...distances) < RADIUS - 0.8);
});
