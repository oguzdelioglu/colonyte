// The movement of bees, hornets and the queen. The server and the prediction of the client run the same code, so equal
// input leads to exactly equal results. The ways of moving are in ./move.
import { Mode } from './actions.ts';
import { Button, MOVE } from './constants.ts';
import type { Body, MoveEnv, MoveInput } from './move/body.ts';
import { stepDance } from './move/dance.ts';
import { startDash, stepFlight } from './move/flight.ts';
import { stepLimp } from './move/limp.ts';
import { stepWalk } from './move/walk.ts';
import { readWish, type Wish } from './move/wish.ts';

export {
  type Body,
  CLIMB_FACTOR,
  copyBody,
  lookDir,
  type MoveEnv,
  type MoveInput,
  newBody,
  takeoff,
} from './move/body.ts';
export { DANCE, danceDir, danceRun } from './move/dance.ts';
export { readWind } from './move/flight.ts';
export { wishFrom } from './move/wish.ts';

/** Largest value of the time in the air (s). */
const MAX_AIR_S = 9;

const wish: Wish = { x: 0, y: 0, z: 0, strength: 0 };

/** Moves a body by one step of `dt` seconds. */
export function stepMove(body: Body, input: MoveInput, env: MoveEnv, dt: number) {
  const { mode } = body;
  // Others move these bodies: whoever holds them, or the cell or hornet they are in or on.
  if (mode === Mode.held || mode === Mode.cell || mode === Mode.cling || mode === Mode.grapple) return;
  if (mode === Mode.dance) {
    stepDance(body, dt);
    return;
  }
  const spec = MOVE[body.kind]!;
  readWish(input, wish);
  body.air = Math.min(body.air + dt, MAX_AIR_S);
  body.dash = Math.max(0, body.dash - dt);
  body.rush = Math.max(0, body.rush - dt);
  if (mode === Mode.down || mode === Mode.dead) {
    stepLimp(body, spec, env, dt);
    return;
  }
  const inside = Math.max(env.world.inHive(body.x, body.y, body.z), env.world.inNest(body.x, body.y, body.z));
  if (input.btn & Button.dash && canDash(body, env, inside)) startDash(body, spec, input, wish, env);
  // A dash makes a walking body take off, so the mode is read again.
  if (body.mode === Mode.fly) stepFlight(body, spec, input, wish, env, inside, dt);
  else stepWalk(body, spec, input, wish, env, inside, dt);
}

const isRecharged = (body: Body, env: MoveEnv) => body.rush <= 0 && body.dash <= (env.isTwice ? env.dash : 0);

const canDash = (body: Body, env: MoveEnv, inside: number) =>
  isRecharged(body, env) && env.dash > 0 && env.canFly && inside < 0.4 && body.swim <= 0;
