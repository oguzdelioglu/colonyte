// The members of the family who are not here sleep in the corner of the family on the comb: around the seal like the petals
// of a flower, each in a bed of its own. Hornets have no bed in the hive. The sleepers exist only in this client, like the
// bees of `ambient.ts`: nobody can touch them, and where a real bee walks over them they fade.

import { Act, Mode } from '../../../shared/actions.ts';
import { Kind, MOVE } from '../../../shared/constants.ts';
import { BED_RADIUS, bedAngle, cornerCell, type Relative } from '../../../shared/family.ts';
import { type Actor, type Crew, SPECIES } from '../bee/crew.ts';
import { smooth } from '../engine/math.ts';
import type { Clearing } from './ambient.ts';
import type { GameClient } from './game.ts';
import { wear } from './pose.ts';

interface Point {
  x: number;
  y: number;
  z: number;
}
/** A sleeping member, and where it lies. */
export interface Sleeper extends Point {
  name: string;
}

/** Beds further away from the camera than this stay empty (cm). */
const RANGE = 80;
/** Nearer to a sleeper than this a real bee begins to cover it, and here it lies right over it (cm). */
const NEIGHBOR = 1.5;
const ON_TOP = 0.8;
/** What is left of a sleeper under somebody else. */
const COVERED_OPACITY = 0.25;
/** The bees of `ambient.ts` stay so far away from the seal: outside the ring of beds (cm). */
const CORNER_RADIUS = BED_RADIUS + 1.5;
/** Somebody who sleeps has done so for a while: the seconds since it began (s). */
const ASLEEP = 30;
/** Apart from those of all other bees in this client. */
const SEED = 500;

const isAsleep = ([, , id, kind]: Relative) => id === 0 && kind === Kind.bee;

export class Sleepers {
  /** Those of this frame. */
  readonly list: Sleeper[] = [];
  /** The corner of the family, while the camera is near it. */
  clearing: Clearing | null = null;
  private readonly game: GameClient;
  /** One for each bed that was ever needed. */
  private readonly actors = new Map<number, Actor>();

  constructor(game: GameClient) {
    this.game = game;
  }

  /** others: the real bees on the comb. */
  update(dt: number, player: Point, others: readonly Point[]) {
    this.list.length = 0;
    this.clearing = null;
    const { crew, world, family, cam } = this.game;
    if (!family.now) return;
    const [x, y, z, facing] = world.cell(cornerCell(family.now.corner)) as [number, number, number, number];
    const { pos } = cam.cam;
    if (Math.hypot(x - pos.x, y - pos.y, z - pos.z) > RANGE) return;
    const standing = x + facing * MOVE[Kind.bee]!.stand;
    this.clearing = { x: standing, y, z, radius: CORNER_RADIUS };
    for (const member of family.now.members) {
      if (!isAsleep(member)) continue;
      const [n, name, , , style] = member;
      const angle = bedAngle(n);
      const across = -facing * Math.sin(angle);
      const up = Math.cos(angle);
      const bed = {
        x: standing,
        y: y + up * BED_RADIUS,
        z: z + across * BED_RADIUS,
      };
      this.list.push({ ...bed, name });
      const actor = this.actorOf(n, crew);
      wear(actor.input, style);
      const nearest = Math.min(...[player, ...others].map((other) => distanceTo(other, bed)));
      actor.opacity = COVERED_OPACITY + (1 - COVERED_OPACITY) * smooth(ON_TOP, NEIGHBOR, nearest);
      this.lay(actor, bed, facing, [-up, -across], dt);
    }
  }

  private actorOf(n: number, crew: Crew): Actor {
    let actor = this.actors.get(n);
    if (!actor) {
      actor = crew.actor(SPECIES.bee, SEED + n * 1.71);
      actor.input.age = 0.35;
      this.actors.set(n, actor);
    }
    return actor;
  }

  /** Puts a sleeper to bed with its head towards the seal. */
  private lay(
    actor: Actor,
    { x, y, z }: Point,
    facing: number,
    [headingY, headingZ]: readonly [number, number],
    dt: number,
  ) {
    const { input } = actor;
    input.x = x;
    input.y = y;
    input.z = z;
    input.mode = Mode.walk;
    input.ux = facing;
    input.uy = 0;
    input.uz = 0;
    input.fx = 0;
    input.fy = headingY;
    input.fz = headingZ;
    input.act = Act.sleep;
    input.actT = ASLEEP;
    input.inside = 1;
    input.secondsToLanding = 0;
    const surface = x - facing * MOVE[Kind.bee]!.stand;
    this.game.crew.add(actor, dt, this.game.time, (_x, footY, footZ, out) => {
      out[0] = surface;
      out[1] = footY;
      out[2] = footZ;
      out[3] = facing;
      out[4] = 0;
      out[5] = 0;
    });
  }
}

const distanceTo = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
