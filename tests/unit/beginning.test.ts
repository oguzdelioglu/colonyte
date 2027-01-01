// The first minutes: the way out of the cell, the first flight at any time of the year, and flying in the cold.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Mode } from '../../shared/actions.ts';
import { Button, Kind, MOVE } from '../../shared/constants.ts';
import { HATCH, type HatchPose, hatchDepth, hatchPose, openingAt } from '../../shared/hatching.ts';
import { advance, createGame, MIDDLE_CELL, makeExperienced, Player } from './helpers.ts';

const STAND = MOVE[Kind.bee]!.stand;
const FRAMES_PER_SECOND = 60;
/** Fastest movement of the hatching bee, in cm per second. Without a jump it stays well below. */
const FASTEST_CLIMB = 3;

test('the way out of the cell has no jump, neither in place nor in direction, and ends on the comb', () => {
  const { world } = createGame({ bees: 1 });
  for (const cell of [MIDDLE_CELL, MIDDLE_CELL + 4800]) {
    const frames = Math.round(HATCH.seconds * FRAMES_PER_SECOND);
    const poseAt = (frame: number) => {
      const pose = {} as HatchPose;
      hatchPose(world.cell(cell), frame / frames, STAND, pose);
      return pose;
    };
    let before = poseAt(0);
    assert.ok(openingAt(hatchDepth(before)) < 0.01, 'the cap is closed at first');
    for (let frame = 1; frame <= frames; frame++) {
      const pose = poseAt(frame);
      const step = Math.hypot(pose.x - before.x, pose.y - before.y, pose.z - before.z);
      assert.ok(step * FRAMES_PER_SECOND < FASTEST_CLIMB, `cell ${cell} frame ${frame}: ${step}`);
      const turn = pose.hx * before.hx + pose.hy * before.hy + pose.hz * before.hz;
      assert.ok(turn > 0.995, `cell ${cell} frame ${frame}: turned at once`);
      assert.ok(Math.abs(Math.hypot(pose.nx, pose.ny, pose.nz) - 1) < 1e-6);
      before = pose;
    }
    assert.ok(Math.abs(hatchDepth(before) - STAND) < 1e-6, 'it stands on the comb');
    assert.equal(openingAt(hatchDepth(before)) > 0.99, true);
  }
});

test('one press is enough: the bee climbs out by itself after it has opened the cap', () => {
  const game = createGame({ bees: 2 });
  const player = new Player(game).join();
  const { entity: bee, input } = player;
  input.btn = Button.use;
  advance(game, 5, [player], () => bee.work >= HATCH.open);
  assert.equal(bee.body.mode, Mode.cell);
  input.btn = 0;
  const seconds = advance(game, 6, [player], () => bee.body.mode === Mode.walk);
  assert.ok(seconds < 5, `${seconds.toFixed(1)} s`);
});

test('the first lesson outside the cell is the first flight, by day, at night and in winter', () => {
  for (const season of [0.1, 1.5, 2.6, 3.05, 3.5, 3.9])
    for (const day of [0.02, 0.5, 0.9]) {
      const game = createGame({ bees: 2, season, day });
      const bee = new Player(game).join().entity;
      game.step();
      game.emerge(bee);
      assert.equal(bee.duty!.k, 'exit', `season ${season} time ${day}`);
    }
});

/** So much colder it is in a night of hard frost (°C), and so long it takes to come (s). */
const FROST = { drop: 9, comes: 120 };

/** Lets a bee hover in the open for this long, or until it can no longer fly. */
function hoverInWinter(day: number, wet: number, frost = 0) {
  const game = createGame({ bees: 1, season: 3.5, day });
  game.sky.frost = frost;
  if (frost) advance(game, FROST.comes);
  const player = new Player(game).join();
  const { entity: bee } = player;
  game.emerge(bee);
  // somebody who still learns does not get cold
  makeExperienced(bee);
  bee.duty = null;
  Object.assign(bee.body, { x: 300, y: 60, z: 900, mode: Mode.fly, vx: 0, vy: 0, vz: 0 });
  Object.assign(bee, { energy: 100, heat: 36, wet });
  const seconds = advance(game, 120, [player], () => {
    bee.wet = wet;
    bee.energy = Math.max(bee.energy, 40);
    bee.hp = 100;
    return !bee.canFly;
  });
  return { seconds, temperature: bee.heat, air: game.sky.temp };
}

test('a dry bee stays in the air in the middle of winter, a soaked one gets too cold in a night of frost', () => {
  const dry = hoverInWinter(0.5, 0);
  assert.ok(dry.seconds > 119, `dry: ${dry.seconds.toFixed(0)} s in ${dry.air.toFixed(0)}°C, ${dry.temperature}`);
  const night = hoverInWinter(0.03, 0);
  assert.ok(night.seconds > 119, `night: ${night.seconds.toFixed(0)} s in ${night.air.toFixed(0)}°C`);
  const wet = hoverInWinter(0.03, 0.75);
  assert.ok(wet.seconds > 119, `wet: ${wet.seconds.toFixed(0)} s in ${wet.air.toFixed(0)}°C`);
  const inFrost = hoverInWinter(0.9, 0.75, FROST.drop);
  const place = `in ${inFrost.air.toFixed(0)}°C, ${inFrost.temperature.toFixed(0)}°C`;
  assert.ok(inFrost.seconds > 20 && inFrost.seconds < 110, `wet in frost: ${inFrost.seconds.toFixed(0)} s ${place}`);
});
