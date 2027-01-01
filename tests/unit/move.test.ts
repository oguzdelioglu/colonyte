// Movement in the world: the same for server and client, never stuck and never inside an object.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mode } from '../../shared/actions.ts';
import { Button, DT, Kind, MOVE } from '../../shared/constants.ts';
import { type Body, type MoveInput, newBody, stepMove, takeoff, wishFrom } from '../../shared/move.ts';
import { Rng } from '../../shared/rng.ts';
import { Species as FlowerSpecies, HIVE, Hit, Surface, World } from '../../shared/world.ts';

const world = new World();
const environment = { world, speed: 1, windX: 0, windZ: 0, canFly: true, dash: 0, isTwice: false };
const noInput = (): MoveInput => ({ wx: 0, wy: 0, wz: 0, yaw: 0, pitch: 0, btn: 0 });

function bodyAt(kind: number, x: number, y: number, z: number) {
  return Object.assign(newBody(kind), { x, y, z });
}
function step(body: Body, input: MoveInput, steps = 1) {
  for (let i = 0; i < steps; i++) stepMove(body, input, environment, DT);
}
/** Holds the landing key until the body has landed. Returns the number of steps. */
function land(body: Body, maxSteps: number) {
  const input = { ...noInput(), btn: Button.use };
  let steps = 0;
  for (; steps < maxSteps && body.mode === Mode.fly; steps++) step(body, input);
  return steps;
}

test('the world is the same every time it is built', () => {
  const again = new World();
  assert.equal(again.digest, world.digest);
  assert.equal(again.flowers.length, world.flowers.length);
});

test('two simulations with the same input give exactly the same result', () => {
  const simulate = () => {
    const body = bodyAt(Kind.bee, 10, world.height(10, -300) + 30, -300);
    const rng = new Rng(5);
    let input = noInput();
    for (let i = 0; i < 1800; i++) {
      if (i % 23 === 0)
        input = {
          wx: rng.range(-1, 1),
          wy: rng.range(-0.7, 0.4),
          wz: rng.range(-1, 1),
          yaw: rng.range(-3, 3),
          pitch: 0,
          btn: rng.int(16),
        };
      step(body, input);
    }
    return body;
  };
  assert.deepEqual(simulate(), simulate());
});

test('cruising and sprinting reach their design speeds', () => {
  for (const kind of [Kind.bee, Kind.hornet]) {
    const body = newBody(kind);
    const speeds = MOVE[kind]!;
    body.y = 200;
    const input = { ...noInput(), wx: 1 };
    step(body, input, 90);
    assert.ok(Math.abs(body.vx - speeds.cruise) < 1, `cruising ${body.vx}`);
    input.btn = Button.sprint;
    step(body, input, 90);
    assert.ok(Math.abs(body.vx - speeds.sprint) < 1.5, `sprinting ${body.vx}`);
  }
});

test('the landing key brings a bee down on every kind of flower', () => {
  for (const species of Object.values(FlowerSpecies)) {
    const flower = world.flowers.find((candidate) => candidate.species === species)!;
    const body = bodyAt(
      Kind.bee,
      flower.x + flower.nx * 6 + 1.5,
      flower.y + flower.ny * 6 + 1,
      flower.z + flower.nz * 6,
    );
    const seconds = land(body, 150) * DT;
    assert.equal(body.mode, Mode.walk, `could not land on species ${species}`);
    assert.equal(body.tag, Surface.flower);
    assert.equal(body.ref, flower.id);
    assert.ok(seconds < 2.2, `species ${species} took ${seconds.toFixed(1)} s`);
  }
});

test('a walking bee does not lose the surface: trunk, comb, wall of the hive', () => {
  const nearest = new Hit();
  for (const [place, x, y, z] of [
    ['trunk', HIVE.x + 58, world.hiveY - 40, HIVE.z + 30],
    ['comb', HIVE.x + 2, world.hiveY + 10, HIVE.z],
    ['wall of the hive', HIVE.x + 30, world.hiveY - 20, HIVE.z + 20],
  ] as const) {
    const body = bodyAt(Kind.bee, x, y, z);
    land(body, 120);
    assert.equal(body.mode, Mode.walk, `${place}: could not land`);
    const rng = new Rng(9);
    let yaw = 0;
    let pitch = 0;
    for (let i = 0; i < 1500; i++) {
      if (i % 40 === 0) {
        yaw = rng.range(-3, 3);
        pitch = rng.range(-0.8, 0.8);
      }
      const [wx, wy, wz] = wishFrom(body, 1, rng.range(-0.3, 0.3), 0, yaw, pitch) as [number, number, number];
      step(body, { wx, wy, wz, yaw, pitch, btn: 0 });
      assert.equal(body.mode, Mode.walk, `${place}: lost the surface in step ${i}`);
      world.nearest(body.x, body.y, body.z, nearest);
      const gap = nearest.d - MOVE[Kind.bee]!.stand;
      assert.ok(Math.abs(gap) < 0.3, `${place}: distance to the surface ${nearest.d.toFixed(2)} (step ${i})`);
    }
  }
});

test('a bee can fly into the hive through the entrance', () => {
  const body = bodyAt(Kind.bee, ...world.gate(20));
  step(body, { ...noInput(), wz: -1 }, 60);
  assert.ok(world.inHive(body.x, body.y, body.z) > 0.9, `did not get in, z=${body.z - HIVE.z}`);
});

test('no flight pushes the body into an object', () => {
  const rng = new Rng(3);
  const nearest = new Hit();
  const START_Z = -560;
  const body = bodyAt(Kind.hornet, 0, 100, START_Z);
  let input = noInput();
  for (let i = 0; i < 12000; i++) {
    if (i % 30 === 0) {
      const heading = rng.range(0, 6.28);
      // a random direction with a slight pull back to the start
      input = {
        wx: Math.cos(heading) * 0.9 - body.x / 900,
        wy: rng.range(-0.6, 0.5),
        wz: Math.sin(heading) * 0.9 - (body.z - START_Z) / 900,
        yaw: heading,
        pitch: 0,
        btn: rng.int(8),
      };
    }
    step(body, input);
    world.nearest(body.x, body.y, body.z, nearest);
    assert.ok(nearest.d > -0.25, `step ${i}: ${nearest.d.toFixed(2)} surface ${nearest.tag}`);
  }
});

test('a bee that falls into the water gets out by struggling', () => {
  const body = bodyAt(Kind.bee, 950, 30, 800);
  step(body, { ...noInput(), wy: -1 }, 40);
  assert.ok(body.swim > 0);
  step(body, { ...noInput(), btn: Button.up, wy: 1 }, 60);
  assert.ok(body.swim === 0 && body.y > 30);
  takeoff(body);
});
