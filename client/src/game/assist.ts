// Aids for landing, attacking and working. They only correct the direction the player wants to go;
// for the server the result is ordinary input.
//  - While the work key is held, a flying bee slows down and lands on the best flower or surface in view.
//  - While the attack key is held, the bee turns to the nearest enemy, catches up and stays in reach, with the enemy in
//    front of it: nobody can sting what is behind. From a flower it takes off when the enemy cannot be reached on foot;
//    the view turns to the target slowly, and only while the player leaves it alone. A walking bee walks up to an enemy on the same surface.
//  - The last few steps to the blinking cell or bee are walked for the player. Getting near it is up to the player.
//    A press that has done its work neither walks nor lands again: the key must be released first.
//  - At a web whose threads have to be cut the work key belongs to the threads, and the bee does not land.

import { Hint, Mode } from '../../../shared/actions.ts';
import { Button, Kind, MOVE } from '../../../shared/constants.ts';
import { type Body, CLIMB_FACTOR, readWind } from '../../../shared/move.ts';
import { Flag, type SelfState } from '../../../shared/protocol.ts';
import { Hit, Surface } from '../../../shared/world.ts';
import { clamp, damp, smooth, wrapPi } from '../engine/math.ts';
import { settings } from '../ui/store.ts';
import type { GameClient } from './game.ts';
import { findLandingSpot, lookDirection, type Spot } from './landing.ts';
import { QUARRY, type Threat } from './threat.ts';

export { LAND, type Spot } from './landing.ts';

/** Reach of the attack aid. */
export const LOCK = 32;
/** The last steps toward a cell or a moving bee are walked for the player from here on. */
const WALK_REACH = { cell: 3.2, bee: 7 } as const;
const SEARCH_INTERVAL_SECONDS = 0.09;
/** From one thread of a web to any other it is not farther than this, in cm. */
const WEB_ROOM = 36;
/** After the player has pulled away, the bee does not try to land for this long. */
const LANDING_BREAK_SECONDS = 0.8;
/** A target that moves is aimed at where it will be. */
const LEAD_SECONDS = 0.16;
/** The view turns to the enemy at most this fast (rad/s), and not when the enemy is further aside than this (rad). */
const MAX_AIM_TURN = 1.4;
const MAX_AIM_ANGLE = 1.3;
/** Nearer than this an enemy passes by so quickly that following it would only make the player dizzy. */
const MIN_AIM_DISTANCE = 3.5;
/** An enemy further above or below the surface than this is not reached on foot (cm). */
const MAX_FOE_HEIGHT = 4.5;
/** Work that may wait while the bee walks to the place of its task. */
const MINOR_HINTS = new Set<number>([Hint.none, Hint.eat, Hint.eatPollen, Hint.ripen, Hint.uncap, Hint.rest]);

const hit = new Hit();
const wind = { x: 0, z: 0 };
/** Way to a point along the surface on which the bee stands, and the height of the point above it. */
const surfaceWay = { x: 0, y: 0, z: 0, length: 1, height: 0 };

function measureSurfaceWay(body: Body, x: number, y: number, z: number) {
  const dx = x - body.x;
  const dy = y - body.y;
  const dz = z - body.z;
  const height = dx * body.nx + dy * body.ny + dz * body.nz;
  surfaceWay.height = height;
  surfaceWay.x = dx - body.nx * height;
  surfaceWay.y = dy - body.ny * height;
  surfaceWay.z = dz - body.nz * height;
  surfaceWay.length = Math.hypot(surfaceWay.x, surfaceWay.y, surfaceWay.z) || 1;
}

function wishAlongSurface(wish: number[], strength: number) {
  wish[0] = (surfaceWay.x / surfaceWay.length) * strength;
  wish[1] = (surfaceWay.y / surfaceWay.length) * strength;
  wish[2] = (surfaceWay.z / surfaceWay.length) * strength;
}

/** Distance that the bee keeps from a flying target. */
function attackDistance(isHornet: boolean, foe: Threat): number {
  if (isHornet) return 1.5;
  if (foe.kind === 'mouse') return 2.6;
  return foe.kind === 'mantis' || foe.kind === 'lizard' ? 1.7 : 1.25;
}

/** The guard key attacks as well: a hornet grabs with it, a bee clings to a hornet and clasps a robber that is near. */
function isAttacking(buttons: number, self: SelfState, foe: Threat): boolean {
  if (buttons & Button.attack) return true;
  if (!(buttons & Button.guard)) return false;
  if (self.kind === Kind.hornet) return !(self.flags & (Flag.holding | Flag.prey));
  return (foe.kind === 'hornet' || foe.kind === 'robber') && foe.distance < 18;
}

/** So far from its middle a walking bee stops (cm): beside the flank of the mouse, and right at all others. */
const standingDistance = (foe: Threat) => (foe.kind === 'mouse' ? 2.8 : 0.9);

const isTied = (mode: number) => mode === Mode.held || mode === Mode.cell || mode === Mode.grapple;

export class Assist {
  /** Where the bee could land, and the enemy it could lock on to. The markers show both. */
  spot: Spot | null = null;
  foe: Threat | null = null;
  /** What the bee is being steered to right now. */
  busy: '' | 'land' | 'foe' | 'walk' = '';
  private readonly game: GameClient;
  private searchIn = 0;
  private previousButtons = 0;
  private landingBreak = 0;
  /** This press was already used on a surface. */
  private isPressUsed = false;

  constructor(game: GameClient) {
    this.game = game;
  }

  /** Looks for a place to land and for an enemy. */
  update(dt: number, body: Body) {
    const { self, input } = this.game;
    this.landingBreak = Math.max(0, this.landingBreak - dt);
    if (!self || self.hp <= 0) {
      this.spot = null;
      this.foe = null;
      this.busy = '';
      return;
    }
    this.foe = isTied(body.mode) ? null : this.findFoe(body);
    if (body.mode !== Mode.fly || this.isAtWeb(body)) {
      this.spot = null;
      return;
    }
    if (this.busy === 'land' && input.buttons & Button.use && this.keepsSpot(body)) return;
    this.searchIn -= dt;
    if (this.searchIn > 0) return;
    this.searchIn = SEARCH_INTERVAL_SECONDS;
    this.spot = findLandingSpot(this.game, body);
  }

  /** There is work in the air here. A press that comes a little too early must not lead away from it. */
  private isAtWeb({ x, y, z }: Body): boolean {
    const { duty } = this.game.guide;
    if (duty?.part !== 'cut' || !duty.at) return false;
    const [atX, atY, atZ] = duty.at;
    return Math.hypot(atX - x, atY - y, atZ - z) < WEB_ROOM;
  }

  /** The chosen place does not change while the key is held. */
  private keepsSpot(body: Body): boolean {
    const { spot } = this;
    if (!spot) return false;
    spot.distance = Math.hypot(spot.x - body.x, spot.y - body.y, spot.z - body.z);
    return spot.distance < 70;
  }

  private findFoe(body: Body): Threat | null {
    const { input, guide, threats } = this.game;
    const [fx, fy, fz] = lookDirection(input);
    const quarry = QUARRY[guide.duty?.k ?? ''] ?? [];
    let best: Threat | null = null;
    let lowestCost = 1e9;
    for (const threat of threats.list) {
      if (!threat.prey || threat.distance > LOCK) continue;
      const along = (threat.x - body.x) * fx + (threat.y - body.y) * fy + (threat.z - body.z) * fz;
      const alignment = along / (threat.distance || 1);
      if (alignment < 0 && threat.distance > 9) continue;
      // a queen outside of her hive is the best prey of all
      const isQuarry = quarry.includes(threat.kind) || threat.kind === 'queen';
      const cost =
        (threat.distance + 4) *
        (1 + 1.2 * (1 - alignment)) *
        (threat.id === this.foe?.id ? 0.55 : 1) *
        (threat.id === guide.step?.targetId ? 0.6 : 1) *
        (threat.isHunting ? 0.7 : 1) *
        (isQuarry ? 0.6 : 1) *
        (threat.isHarmless && !isQuarry ? 1.8 : 1);
      if (cost < lowestCost) {
        lowestCost = cost;
        best = threat;
      }
    }
    return best;
  }

  /** Corrects the input: `wish` is the direction the player wants to go. Returns the buttons. */
  steer(wish: number[], buttons: number, body: Body, dt: number): number {
    const { self } = this.game;
    this.busy = '';
    if (!self || self.hp <= 0) return buttons;
    const wishLength = Math.hypot(wish[0]!, wish[1]!, wish[2]!);
    const newButtons = buttons & ~this.previousButtons;
    this.previousButtons = buttons;

    const { foe } = this;
    if (foe && settings.aidFoe && isAttacking(buttons, self, foe)) {
      const steered =
        this.walkToFoe(wish, wishLength, buttons, body, foe) ??
        this.flyToFoe(wish, wishLength, buttons, body, foe, self, dt);
      if (steered !== null) return steered;
    }

    if (!(buttons & Button.use)) {
      this.isPressUsed = false;
      return buttons;
    }
    if (body.mode === Mode.walk && (self.mustRelease || self.workProgress > 0)) this.isPressUsed = true;
    if (body.mode === Mode.fly && this.isAtWeb(body)) this.isPressUsed = true;
    if (this.isPressUsed) return buttons;
    if (settings.aidLand && body.mode === Mode.fly && this.spot && this.landingBreak <= 0)
      return this.land(wish, wishLength, buttons, body, this.spot);
    const isFreshPress = (newButtons & Button.use) !== 0;
    if (body.mode === Mode.walk && wishLength < 0.15 && !isFreshPress)
      return this.walkToTask(wish, buttons, body, self);
    return buttons;
  }

  // The steering aids write the corrected direction to `wish` and return the buttons, or null when they do not apply.

  private walkToFoe(wish: number[], wishLength: number, buttons: number, body: Body, foe: Threat): number | null {
    if (body.mode !== Mode.walk || foe.distance >= 15 || wishLength >= 0.35) return null;
    measureSurfaceWay(body, foe.x, foe.y, foe.z);
    if (Math.abs(surfaceWay.height) >= MAX_FOE_HEIGHT) return buttons & Button.attack ? buttons | Button.up : null;
    this.busy = 'foe';
    const left = surfaceWay.length - standingDistance(foe);
    wishAlongSurface(wish, left > 0 ? 1 : 0);
    return left > 1.1 ? buttons | Button.sprint : buttons;
  }

  private flyToFoe(
    wish: number[],
    wishLength: number,
    buttons: number,
    body: Body,
    foe: Threat,
    self: SelfState,
    dt: number,
  ): number | null {
    if (body.mode !== Mode.fly) return null;
    const target = this.game.seen(foe.id);
    const vx = target?.vx ?? 0;
    const vy = target?.vy ?? 0;
    const vz = target?.vz ?? 0;
    const x = foe.x + vx * LEAD_SECONDS - body.x;
    const y = foe.y + vy * LEAD_SECONDS - body.y;
    const z = foe.z + vz * LEAD_SECONDS - body.z;
    const distance = Math.hypot(x, y, z) || 1;
    const alongWish = wish[0]! * x + wish[1]! * y + wish[2]! * z;
    const isPullingAway = alongWish < -0.45 * distance * Math.max(wishLength, 0.01) && wishLength > 0.5;
    if (isPullingAway) return null;

    this.busy = 'foe';
    const { cruise, sprint } = MOVE[body.kind]!;
    // the place from which the enemy is straight ahead, also after the bee has flown past it
    const [lookX, lookY, lookZ] = lookDirection(this.game.input);
    const keep = attackDistance(self.kind === Kind.hornet, foe);
    const toX = x - lookX * keep;
    const toY = y - lookY * keep;
    const toZ = z - lookZ * keep;
    const way = Math.hypot(toX, toY, toZ) || 1;
    const speed = Math.min(way * 5, 95);
    const isSprinting = speed > cruise * 0.9 && self.energy > 12;
    const topSpeed = isSprinting ? sprint : cruise;
    const share = speed / way;
    this.wishVelocity(wish, toX * share + vx, toY * share + vy, toZ * share + vz, topSpeed, body);
    const length = Math.hypot(wish[0], wish[1], wish[2]);
    if (length > 1) {
      wish[0] /= length;
      wish[1] /= length;
      wish[2] /= length;
    }
    this.turnViewTo(x, y, z, distance, dt);
    return isSprinting ? buttons | Button.sprint : buttons & ~Button.sprint;
  }

  /**
   * Writes the wish that leads to a velocity. The wind and the load act on the bee as well: without them the bee
   * would hover at a distance from its target, where wish and wind cancel each other out.
   */
  private wishVelocity(wish: number[], vx: number, vy: number, vz: number, topSpeed: number, body: Body) {
    const { world, predictor } = this.game;
    const { env } = predictor;
    readWind(body, env, Math.max(world.inHive(body.x, body.y, body.z), world.inNest(body.x, body.y, body.z)), wind);
    const speed = topSpeed * env.speed;
    wish[0] = clamp(vx - wind.x, -99, 99) / speed;
    wish[1] = clamp(vy, -99, 99) / (speed * CLIMB_FACTOR);
    wish[2] = clamp(vz - wind.z, -99, 99) / speed;
  }

  private turnViewTo(x: number, y: number, z: number, distance: number, dt: number) {
    const { input } = this.game;
    const yaw = wrapPi(Math.atan2(-x, -z) - input.yaw);
    if (distance < MIN_AIM_DISTANCE || Math.abs(yaw) > MAX_AIM_ANGLE) return;
    const pitch = clamp(Math.asin(clamp(y / distance, -1, 1)), -1.1, 1.1) - input.pitch;
    const share = damp(3, dt) * smooth(0.25, 0.7, input.secondsSinceLook);
    const maxTurn = MAX_AIM_TURN * dt;
    input.yaw = wrapPi(input.yaw + clamp(yaw * share, -maxTurn, maxTurn));
    input.pitch += clamp(pitch * share * 0.7, -maxTurn, maxTurn);
  }

  private land(wish: number[], wishLength: number, buttons: number, body: Body, spot: Spot): number {
    const { cruise, stand } = MOVE[body.kind]!;
    let x = spot.x + spot.nx * stand - body.x;
    let y = spot.y + spot.ny * stand - body.y;
    let z = spot.z + spot.nz * stand - body.z;
    const height = x * spot.nx + y * spot.ny + z * spot.nz;
    const sideways = Math.hypot(x - spot.nx * height, y - spot.ny * height, z - spot.nz * height);
    // a flower is approached from above
    const extraHeight = spot.id >= 0 ? clamp(sideways * 0.5, 0, 5) : clamp(sideways * 0.12, 0, 1.5);
    x += spot.nx * extraHeight;
    y += spot.ny * extraHeight;
    z += spot.nz * extraHeight;
    const distance = Math.hypot(x, y, z) || 1;
    const alignment = (wish[0]! * x + wish[1]! * y + wish[2]! * z) / (wishLength * distance);
    if (wishLength > 0.6 && alignment < -0.35) {
      this.landingBreak = LANDING_BREAK_SECONDS;
      return buttons;
    }
    this.busy = 'land';
    const share = clamp(distance * 2.6 + 3, 6, cruise * 0.95) / distance;
    this.wishVelocity(wish, x * share, y * share, z * share, cruise, body);
    const landingButtons = buttons & ~(Button.sprint | Button.up | Button.down);
    return this.isAboveSpot(body, spot) ? landingButtons : landingButtons & ~Button.use;
  }

  /**
   * With the work key held, the shared movement rules pull the bee down over the last stretch to the nearest surface.
   * The key only gets through when that surface is the chosen one.
   */
  private isAboveSpot(body: Body, spot: Spot): boolean {
    this.game.world.nearest(body.x, body.y, body.z, hit);
    const isChosen = spot.id >= 0 ? hit.tag === Surface.flower && hit.ref === spot.id : spot.distance < 9;
    return isChosen && hit.d <= 9;
  }

  /** The last steps on the comb to the cell or bee of the task. */
  private walkToTask(wish: number[], buttons: number, body: Body, self: SelfState): number {
    const { guide } = this.game;
    const { step } = guide;
    if (!step?.target || (step.cell === undefined && step.targetId === undefined)) return buttons;
    const isToBee = step.targetId !== undefined;
    const isNear = guide.far < (isToBee ? WALK_REACH.bee : WALK_REACH.cell) && guide.far > 0.5;
    if (!isNear || self.energy <= 6 || !this.canWorkWait(self.hint)) return buttons;
    measureSurfaceWay(body, step.target[0], step.target[1], step.target[2]);
    if (Math.abs(surfaceWay.height) >= 2.4) return buttons;
    const { length } = surfaceWay;
    if (length <= (isToBee ? 1.15 : 0.25)) return buttons;
    this.busy = 'walk';
    wishAlongSurface(wish, clamp(length * 1.2, 0.25, 1));
    const walkButtons = buttons & ~Button.use;
    return length > 5 ? walkButtons | Button.sprint : walkButtons;
  }

  private canWorkWait(hint: number): boolean {
    return MINOR_HINTS.has(hint) || (hint === Hint.clean && this.game.guide.duty?.k === 'trash');
  }
}
