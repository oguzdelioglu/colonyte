// Bees on a hornet and prey in its jaws: they sit on its body, and they stay there however fast it flies and turns.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Brain } from '../../server/bots.ts';
import { Mode } from '../../shared/actions.ts';
import { type Frame, nearestSeat, placeInJaws, placeOnHornet } from '../../shared/carrying.ts';
import { BALL, Kind } from '../../shared/constants.ts';
import { advance, createGame, Player } from './helpers.ts';

const level = (): Frame => ({ x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, hx: 0, hy: 0, hz: -1 });
const distanceBetween = (a: Frame, b: Frame) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

const seatOf = (index: number) => {
  const bee = level();
  placeOnHornet(bee, level(), index);
  return bee;
};

test('seats: every bee sits close to the body, belly inwards, and none sits inside another', () => {
  const bees = Array.from({ length: BALL.max }, (_, index) => seatOf(index));
  for (const [index, bee] of bees.entries()) {
    // distance from the axis of the hornet, which runs along z
    const distance = Math.hypot(bee.x, bee.y);
    assert.ok(distance > 0.55 && distance < 0.95, `seat ${index} is ${distance.toFixed(2)} cm from the axis`);
    assert.ok(bee.z > -1.1 && bee.z < 2.2, `seat ${index} lies along the body`);
    assert.ok(bee.nx * bee.x + bee.ny * bee.y > 0.5, `seat ${index} faces away from the hornet`);
    const slant = bee.nx * bee.hx + bee.ny * bee.hy + bee.nz * bee.hz;
    assert.ok(Math.abs(slant) < 1e-6, 'the heading lies in the surface');
    for (const other of bees.slice(0, index)) assert.ok(distanceBetween(bee, other) > 0.5);
  }
});

test('seats: a bee takes the free one next to it, and turns with the hornet', () => {
  const bee = { ...level(), x: 2, z: -0.4 };
  const first = nearestSeat(bee, level(), () => false);
  const second = nearestSeat(bee, level(), (seat) => seat === first);
  assert.ok(seatOf(first).x > 0.4, 'on the side the bee came from');
  assert.notEqual(second, first);
  assert.equal(
    nearestSeat(bee, level(), () => true),
    -1,
  );
  const turned = level();
  placeOnHornet(turned, { ...level(), hx: 1, hz: 0 }, first);
  assert.ok(turned.z > 0.4, 'a turn of the hornet carries the bee around');
});

test('whoever is carried is never left behind, whichever of the two is stepped first', () => {
  const game = createGame({ bees: 28 });
  const player = new Player(game).join({ kind: Kind.hornet });
  const hornet = player.entity;
  const bees = game.entities.filter((entity) => entity.isBee).slice(0, 7);
  for (const bee of bees) bee.bot = new Brain(game, bee, 'idle');
  Object.assign(hornet.body, { x: 60, y: game.world.height(60, -400) + 90, z: -400, mode: Mode.fly, air: 1 });
  const prey = bees.pop()!;
  for (const bee of bees) {
    bee.energy = 100;
    Object.assign(bee.body, { x: hornet.body.x + 1, y: hornet.body.y, z: hornet.body.z, mode: Mode.fly });
    game.combat.cling(bee, hornet);
  }
  hornet.holding = prey;
  prey.holder = hornet;
  prey.body.mode = Mode.held;
  // half of the bees come after the hornet in the list
  game.entities.reverse();
  Object.assign(player.input, { wz: -1, wx: 0.4 });

  const place = level();
  let farthest = 0;
  let fastest = 0;
  advance(game, 2, [player], (elapsed) => {
    hornet.energy = 90;
    player.input.yaw = elapsed * 2;
    const { body } = hornet;
    fastest = Math.max(fastest, Math.hypot(body.vx, body.vy, body.vz));
    for (const bee of hornet.clingers) {
      placeOnHornet(place, body, bee.seat);
      farthest = Math.max(farthest, distanceBetween(place, bee.body));
    }
    if (prey.holder) {
      placeInJaws(place, body, body.mode);
      farthest = Math.max(farthest, distanceBetween(place, prey.body));
    }
    return false;
  });
  assert.ok(hornet.clingers.size > 0);
  assert.ok(fastest > 10, `the hornet flies: ${fastest.toFixed(0)} cm/s`);
  assert.ok(farthest < 1e-6, `${farthest.toFixed(3)} cm away from its place`);
});
