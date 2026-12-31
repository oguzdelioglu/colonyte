// The first flight begins between two combs, where nobody knows yet which way leads out. While the player does not look
// around, the view turns to the light of the entrance, so that flying forward is enough to get into the open.
import { Mode } from '../../../shared/actions.ts';
import type { Body } from '../../../shared/move.ts';
import { HIVE, type World } from '../../../shared/world.ts';
import { clamp, damp, smooth, wrapPi } from '../engine/math.ts';
import type { Input } from './input.ts';

/** The combs end this far in front of the middle of the hive, in cm. */
const COMB_EDGE = 17.2;
/** The way keeps this distance from the middle of the comb until its edge is passed. */
const DISTANCE_FROM_COMB = 3.4;
/** Here the tunnel of the entrance begins, and to this distance behind it the way leads. */
const TUNNEL_START = 28;
const BEHIND_ENTRANCE = 20;
/** The player's own look counts: the view does not move for this long after it, in seconds. */
const PAUSE_AFTER_LOOK = [0.7, 1.4] as const;
/** Radians per second. */
const FASTEST_TURN = 1.9;
/** The view stays a little above the direction of the way, so that the bee does not cover the light. */
const PITCH_SHARE = 0.85;
/** It does not look down more steeply than this, in radians. */
const STEEPEST_VIEW = -0.75;

export function turnToEntrance(input: Input, body: Body, world: World, dt: number) {
  // with one thumb on the stick the player turns as well
  if (input.lean || input.right) return;
  if (body.mode !== Mode.fly || world.inHive(body.x, body.y, body.z) < 0.35) return;
  const share = smooth(PAUSE_AFTER_LOOK[0], PAUSE_AFTER_LOOK[1], input.secondsSinceLook) * damp(3.2, dt);
  if (share <= 0) return;
  const [x, y, z] = nextPlace(body, world);
  const dx = x - body.x;
  const dy = y - body.y;
  const dz = z - body.z;
  const yaw = wrapPi(Math.atan2(-dx, -dz) - input.yaw);
  const pitch = Math.max(Math.atan2(dy, Math.hypot(dx, dz)) * PITCH_SHARE, STEEPEST_VIEW) - input.pitch;
  const most = FASTEST_TURN * dt;
  input.yaw = wrapPi(input.yaw + clamp(yaw * share, -most, most));
  input.pitch += clamp(pitch * share, -most, most);
}

/** First past the edge of the comb, then into the tunnel, then through the entrance. */
function nextPlace(body: Body, world: World): readonly [number, number, number] {
  const gate = world.gate(BEHIND_ENTRANCE);
  const depth = body.z - HIVE.z;
  if (depth < COMB_EDGE - 2) {
    const side = body.x < HIVE.x ? -1 : 1;
    return [HIVE.x + side * DISTANCE_FROM_COMB, gate[1], HIVE.z + TUNNEL_START];
  }
  return depth < TUNNEL_START - 2 ? [HIVE.x, gate[1], HIVE.z + TUNNEL_START + 6] : gate;
}
