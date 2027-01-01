// The way of a queen who moves out with half of her colony: out of the entrance, a rest on the bark until all have
// gathered around her, and the flight to a hollow tree. She only flies on while somebody is with her.
import { Mode } from '../../shared/actions.ts';
import type { Hollow, SwarmStage } from '../../shared/hollows.ts';
import { HIVE, Hit, Surface, type World } from '../../shared/world.ts';
import type { Brain } from './brain.ts';

type Point = [x: number, y: number, z: number];

/** So long the swarm hangs beside the entrance (s). */
const GATHERING_SECONDS = 20;
/** Where that is: angle around the trunk, away from the entrance, and height above it (cm). */
const PERCH_ANGLE = 0.62;
const PERCH_LIFT = 13;
const BELOW_BARK = 3;
/** Distance from the trunk on the way around the tree, and height above the entrance (cm). */
const WAY_ROUND = 124;
const WAY_LIFT = 46;
/** Last point before the hole, in front of it (cm). */
const APPROACH = 34;
/** Near enough to a point of the way, and to the hole (cm). */
const PASSED = 16;
const ENTERED = 4;
/** Speed compared with her usual flight, alone with her bees and when hornets are at her. */
const PACE = 1.15;
const PACE_UNDER_ATTACK = 0.5;
/** She waits in the air within so many cm. */
const HOVERING = 24;

const bark = new Hit();

export class Journey {
  stage: SwarmStage = 'leaving';
  /** Somebody is with her. */
  isEscorted = false;
  isAttacked = false;
  /** 0..1: how much of the flight lies behind her. */
  share = 0;
  private readonly perch: Point;
  private readonly route: readonly Point[];
  /** the way from each point of the route to its end */
  private readonly rest: readonly number[];
  private nextPoint = 1;
  private gatheringLeft = GATHERING_SECONDS;
  private waitingPlace: Point | null = null;

  constructor(world: World, home: Hollow) {
    const [, entranceY] = world.gate();
    const side = home.x < HIVE.x ? -1 : 1;
    this.perch = perchOn(world, side * PERCH_ANGLE);
    const [x, y, z] = this.perch;
    const inFront = (distance: number, lift: number): Point => [
      home.x + home.nx * distance,
      home.y + home.ny * distance + lift,
      home.z + home.nz * distance,
    ];
    this.route = [
      [x, y, z],
      [x + side * 34, y + 20, z + 44],
      [HIVE.x + side * WAY_ROUND, entranceY + WAY_LIFT, HIVE.z + 12],
      [HIVE.x + side * WAY_ROUND, entranceY + WAY_LIFT, HIVE.z - 112],
      inFront(APPROACH, 5),
      inFront(0.5, 0),
    ];
    this.rest = restOfWay(this.route);
  }

  get pace(): number {
    return this.isAttacked ? PACE_UNDER_ATTACK : PACE;
  }

  /** Writes the input of the queen. */
  follow(brain: Brain, dt: number) {
    if (this.stage === 'leaving') this.leave(brain);
    else if (this.stage === 'gathering') this.gather(brain, dt);
    else if (this.stage === 'flying') this.flyOn(brain);
    else brain.stop();
  }

  private leave(brain: Brain) {
    if (brain.leaveHive()) this.stage = 'gathering';
  }

  /** She sits down on the bark, and the swarm hangs around her like a beard. */
  private gather(brain: Brain, dt: number) {
    const { body } = brain.entity;
    if (body.mode !== Mode.walk) {
      const [x, y, z] = this.perch;
      brain.fly(x, y, z, 1, false, 12);
      return;
    }
    brain.stop();
    this.gatheringLeft -= dt;
    if (this.gatheringLeft > 0) return;
    this.stage = 'flying';
    brain.rise();
  }

  private flyOn(brain: Brain) {
    const { body } = brain.entity;
    const isNearEnd = this.nextPoint === this.route.length - 1;
    if (body.mode === Mode.walk) {
      if (isNearEnd) this.stage = 'arrived';
      else brain.rise();
      return;
    }
    if (!this.isEscorted) {
      this.waitingPlace ??= [body.x, body.y, body.z];
      const [x, y, z] = this.waitingPlace;
      brain.fly(x, y, z, 1, false, HOVERING);
      return;
    }
    this.waitingPlace = null;
    const [x, y, z] = this.route[this.nextPoint]!;
    const distance = brain.fly(x, y, z, 1, true, isNearEnd ? 12 : 1);
    this.share = Math.max(this.share, 1 - (distance + this.rest[this.nextPoint]!) / this.rest[0]!);
    if (isNearEnd) {
      if (distance < ENTERED) this.stage = 'arrived';
    } else if (distance < PASSED) this.nextPoint++;
  }
}

/** A point just below the bark at the height of the entrance: who flies there sits down on the trunk. */
function perchOn(world: World, angle: number): Point {
  const [, entranceY] = world.gate();
  const point: Point = [
    HIVE.x + Math.sin(angle) * (HIVE.r0 + 6),
    entranceY + PERCH_LIFT,
    HIVE.z + Math.cos(angle) * (HIVE.r0 + 6),
  ];
  world.nearest(...point, bark, Surface.flower);
  const depth = bark.d + BELOW_BARK;
  return [point[0] - bark.nx * depth, point[1] - bark.ny * depth, point[2] - bark.nz * depth];
}

function restOfWay(route: readonly Point[]): number[] {
  const rest = route.map(() => 0);
  for (let i = route.length - 2; i >= 0; i--) {
    const [x, y, z] = route[i]!;
    const [nextX, nextY, nextZ] = route[i + 1]!;
    rest[i] = rest[i + 1]! + Math.hypot(nextX - x, nextY - y, nextZ - z);
  }
  return rest;
}
