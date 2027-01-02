// Bees that follow somebody: young ones on their first flight, or a lost one on her way home. Now and then one of them strays
// and has to be fetched back. What they do in the air is in ../bots/young.ts.
import { Kind } from '../../shared/constants.ts';
import { HIVE, Hit } from '../../shared/world.ts';
import { Brain } from '../bots.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** They are so much faster than others of their age: whoever flies ahead at full speed does not lose them at once. */
const EAGERNESS = 1.15;
/** They are as old as young bees are that see the sun for the first time, in bee days. */
const AGE = [6, 12] as const;
/** They come out of the entrance one behind the other, from this depth in the tunnel, in cm. */
const DEPTH = { first: 58, next: 3 } as const;
/** How far one strays, how high above the ground it is then, and the room around it, in cm. */
const STRAYING = { distance: [50, 72], height: 24, room: 14 } as const;
const MOST_TRIES = 12;

const surface = new Hit();

/** Young bees in the entrance of the hive, one behind the other. */
export function hatchlings(game: Game, count: number): Entity[] {
  const { rng, world } = game;
  const [x, y] = world.gate(0);
  return Array.from({ length: count }, (_, index) => {
    const bee = game.spawn(Kind.bee);
    Object.assign(bee, { isGuest: true, age: rng.range(...AGE), energy: 95, heat: 37 });
    Object.assign(bee.body, { x, y, z: HIVE.z + DEPTH.first - index * DEPTH.next });
    return bee;
  });
}

export class Brood {
  readonly game: Game;
  /** The one that has strayed. */
  stray: Entity | null = null;
  private readonly bees: readonly Entity[];

  constructor(game: Game, leader: Entity, bees: readonly Entity[]) {
    this.game = game;
    this.bees = bees;
    for (const [index, bee] of bees.entries()) {
      bee.bot = new Brain(game, bee, 'fledgling');
      bee.bot.outing = { leader, row: index, spot: null, home: null };
      bee.handicap = EAGERNESS;
    }
  }

  /** Somebody else flies ahead from now on. */
  follow(leader: Entity) {
    for (const { bot } of this.bees) if (bot?.outing) bot.outing.leader = leader;
  }

  /** Those that are still there. */
  get present(): Entity[] {
    return this.bees.filter((bee) => !bee.gone && bee.isOnFeet);
  }

  /** Whether all are within so many cm of the leader. */
  areNear({ body }: Entity, distance: number): boolean {
    return this.present.every((bee) => bee.distanceSquaredTo(body) < distance * distance);
  }

  /** One of them strays from the place where the leader is now. */
  loseOne({ body }: Entity): Entity | null {
    const bee = this.present.length ? this.game.rng.pick(this.present) : null;
    if (!bee) return null;
    bee.bot!.outing!.spot = this.findSpot(body);
    this.stray = bee;
    return bee;
  }

  /** In the open air, to one side. */
  private findSpot({ x, y, z }: Entity['body']): [number, number, number] {
    const { rng, world } = this.game;
    let spot: [number, number, number] = [x, y, z];
    for (let tries = 0; tries < MOST_TRIES; tries++) {
      const angle = rng.range(0, Math.PI * 2);
      const distance = rng.range(...STRAYING.distance);
      const spotX = x + Math.sin(angle) * distance;
      const spotZ = z + Math.cos(angle) * distance;
      const spotY = Math.max(y + rng.range(-14, 20), world.height(spotX, spotZ) + STRAYING.height);
      spot = [spotX, spotY, spotZ];
      world.nearest(...spot, surface);
      if (surface.d > STRAYING.room) return spot;
    }
    return spot;
  }

  /** Somebody has come to the one that has strayed, and it follows again. */
  fetch() {
    if (this.stray?.bot?.outing) this.stray.bot.outing.spot = null;
    this.stray = null;
  }

  /** The flight is over, and they go home: into the hive, or into the hole of a new home. */
  dismiss(home: readonly [x: number, y: number, z: number] | null = null) {
    for (const bee of this.bees) {
      bee.handicap = 1;
      if (bee.bot?.outing) Object.assign(bee.bot.outing, { leader: null, spot: null, home });
    }
  }
}
