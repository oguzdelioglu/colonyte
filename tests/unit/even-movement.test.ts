// The inputs of a player arrive unevenly over a bad connection. The others must see an even flight all the same.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mode } from '../../shared/actions.ts';
import { DT, Kind } from '../../shared/constants.ts';
import { unpackPosition } from '../../shared/protocol.ts';
import { createGame, Player, placeInAir } from './helpers.ts';

const TICKS = 150;
/** Until the bee flies at full speed and the usual delay is known. */
const START_TICKS = 90;

/** How many inputs reach the server in a tick, when every input is late by up to two ticks. */
function arrivals(random: () => number): number[] {
  const counts = new Array(TICKS + 4).fill(0);
  let latest = 0;
  for (let tick = 0; tick < TICKS; tick++) {
    latest = Math.max(latest, tick + Math.floor(random() * 3));
    counts[latest]++;
  }
  return counts;
}

/** Smallest and largest speed that others see (cm/s), and the way that the server and the others have measured. */
function fly(counts: number[]) {
  const game = createGame();
  const player = new Player(game).join();
  const { entity } = player;
  placeInAir(entity, -600, game.world.height(-600, 300) + 120, 300);
  Object.assign(player.input, { wx: 1, yaw: -Math.PI / 2 });
  let last = 0;
  let [slowest, fastest, farthest] = [Number.POSITIVE_INFINITY, 0, 0];
  for (let tick = 0; tick < TICKS; tick++) {
    Object.assign(entity, { energy: 95, heat: 37 });
    for (let i = 0; i < counts[tick]!; i++) player.sendInput(tick);
    game.step();
    entity.refresh();
    const x = unpackPosition(entity.net.px);
    if (tick > START_TICKS) {
      const speed = (x - last) / DT;
      slowest = Math.min(slowest, speed);
      fastest = Math.max(fastest, speed);
      farthest = Math.max(farthest, Math.abs(x - entity.body.x));
    }
    last = x;
  }
  assert.equal(entity.kind, Kind.bee);
  assert.equal(entity.body.mode, Mode.fly);
  return { slowest, fastest, farthest };
}

test('an even connection changes nothing', () => {
  const { slowest, fastest, farthest } = fly(new Array(TICKS).fill(1));
  assert.ok(fastest - slowest < 2, `${slowest.toFixed(1)} to ${fastest.toFixed(1)} cm/s`);
  assert.ok(farthest < 0.1, `${farthest.toFixed(2)} cm away from the real place`);
});

test('late inputs make nobody stop and jump on the screens of the others', () => {
  let seed = 11;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const { slowest, fastest, farthest } = fly(arrivals(random));
  const seen = `${slowest.toFixed(1)} to ${fastest.toFixed(1)} cm/s`;
  assert.ok(slowest > 35 && fastest < 65, seen);
  assert.ok(farthest < 5, `${farthest.toFixed(2)} cm away from the real place`);
});
