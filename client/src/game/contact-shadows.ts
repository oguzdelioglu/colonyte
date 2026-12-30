// Soft shadows in the hive, where the sun does not reach.

import { Mode } from '../../../shared/actions.ts';
import { Kind } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import type { V3 } from '../engine/math.ts';
import { axisDistance, type OtherBody, type Others } from './others.ts';
import { isAnimal } from './pose.ts';

const RANGE = 26;
/** Shadows besides the one of the player. */
const MAX_OTHERS = 19;

const shadowRadius = (kind: number) => {
  if (kind === Kind.queen) return 0.8;
  return kind === Kind.hornet ? 1.15 : 0.62;
};

/** Returns x, y, z relative to the camera and the radius of every shadow: the player first, then the nearest bees. */
export function contactShadows(player: Body, others: Others, eye: V3): number[] {
  const shadows: number[] = [];
  const add = ({ x, y, z }: { x: number; y: number; z: number }, kind: number) =>
    shadows.push(x - eye.x, y - eye.y, z - eye.z, shadowRadius(kind));
  add(player, player.kind);
  const nearby: [number, OtherBody][] = [];
  for (const body of others.all()) {
    const distance = axisDistance(body.state, player);
    if (distance < RANGE && body.state.mode !== Mode.fly && !isAnimal(body.kind)) nearby.push([distance, body]);
  }
  nearby.sort((a, b) => a[0] - b[0]);
  for (const [, body] of nearby.slice(0, MAX_OTHERS)) add(body.state, body.kind);
  return shadows;
}
