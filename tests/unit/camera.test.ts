// The follow camera with real movement in the real world: the bee stays in view, the camera does not enter objects,
// does not jump and does not tremble.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wrapPi } from '../../client/src/engine/math.ts';
import { ChaseCam } from '../../client/src/game/camera.ts';
import { Predictor } from '../../client/src/game/predict.ts';
import { Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import type { SelfState } from '../../shared/protocol.ts';
import { CameraRig, type RigSetup, rootMeanSquare, world } from './camera-rig.ts';
import { inAir, ON_GROUND, onComb, onHiveTree, SCENES, TIGHT_SCENES } from './camera-scenes.ts';

const SETUPS: Record<string, RigSetup> = {
  desktop: {},
  'upright phone': { aspect: 0.46 },
  'farthest camera': { reach: 1.9 },
  'closest camera': { reach: 0.55 },
  hornet: { kind: 1 },
  '30 frames/s': { fps: 30 },
};
/** Allowed shares of the frames of a scene, in percent. */
const MAX_OUT_OF_VIEW = 2.5;
const MAX_HIDDEN = 0.5;
const MAX_TOO_CLOSE = 1;
const MAX_TOO_CLOSE_WHEN_TIGHT = 30;

for (const [setupName, setup] of Object.entries(SETUPS)) {
  test(`camera (${setupName}): bee in view, nothing in between, no jumps`, () => {
    const problems: string[] = [];
    for (const [sceneName, play] of Object.entries(SCENES)) {
      const rig = new CameraRig(setup);
      play(rig);
      const percentOfFrames = (count: number) => (100 * count) / rig.frames;
      const outOfView = percentOfFrames(rig.framesOutOfView);
      const hidden = percentOfFrames(rig.framesHidden);
      const tooClose = percentOfFrames(rig.framesTooClose);
      const tooCloseLimit = TIGHT_SCENES.has(sceneName) ? MAX_TOO_CLOSE_WHEN_TIGHT : MAX_TOO_CLOSE;
      if (
        outOfView > MAX_OUT_OF_VIEW ||
        hidden > MAX_HIDDEN ||
        rig.framesInsideObject ||
        rig.jumps ||
        tooClose > tooCloseLimit
      )
        problems.push(
          `${sceneName}: out of view ${outOfView.toFixed(1)}%, hidden ${hidden.toFixed(1)}%, ` +
            `inside an object ${rig.framesInsideObject} frames, ` +
            `jumps ${rig.jumps} (largest ${rig.largestJump.toFixed(2)}×), too close ${tooClose.toFixed(1)}%`,
        );
    }
    assert.deepEqual(problems, []);
  });
}

test('camera: in straight flight the bee does not tremble on the screen, even with uneven frame times', () => {
  const rig = new CameraRig({})
    .put(...inAir(300, 1200, 120))
    .look(0, 0)
    .move(1, 0, Button.sprint)
    .run(3);
  rig.screenPath.length = 0;
  rig.run(4);
  assert.ok(rig.jitter() < 0.05, `${rig.jitter().toFixed(3)} pixels`);
});

test('camera: leaves the view alone in the air, writes its limit into the input while walking', () => {
  const flying = new CameraRig({}).put(...inAir(300, 100, 60));
  for (const pitch of [-1.5, -0.7, 0, 0.8, 1.45]) {
    flying.look(1, pitch).run(0.4);
    const { input } = flying;
    assert.ok(
      Math.abs(input.pitch - pitch) < 1e-9 && Math.abs(input.yaw - 1) < 1e-9,
      `in the air ${pitch} → ${input.pitch}`,
    );
  }
  const walking = new CameraRig({})
    .put(...ON_GROUND, Mode.walk)
    .look(0.4, 1.45)
    .run(1.5);
  assert.ok(walking.input.pitch < 1.2 && walking.input.pitch > 0.2, `looking up on the ground ${walking.input.pitch}`);
  const { yaw } = walking.input;
  walking.run(0.5);
  assert.ok(Math.abs(wrapPi(walking.input.yaw - yaw)) < 1e-6);
});

test('camera: comes to rest at the same place at 30 and 120 frames per second', () => {
  const [slow, fast] = [30, 120].map(
    (fps) =>
      new CameraRig({ fps })
        .put(...onHiveTree(150, 0.6), Mode.walk)
        .look()
        .move(1)
        .run(1.5)
        .move(0)
        .run(1.5).cameraOffset,
  );
  assert.ok(Math.hypot(...slow!.map((value, axis) => value - fast![axis]!)) < 0.25, JSON.stringify([slow, fast]));
});

test('camera: while the bee is carried, the rare positions from the server do not make the picture tremble', () => {
  const SERVER_UPDATE_S = 1 / 15;
  const predictor = new Predictor(world);
  const chase = new ChaseCam();
  const { cam } = chase;
  const look = { yaw: 0.3, pitch: -0.2 };
  const carriedTo = (time: number) => ({
    x: 200 + 45 * time,
    y: 130 + 4 * Math.sin(time),
    z: 300 + 14 * Math.sin(time * 0.8),
  });
  /** Horizontal position of the bee on a 1920 pixel wide screen. */
  const screenX: number[] = [];
  let time = 0;
  let nextUpdate = 0;
  while (time < 5) {
    const dt = (0.8 + 0.4 * ((screenX.length * 0.618) % 1)) / 60;
    time += dt;
    if (time >= nextUpdate) {
      predictor.reconcile({
        ...carriedTo(nextUpdate),
        vx: 0,
        vy: 0,
        vz: 0,
        kind: 0,
        mode: Mode.held,
        nx: 0,
        ny: 1,
        nz: 0,
        hx: 0,
        hy: 0,
        hz: 1,
        air: 1,
        swim: 0,
        speed: 1,
        windX: 0,
        windZ: 0,
        flags: 1,
        ack: 0,
      } as SelfState);
      nextUpdate += SERVER_UPDATE_S;
    }
    predictor.update(
      dt,
      () => ({ wx: 0, wy: 0, wz: 0, yaw: 0, pitch: 0, btn: 0 }),
      () => {},
    );
    const bee = predictor.view;
    chase.update(bee, look, dt, world, 0.4, 0, 16 / 9);
    cam.aspect = 16 / 9;
    cam.update();
    screenX.push(cam.project(bee.x, bee.y, bee.z, 1920, 1080)![0]);
  }
  const settled = screenX.slice(120);
  const accelerations = settled.slice(2).map((x, i) => Math.abs(x - 2 * settled[i + 1]! + settled[i]!));
  const trembling = rootMeanSquare(accelerations);
  assert.ok(trembling < 3, `${trembling.toFixed(1)} pixels`);
});

test('camera: the default distance shows the surroundings; in the grass it looks from above', () => {
  const distance = (rig: CameraRig) => Math.hypot(...rig.cameraOffset);
  const flying = new CameraRig({})
    .put(...inAir(300, 100, 90))
    .look(0.4)
    .run(2);
  const onTheComb = new CameraRig({})
    .put(...onComb(2400), Mode.walk)
    .look()
    .run(2);
  const onTheGround = new CameraRig({})
    .put(...ON_GROUND, Mode.walk)
    .look(0.4)
    .run(3);
  assert.ok(distance(flying) > 7.5 && distance(flying) < 10, `flying ${distance(flying)}`);
  assert.ok(distance(onTheComb) > 6 && distance(onTheComb) < 9, `comb ${distance(onTheComb)}`);
  const [, heightAboveBee] = onTheGround.cameraOffset;
  assert.ok(heightAboveBee > 3.4, `height above the ground bee ${heightAboveBee}`);
  assert.ok(
    Math.abs(onTheGround.input.pitch + 0.12) < 0.02,
    'the tilt on the ground does not change the view of the player',
  );
});
