// Turns the state of a bee, hornet or queen into the input of its animation.

import { Mode } from '../../../shared/actions.ts';
import { Kind, MOVE } from '../../../shared/constants.ts';
import { climbedShare, hatchDepth } from '../../../shared/hatching.ts';
import { styleOf } from '../../../shared/lineage.ts';
import { unpackLook } from '../../../shared/protocol.ts';
import { FLOWERS, Hit, type World } from '../../../shared/world.ts';
import type { AnimInput } from '../bee/animator.ts';
import { SPECIES } from '../bee/crew.ts';
import { damp, type V3 } from '../engine/math.ts';
import type { Scene } from '../world/scene.ts';

/** Size of a worker bee, to which effects are scaled. */
const BEE_SCALE = 0.4;
const DEFAULT_POLLEN_COLOR: [number, number, number] = [0.62, 0.33, 0.03];
/** Time to landing of a body that is not about to land, in seconds. */
export const NOT_LANDING = 9;
/** Below this speed toward the surface a flying body does not land. */
const MIN_LANDING_SPEED = 0.6;

const ROBBER_TINT: [number, number, number] = [0.42, 0.34, 0.36];

const hit = new Hit();

/** Bees, hornets and queens are animated by the crew, all other kinds are drawn by the critters. */
export const isAnimal = (kind: number) => kind >= Kind.spider;

/** Size of a body, 1 for a worker bee. */
export const relativeSize = (kind: number, unknownScale = BEE_SCALE) => (MOVE[kind]?.scale ?? unknownScale) / BEE_SCALE;

export function modelOf(kind: number) {
  if (kind === Kind.hornet) return SPECIES.hornet;
  return kind === Kind.queen ? SPECIES.queen : SPECIES.bee;
}

export const pollenColorOf = (species: number) => FLOWERS[species]?.pollenColor ?? DEFAULT_POLLEN_COLOR;

/** Position, speed, surface normal (nx, ny, nz) and heading (hx, hy, hz) of a body. */
interface Posture {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  nx: number;
  ny: number;
  nz: number;
  hx: number;
  hy: number;
  hz: number;
  mode: number;
}

/** velocity: replaces the speed of the body, for example during a dance. */
export function setPose(input: AnimInput, body: Posture, velocity?: V3) {
  input.x = body.x;
  input.y = body.y;
  input.z = body.z;
  input.vx = velocity ? velocity.x : body.vx;
  input.vy = velocity ? velocity.y : body.vy;
  input.vz = velocity ? velocity.z : body.vz;
  input.mode = body.mode;
  if (body.mode === Mode.cell) input.emerged = climbedShare(hatchDepth(body));
  input.ux = body.nx;
  input.uy = body.ny;
  input.uz = body.nz;
  // the heading without its part along the normal
  const alongNormal = body.hx * body.nx + body.hy * body.ny + body.hz * body.nz;
  const x = body.hx - body.nx * alongNormal;
  const y = body.hy - body.ny * alongNormal;
  const z = body.hz - body.nz * alongNormal;
  const length = Math.hypot(x, y, z) || 1;
  input.fx = x / length;
  input.fy = y / length;
  input.fz = z / length;
}

/** Load, age and wear of another bee, from the packed value of the snapshot. */
export function setLook(input: AnimInput, packedLook: number) {
  const look = unpackLook(packedLook);
  input.pollen = look.pollen;
  input.nectar = look.nectar;
  input.age = look.age;
  input.wet = look.wet;
  input.heat = look.heat;
  input.dust = look.dust;
  input.wear = look.wear;
  input.pollenColor = pollenColorOf(look.pollenSp);
}

/** What a player has chosen to wear, packed as in the snapshot. */
export function wear(input: AnimInput, style: number) {
  input.shimmer = styleOf(style, 'shimmer');
  input.flower = styleOf(style, 'flower');
}

/** Robbers have lost their hair in many fights: they are dark and shiny. */
export function setRobberLook(input: AnimInput) {
  input.age = 1;
  input.dust = 0;
  input.tint = ROBBER_TINT;
}

/** Estimates when a flying body touches the nearest surface: the legs reach out in time. */
export function setTimeToLanding(input: AnimInput, world: World, standHeight: number) {
  if (input.mode !== Mode.fly) {
    input.secondsToLanding = 0;
    return;
  }
  world.nearest(input.x, input.y, input.z, hit);
  const speed = -(input.vx * hit.nx + input.vy * hit.ny + input.vz * hit.nz);
  input.secondsToLanding = speed > MIN_LANDING_SPEED ? Math.max(0, hit.d - standHeight) / speed : NOT_LANDING;
}

/** A bee on a flower swings with it; the change is soft when it lands and takes off. */
export class FlowerSway {
  private weight = 0;
  private flower = -1;
  private readonly offset = [0, 0];

  /** flower: number of the flower below the bee, or -1. */
  apply(input: AnimInput, scene: Scene, time: number, flower: number, dt: number) {
    const isOnFlower = flower >= 0;
    if (isOnFlower) this.flower = flower;
    this.weight += ((isOnFlower ? 1 : 0) - this.weight) * damp(isOnFlower ? 7 : 12, dt);
    if (this.weight < 0.004 || this.flower < 0) {
      input.sx = 0;
      input.sy = 0;
      input.sz = 0;
      return;
    }
    scene.flowers.sway(this.flower, time, scene.wind, this.offset);
    input.sx = this.offset[0]! * this.weight;
    input.sy = 0;
    input.sz = this.offset[1]! * this.weight;
  }
}
