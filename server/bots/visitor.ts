// Bees that land in front of the entrance and want to get in. Those of the hive clean themselves while they wait. A robber
// that hides among them cannot stand still.
import { Act, Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { clamp } from '../../shared/rng.ts';
import { Surface } from '../../shared/world.ts';
import type { Brain } from './brain.ts';
import { type Errand, WAITING } from './guest.ts';

/** A point on the landing board. */
export type Post = readonly [x: number, y: number, z: number];

/** It comes down from this height above its post, lands when it is this near, and then walks until it is there, in cm. */
const APPROACH = 2;
const TOUCHDOWN = 5;
const ARRIVED = 2;
/** So far a robber runs to and fro, to the side and forwards, in cm, and how fast it turns round (1/s). */
const RESTLESS = { aside: 3, ahead: 1.5, pace: 2.4 } as const;

function runTo({ entity: { body, input } }: Brain, x: number, z: number) {
  input.wx = clamp(x - body.x, -1, 1);
  input.wy = 0;
  input.wz = clamp(z - body.z, -1, 1);
  input.btn = 0;
}

/** True when it is there. */
function comeTo(brain: Brain, [x, y, z]: Post): boolean {
  const { body, input } = brain.entity;
  const distance = Math.hypot(x - body.x, z - body.z);
  if (body.mode === Mode.fly) {
    brain.fly(x, y + APPROACH, z, 1, distance > 40, TOUCHDOWN);
    if (Math.hypot(distance, body.y - y) < TOUCHDOWN) input.btn = Button.use;
  } else if (body.tag !== Surface.fungus) brain.rise();
  else if (distance < ARRIVED) return true;
  else runTo(brain, x, z);
  return false;
}

export const waitCalmly =
  (post: Post): Errand =>
  (brain) => {
    if (brain.state !== WAITING && !comeTo(brain, post)) return;
    brain.stop();
    brain.state = WAITING;
    brain.entity.setAct(Act.groom);
  };

export const waitRestlessly =
  (post: Post): Errand =>
  (brain) => {
    if (brain.state !== WAITING && !comeTo(brain, post)) return;
    brain.state = WAITING;
    const turn = brain.game.time * RESTLESS.pace + brain.entity.id;
    runTo(brain, post[0] + Math.sin(turn) * RESTLESS.aside, post[2] + Math.cos(turn * 0.7) * RESTLESS.ahead);
  };
