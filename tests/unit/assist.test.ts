// Aids for attacking and landing: they reach the target in any wind and with any load.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Assist } from '../../client/src/game/assist.ts';
import type { GameClient } from '../../client/src/game/game.ts';
import type { Threat } from '../../client/src/game/threat.ts';
import { Mode } from '../../shared/actions.ts';
import { Button, DT, Kind, MOVE } from '../../shared/constants.ts';
import { type MoveEnv, newBody, stepMove } from '../../shared/move.ts';
import { COBWEB } from '../../shared/scenes.ts';
import { Surface, World } from '../../shared/world.ts';

/** Others are drawn this much behind the server (s). */
const VIEW_DELAY = 0.12;
/** Reach of the sting on the server (cm). */
const STING_REACH = 2.9;
const WINDS = [
  [0, 0],
  [8, 0],
  [-7.5, 3],
  [0, -12],
  [14, 14],
] as const;
const LOADS = [1, 0.7];

const world = new World();

/** A bee above the meadow with an assist and nothing else of the game. */
function flyingBee(speed: number, [windX, windZ]: readonly [number, number]) {
  const body = newBody(Kind.bee);
  const env: MoveEnv = { world, speed, windX, windZ, canFly: true, dash: 0, isTwice: false };
  const input = { buttons: 0, yaw: 0, pitch: 0, secondsSinceLook: 1 };
  const game = {
    world,
    input,
    predictor: { env },
    self: { kind: Kind.bee, hp: 100, energy: 90, flags: 0 },
    guide: { duty: null, step: null },
    threats: { list: [] },
  };
  const assist = new Assist(game as unknown as GameClient);
  const tick = () => {
    const wish = [0, 0, 0];
    const btn = assist.steer(wish, input.buttons, body, DT);
    const [wx, wy, wz] = wish as [number, number, number];
    stepMove(body, { wx, wy, wz, yaw: input.yaw, pitch: input.pitch, btn }, env, DT);
    return btn;
  };
  return { body, input, game, assist, tick };
}

const eachCase = (check: (load: number, wind: readonly [number, number], label: string) => void) => {
  for (const load of LOADS) for (const wind of WINDS) check(load, wind, `load ${load}, wind ${wind}`);
};

/** The server lets a player hit what is in this cone around the view (smallest cosine). */
const CONE = -0.4;

for (const [name, start] of [
  ['from afar', { x: -300, y: 63, z: 300 }],
  ['after flying past it', { x: -295, y: 66, z: 274 }],
] as const)
  test(`attack ${name}: the bee gets into reach of an enemy that drifts with the wind, and keeps it in front`, () => {
    eachCase((load, wind, label) => {
      const { body, input, game, assist, tick } = flyingBee(load, wind);
      Object.assign(body, start);
      const foe = { id: 7, kind: 'hornet', x: -295, y: 66, z: 276, distance: 0 } as Threat;
      const [vx, vz] = wind;
      Object.assign(game, { seen: () => ({ vx, vy: 0, vz }) });
      assist.foe = foe;
      input.buttons = Button.attack;
      let farthest = 0;
      let smallestCosine = 1;
      for (let i = 0; i < 180; i++) {
        foe.x += vx * DT;
        foe.z += vz * DT;
        foe.distance = Math.hypot(foe.x - body.x, foe.y - body.y, foe.z - body.z);
        tick();
        const [x, y, z] = [foe.x + vx * VIEW_DELAY - body.x, foe.y - body.y, foe.z + vz * VIEW_DELAY - body.z];
        const onServer = Math.hypot(x, y, z);
        if (i < 90) continue;
        farthest = Math.max(farthest, onServer);
        const along = -Math.sin(input.yaw) * x - Math.cos(input.yaw) * z;
        smallestCosine = Math.min(
          smallestCosine,
          (along * Math.cos(input.pitch) + y * Math.sin(input.pitch)) / onServer,
        );
      }
      assert.ok(farthest < STING_REACH, `${label}: ${farthest.toFixed(1)} cm away`);
      assert.ok(smallestCosine > CONE, `${label}: cosine ${smallestCosine.toFixed(2)}`);
    });
  });

const flower = world.flowers.find(({ x, y, z }) => y - world.height(x, z) > 14 && Math.hypot(x, z) < 900)!;

test('landing: the bee lands on the chosen flower in any wind', () => {
  eachCase((load, wind, label) => {
    const { body, input, assist, tick } = flyingBee(load, wind);
    Object.assign(body, { x: flower.x + 5, y: flower.y + 9, z: flower.z + 18 });
    assist.spot = {
      id: flower.id,
      x: flower.x,
      y: flower.y,
      z: flower.z,
      nx: 0,
      ny: 1,
      nz: 0,
      distance: 20,
    } as NonNullable<Assist['spot']>;
    input.buttons = Button.use;
    for (let i = 0; i < 150 && body.mode === Mode.fly; i++) tick();
    assert.equal(body.mode, Mode.walk, `${label}: still in the air`);
    assert.equal(body.tag, Surface.flower, label);
    assert.ok(Math.hypot(body.x - flower.x, body.z - flower.z) < 6 + MOVE[Kind.bee]!.stand, label);
  });
});

test('at a web the key belongs to the threads: the bee does not land on the flower beside it', () => {
  const press = (distanceToThread: number) => {
    const { body, input, game, assist, tick } = flyingBee(1, [0, 0]);
    // it looks down at the flower, which is too far away for the rules of movement to lead it there by themselves
    Object.assign(body, { x: flower.x, y: flower.y + 13, z: flower.z + 13 });
    input.pitch = -Math.PI / 4;
    const at = [body.x + distanceToThread, body.y, body.z, COBWEB.reach];
    Object.assign(game, { net: { flowers: null }, guide: { duty: { k: 'cobweb', part: 'cut', at }, step: null } });
    input.buttons = Button.use;
    let sent = 0;
    for (let i = 0; i < 60 && body.mode === Mode.fly; i++) {
      assist.update(DT, body);
      sent |= tick();
    }
    return { mode: body.mode, sent };
  };
  assert.deepEqual(press(12), { mode: Mode.fly, sent: Button.use }, 'the server hears of the press');
  assert.equal(press(60).mode, Mode.walk, 'away from the web it lands as always');
});
