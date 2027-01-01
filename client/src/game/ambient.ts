// The feeling of a crowd: extra bees that wander over the comb and fly in front of the entrance. They exist only in
// this client, make way for the player and the real bees, and nobody can interact with them.

import { Act, Mode } from '../../../shared/actions.ts';
import { MOVE } from '../../../shared/constants.ts';
import { COMB, COMB_BOTTOM, HIVE, type World } from '../../../shared/world.ts';
import { type Actor, type Crew, SPECIES } from '../bee/crew.ts';
import { clamp, damp, smooth, TAU } from '../engine/math.ts';

interface Point {
  x: number;
  y: number;
  z: number;
}
/** A round place on a comb side that the walkers leave free. */
export interface Clearing extends Point {
  radius: number;
}
/** A bee on the comb. It moves only up and down (y) and to the front and back (z). */
interface Walker {
  actor: Actor;
  /** Comb side it walks on: two per comb, the odd one faces +x. -1: not placed yet. */
  side: number;
  y: number;
  z: number;
  headingY: number;
  headingZ: number;
  targetY: number;
  targetZ: number;
  velocityY: number;
  velocityZ: number;
  speed: number;
  /** Seconds until it chooses a new target. */
  wait: number;
  act: number;
  actTime: number;
}
/** A bee on its way between the entrance and the meadow. */
interface Flyer {
  actor: Actor;
  /** Progress of the flight 0..1; from 1 on it waits. */
  progress: number;
  isLeaving: boolean;
  directionX: number;
  directionZ: number;
  climb: number;
  length: number;
  speed: number;
  /** Makes every flight wobble in its own way. */
  phase: number;
  wait: number;
  x: number;
  y: number;
  z: number;
}

/** A walker further away from the player than this moves to a new place. */
const WALKER_RANGE = 48;
const PLACEMENT_ATTEMPTS = 6;
const ENTRANCE_RANGE = 520;
/** Two bees are on the same comb side if their distances from it differ by less than this (cm). */
const SAME_SIDE = 1.2;
/** What the walkers do when they stand still. */
const PASTIMES = [Act.none, Act.clean, Act.nurse, Act.none, Act.groom, Act.fan, Act.nurse, Act.none];

const random = () => Math.random();
const randomPastime = () => PASTIMES[Math.floor(random() * PASTIMES.length)]!;
/** Direction in which a comb side faces. */
const facing = (side: number) => (side & 1 ? 1 : -1);
/** x of a comb side */
const surfaceOf = (side: number) => HIVE.x + ((side >> 1) - 1) * COMB.gap + facing(side) * COMB.halfT;
const isWithin = (clearing: Clearing | null, side: number, y: number, z: number) =>
  clearing !== null &&
  Math.abs(clearing.x - surfaceOf(side)) < SAME_SIDE &&
  Math.hypot(clearing.y - y, clearing.z - z) < clearing.radius;

const newWalker = (actor: Actor): Walker => ({
  actor,
  side: -1,
  y: 0,
  z: 0,
  headingY: 1,
  headingZ: 0,
  targetY: 0,
  targetZ: 0,
  velocityY: 0,
  velocityZ: 0,
  speed: 2,
  wait: 0,
  act: 0,
  actTime: 0,
});

export class Ambient {
  private readonly walkers: Walker[] = [];
  private readonly flyers: Flyer[] = [];
  private readonly crew: Crew;
  private readonly world: World;

  constructor(crew: Crew, world: World, walkers: number, flyers: number) {
    this.crew = crew;
    this.world = world;
    for (let i = 0; i < walkers; i++) {
      const actor = crew.actor(SPECIES.bee, 900 + i * 1.37);
      actor.input.age = random() ** 2 * 0.7;
      this.walkers.push(newWalker(actor));
    }
    for (let i = 0; i < flyers; i++) {
      const actor = crew.actor(SPECIES.bee, 700 + i * 2.11);
      actor.input.age = 0.4 + random() * 0.5;
      this.flyers.push({
        actor,
        progress: 2,
        isLeaving: i % 2 === 0,
        directionX: 0,
        directionZ: 1,
        climb: 30,
        length: 200,
        speed: 45,
        phase: random() * 9,
        wait: random() * 2.5,
        x: 0,
        y: 0,
        z: 0,
      });
    }
  }

  // ---- on the comb ----

  /** player: place of the player. others: places of the real bees. clearing: where no walker goes. */
  inside(
    dt: number,
    time: number,
    player: Point,
    others: readonly Point[],
    comb: Uint8Array | null,
    clearing: Clearing | null = null,
  ) {
    if (!comb) return;
    const stand = MOVE[0]!.stand;
    for (const walker of this.walkers) {
      walker.actTime += dt;
      walker.wait -= dt;
      const isFar = walker.side < 0 || Math.abs(walker.y - player.y) + Math.abs(walker.z - player.z) > WALKER_RANGE;
      if (isFar) this.place(walker, player, comb, clearing);
      if (walker.side < 0) continue;
      if (walker.wait <= 0) this.chooseTarget(walker, comb);
      walkToTarget(walker, dt);
      const x = surfaceOf(walker.side) + facing(walker.side) * stand;
      this.makeWay(walker, x, player, others);
      // gently: whoever stands in the middle has a long way out
      if (clearing) avoid(walker, clearing, x, clearing.radius, 1.2);
      this.moveWalker(walker, dt);
      this.drawWalker(walker, x, stand, dt, time);
    }
  }

  private isBuilt(comb: Uint8Array, side: number, y: number, z: number) {
    const cell = this.world.nearestCell(side >> 1, facing(side), y, z);
    return cell >= 0 && (comb[cell]! & 15) !== 0;
  }

  /** Puts the walker on a random built place around the player. */
  private place(walker: Walker, player: Point, comb: Uint8Array, clearing: Clearing | null) {
    const { hiveY } = this.world;
    for (let attempt = 0; attempt < PLACEMENT_ATTEMPTS; attempt++) {
      const side = Math.floor(random() * COMB.sides);
      const angle = random() * TAU;
      const distance = (walker.side < 0 ? 3 : 14) + random() * 18;
      const y = clamp(player.y + Math.sin(angle) * distance, hiveY + COMB_BOTTOM + 2, hiveY + COMB.top - 2);
      const z = clamp(player.z + Math.cos(angle) * distance, HIVE.z - COMB.halfZ + 1.5, HIVE.z + COMB.halfZ - 1.5);
      if (!this.isBuilt(comb, side, y, z) || isWithin(clearing, side, y, z)) continue;
      const heading = random() * TAU;
      walker.side = side;
      walker.y = y;
      walker.z = z;
      walker.targetY = y;
      walker.targetZ = z;
      walker.headingY = Math.sin(heading);
      walker.headingZ = Math.cos(heading);
      walker.wait = random() * 6;
      walker.act = randomPastime();
      walker.actTime = 0;
      return;
    }
  }

  private chooseTarget(walker: Walker, comb: Uint8Array) {
    const angle = random() * TAU;
    const distance = 2 + random() * 9;
    const y = walker.y + Math.sin(angle) * distance;
    const z = clamp(walker.z + Math.cos(angle) * distance, HIVE.z - COMB.halfZ + 1, HIVE.z + COMB.halfZ - 1);
    if (y < this.world.hiveY + COMB.top - 1.5 && this.isBuilt(comb, walker.side, y, z)) {
      walker.targetY = y;
      walker.targetZ = z;
    }
    walker.act = 0;
    walker.actTime = 0;
    walker.speed = 1.4 + random() * 2.6;
    walker.wait = 3 + random() * 9;
  }

  private makeWay(walker: Walker, x: number, player: Point, others: readonly Point[]) {
    avoid(walker, player, x, 3.2, 5);
    for (const other of others) avoid(walker, other, x, 2.1, 4);
    for (const other of this.walkers)
      if (other !== walker && other.side === walker.side) pushAway(walker, other.y, other.z, 1.35, 3);
  }

  private moveWalker(walker: Walker, dt: number) {
    const { hiveY } = this.world;
    walker.y = clamp(walker.y + walker.velocityY * dt, hiveY + COMB_BOTTOM + 1, hiveY + COMB.top - 1);
    walker.z = clamp(walker.z + walker.velocityZ * dt, HIVE.z - COMB.halfZ + 0.6, HIVE.z + COMB.halfZ - 0.6);
  }

  private drawWalker(walker: Walker, x: number, stand: number, dt: number, time: number) {
    const normalX = facing(walker.side);
    const { input } = walker.actor;
    input.x = x;
    input.y = walker.y;
    input.z = walker.z;
    input.vx = 0;
    input.vy = walker.velocityY;
    input.vz = walker.velocityZ;
    input.mode = Mode.walk;
    input.ux = normalX;
    input.uy = 0;
    input.uz = 0;
    input.fx = 0;
    input.fy = walker.headingY;
    input.fz = walker.headingZ;
    input.act = Math.hypot(walker.velocityY, walker.velocityZ) > 0.5 ? 0 : walker.act;
    input.actT = walker.actTime;
    input.inside = 1;
    input.secondsToLanding = 0;
    const surfaceX = x - normalX * stand;
    this.crew.add(walker.actor, dt, time, (_x, y, z, out) => {
      out[0] = surfaceX;
      out[1] = y;
      out[2] = z;
      out[3] = normalX;
      out[4] = 0;
      out[5] = 0;
    });
  }

  // ---- in front of the entrance ----

  /** Traffic at the entrance: by day, without rain and when it is mild. amount: 0..1 */
  outside(dt: number, time: number, amount: number, camera: Point) {
    const gate = this.world.gate(6);
    const isNear = Math.hypot(camera.x - gate[0], camera.z - gate[2]) < ENTRANCE_RANGE;
    const limit = Math.round(this.flyers.length * amount);
    let active = 0;
    for (const flyer of this.flyers) {
      if (flyer.progress >= 1) {
        if (!isNear) continue;
        active++;
        if (active > limit) continue;
        flyer.wait -= dt;
        if (flyer.wait > 0) continue;
        this.launch(flyer, gate);
      } else active++;
      this.stepFlyer(flyer, gate, dt, time);
    }
  }

  private launch(flyer: Flyer, gate: readonly number[]) {
    const angle = (random() - 0.5) * 2.3;
    flyer.isLeaving = random() < 0.5;
    flyer.progress = 0;
    flyer.directionX = Math.sin(angle);
    flyer.directionZ = Math.cos(angle);
    flyer.climb = 14 + random() * 60;
    flyer.length = 150 + random() * 160;
    flyer.speed = 34 + random() * 22;
    flyer.wait = random() * 1.6;
    flyer.phase = random() * 99;
    flyer.actor.anim.reset();
    [flyer.x, flyer.y, flyer.z] = this.placeOnPath(flyer, 0, gate);
    const { input } = flyer.actor;
    input.x = flyer.x;
    input.y = flyer.y;
    input.z = flyer.z;
    input.pollen = 0;
    input.nectar = 0;
    if (flyer.isLeaving) return;
    if (random() < 0.5) input.pollen = 0.4 + random() * 0.6;
    input.nectar = random();
  }

  private stepFlyer(flyer: Flyer, gate: readonly number[], dt: number, time: number) {
    // slow near the entrance
    const fromEntrance = flyer.isLeaving ? flyer.progress : 1 - flyer.progress;
    flyer.progress += (dt * flyer.speed * (0.35 + 0.65 * smooth(0, 0.16, fromEntrance))) / flyer.length;
    const { x: lastX, y: lastY, z: lastZ } = flyer;
    [flyer.x, flyer.y, flyer.z] = this.placeOnPath(flyer, Math.min(1, flyer.progress), gate);
    if (dt <= 0) return;
    const vx = (flyer.x - lastX) / dt;
    const vy = (flyer.y - lastY) / dt;
    const vz = (flyer.z - lastZ) / dt;
    const horizontalSpeed = Math.hypot(vx, vz) || 1;
    const { input } = flyer.actor;
    input.x = flyer.x;
    input.y = flyer.y;
    input.z = flyer.z;
    input.vx = vx;
    input.vy = vy;
    input.vz = vz;
    input.mode = Mode.fly;
    input.act = 0;
    input.ux = 0;
    input.uy = 1;
    input.uz = 0;
    input.fx = vx / horizontalSpeed;
    input.fy = 0;
    input.fz = vz / horizontalSpeed;
    input.secondsToLanding = 9;
    input.inside = 0;
    this.crew.add(flyer.actor, dt, time, null);
  }

  private placeOnPath(flyer: Flyer, progress: number, gate: readonly number[]): [number, number, number] {
    const { phase, isLeaving } = flyer;
    const u = isLeaving ? progress : 1 - progress;
    const distance = u * flyer.length;
    /** 0 at the entrance, where all paths meet. */
    const spread = smooth(0, 0.25, u);
    const x = gate[0]! + flyer.directionX * distance * spread + Math.sin(u * 7 + phase) * 7 * spread;
    const z = gate[2]! + Math.max(flyer.directionZ * distance, distance * 0.35) + Math.cos(u * 6 + phase) * 6 * spread;
    const y =
      gate[1]! +
      (isLeaving ? u ** 1.3 : u ** 0.9) * flyer.climb +
      Math.sin(u * 9 + phase) * 3 * spread +
      Math.sin(phase) * (1 - spread) * 1.5;
    return [x + Math.sin(phase * 3) * 1.4 * (1 - spread), Math.max(y, this.world.height(x, z) + 6), z];
  }
}

/** Sets the speed towards the target. At the target the walker finds something to do. */
function walkToTarget(walker: Walker, dt: number) {
  const dy = walker.targetY - walker.y;
  const dz = walker.targetZ - walker.z;
  const distance = Math.hypot(dy, dz);
  walker.velocityY = 0;
  walker.velocityZ = 0;
  if (distance > 0.25) {
    const share = damp(5, dt);
    walker.headingY += (dy / distance - walker.headingY) * share;
    walker.headingZ += (dz / distance - walker.headingZ) * share;
    const length = Math.hypot(walker.headingY, walker.headingZ) || 1;
    walker.headingY /= length;
    walker.headingZ /= length;
    // the more it still has to turn, the slower it goes
    const alignment = clamp((walker.headingY * dy + walker.headingZ * dz) / distance);
    walker.velocityY = walker.headingY * walker.speed * alignment;
    walker.velocityZ = walker.headingZ * walker.speed * alignment;
    walker.act = 0;
  } else if (!walker.act && walker.wait > 1.5 && walker.actTime > 0.4) {
    walker.act = randomPastime();
    walker.actTime = 0;
  }
}

/** Turns away from a real bee or a clearing on the same comb side (at `x`) and gives the old target up. */
function avoid(walker: Walker, place: Point, x: number, radius: number, strength: number) {
  if (Math.abs(place.x - x) > SAME_SIDE || !pushAway(walker, place.y, place.z, radius, strength)) return;
  walker.targetY = walker.y + (walker.y - place.y);
  walker.targetZ = walker.z + (walker.z - place.z);
}

/** Pushes the walker away from a point that is nearer than `radius`. Returns whether it was. */
function pushAway(walker: Walker, y: number, z: number, radius: number, strength: number): boolean {
  const dy = walker.y - y;
  const dz = walker.z - z;
  const distance = Math.hypot(dy, dz);
  if (!(distance < radius && distance > 1e-3)) return false;
  walker.velocityY += (dy / distance) * (radius - distance) * strength;
  walker.velocityZ += (dz / distance) * (radius - distance) * strength;
  return true;
}
