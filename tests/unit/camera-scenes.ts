// The situations in which the follow camera is tested. Each scene plays on a fresh rig.

import { wrapPi } from '../../client/src/engine/math.ts';
import { Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { HIVE, NEST, oakRadius, Surface, treeRadius } from '../../shared/world.ts';
import { type CameraRig, type Point, world } from './camera-rig.ts';

type Scene = (rig: CameraRig) => void;

// ---- places ----

export const inAir = (x: number, z: number, height: number): Point => [x, world.height(x, z) + height, z];
export const ON_GROUND: Point = [210, world.height(210, 120) + 0.4, 120];

const broadleafTree = world.trees.find(
  (tree) => !tree.pine && tree.r > 14 && Math.abs(tree.x) < 1700 && Math.abs(tree.z) < 1700,
)!;
/** A point beside the trunk of the tree, `gap` away from the bark. */
const besideTrunk = (height: number, angle: number, gap: number): Point => {
  const radius = treeRadius(broadleafTree.r, broadleafTree.h, height) + gap;
  return [
    broadleafTree.x + Math.cos(angle) * radius,
    broadleafTree.y + height,
    broadleafTree.z + Math.sin(angle) * radius,
  ];
};
/** A point on the bark of the hive tree. */
export const onHiveTree = (height: number, angle: number): Point => {
  const radius = oakRadius(height) + 1;
  return [HIVE.x + Math.cos(angle) * radius, world.hiveY - HIVE.chamberY + height, HIVE.z + Math.sin(angle) * radius];
};
/** A point just above a cell of the comb. */
export const onComb = (cell: number): Point => {
  const [x, y, z, normalX] = world.cell(cell) as [number, number, number, number];
  return [x + normalX * 0.5, y, z];
};
export const MIDDLE_OF_COMB = 2400;
const EDGE_OF_COMB = 30;

// ---- repeated movements ----

/** Flies back up whenever the body has landed. */
const stayInAir = (rig: CameraRig) => {
  rig.input.buttons = rig.body.mode === Mode.fly ? 0 : Button.up;
};
/** Walks up to an object from the east and looks around there. */
const walkUpTo =
  (surface: number, index = 0): Scene =>
  (rig) => {
    const box = world.prims.filter((prim) => prim.tag === surface)[index]!;
    const x = box.x1 + 1.5;
    const z = (box.z0 + box.z1) / 2;
    rig
      .put(x, world.height(x, z) + 0.4, z, Mode.walk)
      .look(Math.PI / 2, -0.2)
      .move(1)
      .run(3)
      .lookAround(6, 1.2, 0.8);
  };

// ---- longer scenes ----

const landOnFlower: Scene = (rig) => {
  const flower = world.flowers.find(
    (candidate) =>
      candidate.species === 3 &&
      !world.prims.find((prim) => prim.tag === Surface.flower && prim.ref === candidate.id)?.off,
  )!;
  rig
    .put(flower.x + 14, flower.y + 7, flower.z + 14)
    .look(Math.PI / 4, -0.4)
    .move(1)
    .run(0.5)
    .move(1, 0, Button.use)
    .run(2.2)
    .move(0)
    .lookAround(5, 1)
    .move(0, 0, Button.up)
    .run(0.4)
    .move(0)
    .run(1.2);
};

const enterHive: Scene = (rig) => {
  const [gateX, gateY, gateZ] = world.gate(40);
  const { input, body } = rig;
  rig
    .put(gateX, gateY + 1, gateZ)
    .look(0, 0)
    .move(0.8)
    .run(2.4, (_elapsed, dt) => {
      // steers back to the middle of the tunnel
      const strength = Math.min(1, 4 * dt);
      input.pitch += ((gateY - body.y) * 0.05 - input.pitch) * strength;
      input.yaw += ((body.x - gateX) * 0.08 - input.yaw) * strength;
    })
    .move(0)
    .run(0.6)
    .run(4, (elapsed, dt) => {
      input.yaw = wrapPi(input.yaw + (elapsed < 1.6 ? 2 : 0) * dt);
      input.forward = elapsed > 1.7 ? 0.8 : 0;
    });
};

const walkInTunnel: Scene = (rig) => {
  const [x, y, z] = world.gate(-6);
  rig
    .put(x, y - 3, z, Mode.walk)
    .look(Math.PI, 0)
    .move(0.6)
    .run(3)
    .lookAround(5, 1.2, 0.8);
};

const leaveCell: Scene = (rig) => {
  const [x, y, z, normalX] = world.cell(MIDDLE_OF_COMB) as [number, number, number, number];
  rig.put(x - normalX * 0.5, y, z, Mode.cell);
  Object.assign(rig.body, { nx: normalX, ny: 0, hx: normalX, hy: 0, hz: 0 });
  rig
    .look((normalX * Math.PI) / 2)
    .run(1.2)
    .put(x + normalX * 0.6, y, z, Mode.walk)
    .run(2);
};

const landAndTakeOff: Scene = (rig) => {
  rig.put(...inAir(210, 120, 12)).look(0.4, -0.5);
  for (let round = 0; round < 3; round++) rig.move(1).run(1.4).move(1, 0, Button.up).run(0.35);
};

export const SCENES: Record<string, Scene> = {
  'looking around on the ground': (rig) =>
    rig
      .put(...ON_GROUND, Mode.walk)
      .look(0.4)
      .move(1)
      .lookAround(9),
  'looking around on the trunk': (rig) =>
    rig
      .put(...onHiveTree(150, 0.6), Mode.walk)
      .look()
      .move(1)
      .lookAround(9),
  'running around the trunk': (rig) =>
    rig
      .put(...besideTrunk(60, 0.2, 0.5), Mode.walk)
      .look()
      .move(0, 1, Button.sprint)
      .run(8),
  'looking around on the comb': (rig) =>
    rig
      .put(...onComb(MIDDLE_OF_COMB), Mode.walk)
      .look()
      .move(0.5)
      .lookAround(9),
  'edge of the comb': (rig) =>
    rig
      .put(...onComb(EDGE_OF_COMB), Mode.walk)
      .look()
      .move(-1, 0, Button.sprint)
      .run(5),
  'ceiling of the hive': (rig) =>
    rig
      .put(HIVE.x + 10, world.hiveY + HIVE.hy - 1, HIVE.z + 10, Mode.walk)
      .look(0.3, 0.5)
      .move(0.6)
      .lookAround(9),
  'landing on a flower': landOnFlower,
  'landing on the ground and taking off': landAndTakeOff,
  'landing with the back to the trunk': (rig) =>
    rig
      .put(...besideTrunk(50, 1.1, 6))
      .look(Math.atan2(-Math.cos(1.1), -Math.sin(1.1)), -0.1)
      .run(0.8)
      .move(0, 0, Button.use)
      .run(2)
      .move(0)
      .run(1.2),
  'turning right at the trunk': (rig) =>
    rig.put(...besideTrunk(40, 2, 2.2)).run(8, (elapsed, dt) => {
      rig.input.yaw = wrapPi(rig.input.yaw + 1.6 * dt);
      rig.input.pitch = 0.25 * Math.sin(elapsed);
      stayInAir(rig);
    }),
  'turning with the trunk behind': (rig) =>
    rig.put(...besideTrunk(45, 0.7, 5)).run(8, (elapsed, dt) => {
      rig.input.yaw = wrapPi(rig.input.yaw + 3.4 * dt);
      rig.input.pitch = 0.3 * Math.sin(elapsed * 0.9);
    }),
  'looking around while hovering': (rig) =>
    rig
      .put(...inAir(300, 100, 60))
      .look(0.4, 0)
      .lookAround(9),
  'looking around in flight': (rig) =>
    rig
      .put(...inAir(300, 100, 160))
      .look(0.4, 0)
      .move(1)
      .lookAround(9, 0.9),
  'sharp turns': (rig) =>
    rig
      .put(...inAir(300, 100, 90))
      .look(0, 0)
      .move(1, 0, Button.sprint)
      .run(6, (elapsed, dt) => {
        const isTurning = elapsed % 3 > 1.6 && elapsed % 3 < 2;
        if (isTurning) rig.input.yaw = wrapPi(rig.input.yaw + 4 * dt);
      }),
  'flying sideways': (rig) =>
    rig
      .put(...inAir(300, 100, 90))
      .look(0, 0)
      .run(4, (elapsed) => {
        rig.move(0, elapsed % 2 < 1 ? 1 : -1, Button.sprint);
      }),
  'above the pond': (rig) =>
    rig
      .put(950, world.water(950, 800) + 1, 800)
      .look(0, 0)
      .move(0.4)
      .lookAround(9, 1.2, 1.1),
  'entering the hive': enterHive,
  'walking in the tunnel': walkInTunnel,
  'flying inside the hive': (rig) =>
    rig
      .put(HIVE.x + 12, world.hiveY + 4, HIVE.z + 26)
      .look(0.2, 0)
      .move(0.35)
      .run(8, (elapsed, dt) => {
        rig.input.yaw = wrapPi(rig.input.yaw + 1.3 * dt);
        rig.input.pitch = 0.7 * Math.sin(elapsed * 0.8);
        stayInAir(rig);
      }),
  'leaving the cell': leaveCell,
  'under a mushroom': walkUpTo(Surface.shroom),
  'beside a pot': walkUpTo(Surface.pot),
  'beside a stone': walkUpTo(Surface.stone, 3),
  'inside the nest': (rig) =>
    rig
      .put(NEST.x, world.nestY - 12, NEST.z, Mode.walk)
      .look(0.5, -0.2)
      .move(1)
      .lookAround(9),
};

/** With an object right behind the bee the camera cannot help coming close. */
export const TIGHT_SCENES = new Set([
  'landing with the back to the trunk',
  'turning right at the trunk',
  'under a mushroom',
]);
