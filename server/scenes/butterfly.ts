// A butterfly in the meadow, which flies in zigzag. Whoever is fast and looks ahead touches it, and it darts away. It needs no
// key. Everyone who shares the task chases the same one.
import { Kind } from '../../shared/constants.ts';
import { BUTTERFLY } from '../../shared/scenes.ts';
import { Hit } from '../../shared/world.ts';
import { touches } from '../combat/targeting.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { HAUNT, sendAway, startleInFlight } from '../wild/flutter.ts';
import type { Beast } from '../wild.ts';
import { findFlower } from './flowers.ts';
import { type Assignment, Scene, type Setting } from './types.ts';

/** It lives above flowers so far away from the bee, or from its home as long as it is still inside, in cm. */
const DISTANCE = [120, 420] as const;
/** From this distance on it is not enough any more to look ahead, in cm. */
const CHASE_DISTANCE = 110;
/** After a touch nobody can touch it again for a moment, in s. */
const GRACE_SECONDS = 1.1;
/** Around its flowers there is no web so near, in cm, and in the open air so much room. */
const SAFETY = { web: 190, room: 15 } as const;
/** Where it is looked for, as shares of the radius in which it flies. */
const SIDES = [
  [0, 0],
  [0.6, 0],
  [-0.6, 0],
  [0, 0.6],
  [0, -0.6],
] as const;
/** Experience for a touch. */
const XP = 1;

const surface = new Hit();

export class Butterfly extends Scene {
  readonly k = 'butterfly';
  private butterfly: Beast | null;
  private safeUntil = 0;

  constructor(setting: Setting) {
    super(setting);
    this.butterfly = invite(setting.game, setting.worker);
  }

  override step() {
    const { game, butterfly } = this;
    if (!butterfly || game.time < this.safeUntil) return;
    const { animal } = butterfly;
    const catcher = this.workers.find((worker) => touches(game, worker, animal, BUTTERFLY.reach));
    if (!catcher) return;
    this.safeUntil = game.time + GRACE_SECONDS;
    startleInFlight(butterfly, catcher.body);
    game.gain(catcher, 'forager', XP);
    this.tell('touched', { id: catcher.id, n: this.done + 1 });
    this.count(catcher);
  }

  /** When it is gone, there is another one. */
  override review(): boolean {
    const [worker] = this.workers;
    if (worker && (!this.butterfly || this.butterfly.animal.gone)) this.butterfly = invite(this.game, worker);
    return !!this.butterfly;
  }

  partOf(worker: Entity): Assignment {
    const animal = this.butterfly?.animal;
    const isNear = !!animal && worker.distanceSquaredTo(animal.body) < CHASE_DISTANCE ** 2;
    return { part: isNear ? 'chase' : 'find', foe: animal };
  }

  override end() {
    const { butterfly } = this;
    if (butterfly && !butterfly.animal.gone) sendAway(butterfly, this.workers[0]?.body ?? { x: 0, z: 0 });
  }
}

function invite(game: Game, worker: Entity): Beast | null {
  // young bees learn here how to fly
  const flower = findFlower(game, worker, DISTANCE, ({ x, z }) => hasRoom(game, x, z));
  if (!flower) return null;
  const { x, z } = flower;
  const position: [number, number, number] = [x, game.world.height(x, z) + HAUNT.high, z];
  const butterfly = game.wild.spawn(Kind.butterfly, game.world.zone(x, z), true, {
    position,
    normal: [0, 1, 0],
    flower: -1,
    isInAir: true,
  });
  if (!butterfly) return null;
  butterfly.animal.isGuest = true;
  butterfly.stateTimeLeft = 0;
  butterfly.progress = 0;
  return butterfly;
}

/** Whether it can fly to all sides, without water below and without a web. */
function hasRoom({ world }: Game, x: number, z: number): boolean {
  if (world.webs.some((web) => Math.hypot(web.x - x, web.z - z) < SAFETY.web)) return false;
  return SIDES.every(([aside, ahead]) => {
    const sideX = x + aside * HAUNT.radius;
    const sideZ = z + ahead * HAUNT.radius;
    const ground = world.height(sideX, sideZ);
    if (world.water(sideX, sideZ) > ground) return false;
    return world.nearest(sideX, ground + HAUNT.high, sideZ, surface).d > SAFETY.room;
  });
}
