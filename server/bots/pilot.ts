// The basic movements of a bot: flying around obstacles, landing on the combs, leaving the hive, walking on the comb.
// They only write the input of the bot, the movement simulation does the rest.
import { Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { clamp } from '../../shared/rng.ts';
import { COMB, COMB_BOTTOM, HIVE, Hit, Surface } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** Obstacles nearer than this push the bot away (cm). */
const AVOID_RADIUS = 9;
/** Beyond this horizontal distance the bot keeps its height above the ground (cm). */
const CRUISE_DISTANCE = 70;
const CRUISE_HEIGHT = 48;
/** How far from the centre of its landing place a bot may come down on the comb, and how far from its edges (cm). */
const LANDING_SPREAD = 10;
const EDGE_MARGIN = 3;
/** Whoever comes down on another face than its own tries again so many times. */
const MAX_DETOURS = 3;
/** The flight into the face of the comb: longest duration and the time between two thoughts (s). */
const COMB_DIVE_SECONDS = 2.2;
const THINK_INTERVAL_SECONDS = 0.133;
/** Sideways position of the free lane in front of each of the six comb faces, from the middle of the hive (cm). */
const COMB_LANES = [-30, -10.5, -10.5, 10.5, 10.5, 30];

const obstacle = new Hit();
const cellPosition: number[] = [];

export const laneX = (side: number) => HIVE.x + COMB_LANES[side]!;

/** The face of the comb (0..5) on which somebody is, or -1. */
export const combFace = ({ tag, ref, nx }: Entity['body']) => (tag === Surface.comb ? ref * 2 + (nx > 0 ? 1 : 0) : -1);

export class Pilot {
  game: Game;
  entity: Entity;
  /** Comb face on which the bot lives and works (0..5). */
  side = 2;
  /** Landing place on the comb [y, z]: chosen once per approach. */
  private landingSpot: [number, number] | null = null;
  /** Time left of the flight into the face of the comb (s). */
  private combDive = 0;
  /** How often it has come down on another face on its way. */
  private detours = 0;

  constructor(game: Game, entity: Entity) {
    this.game = game;
    this.entity = entity;
  }

  // ---- basic input ----
  stop() {
    const { input } = this.entity;
    input.wx = 0;
    input.wy = 0;
    input.wz = 0;
    input.btn = 0;
  }

  /** Takes off from the surface. */
  rise() {
    this.stop();
    this.entity.input.btn = Button.up;
    this.entity.input.wy = 0.5;
  }

  /** Flies to a point while avoiding obstacles, slower within `near` cm of it. Returns the distance. */
  fly(tx: number, ty: number, tz: number, top = 1, avoid = true, near = 14): number {
    const { body, input } = this.entity;
    const { world } = this.game;
    const dx = tx - body.x;
    let dy = ty - body.y;
    const dz = tz - body.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    const horizontal = Math.hypot(dx, dz);
    if (avoid && horizontal > CRUISE_DISTANCE) {
      const groundAhead = world.height(body.x + (dx / horizontal) * 40, body.z + (dz / horizontal) * 40);
      const cruiseHeight = Math.max(groundAhead + CRUISE_HEIGHT, ty);
      dy = (cruiseHeight - body.y) * 2;
    }
    const length = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const thrust = Math.min(1, Math.max(0.12, distance / near)) * top;
    input.wx = (dx / length) * thrust;
    input.wy = (dy / length) * thrust;
    input.wz = (dz / length) * thrust;
    if (avoid) this.steerAroundObstacle(distance);
    if (horizontal > 0.5) input.yaw = Math.atan2(-input.wx, -input.wz);
    input.pitch = 0;
    input.btn = 0;
    return distance;
  }

  /** Looks ahead along the velocity and bends the direction in the input away from the nearest surface. */
  private steerAroundObstacle(distanceToTarget: number) {
    const { body, input } = this.entity;
    const speed = Math.hypot(body.vx, body.vy, body.vz);
    const lookAhead = Math.min(26, Math.max(4, speed * 0.5));
    const seconds = speed > 1 ? lookAhead / speed : 0;
    this.game.world.nearest(
      body.x + body.vx * seconds,
      body.y + body.vy * seconds,
      body.z + body.vz * seconds,
      obstacle,
    );
    if (obstacle.d >= AVOID_RADIUS || distanceToTarget <= 12) return;
    const push = ((AVOID_RADIUS - obstacle.d) / AVOID_RADIUS) * 1.7;
    const towardsSurface = input.wx * obstacle.nx + input.wy * obstacle.ny + input.wz * obstacle.nz;
    input.wx += obstacle.nx * (push - Math.min(0, towardsSurface));
    input.wy += obstacle.ny * (push - Math.min(0, towardsSurface)) + 0.25 * push;
    input.wz += obstacle.nz * (push - Math.min(0, towardsSurface));
  }

  // ---- hive ----
  /** Whether the bee is in the hive or right in its entrance. */
  get home() {
    const { body } = this.entity;
    const { hiveY } = this.game.world;
    if (
      this.entity.isHornet ||
      Math.abs(body.x - HIVE.x) > 45 ||
      Math.abs(body.z - HIVE.z) > 72 ||
      Math.abs(body.y - hiveY) > 45
    )
      return false;
    return this.entity.inside > 0.3 || (Math.abs(body.x - HIVE.x) < 6 && Math.abs(body.y - hiveY - HIVE.mouthY) < 6);
  }

  /** The face of the comb on which the bee stands (0..5), or -1. */
  get face(): number {
    const { body } = this.entity;
    return body.mode === Mode.walk ? combFace(body) : -1;
  }

  /**
   * Brings the bee to its own face of the comb, near (centerY, centerZ). True once it stands there. One that cannot fly, or
   * that comes down elsewhere again and again, makes itself at home where it is.
   */
  settleOnComb(centerY: number, centerZ: number): boolean {
    const { face } = this;
    if (face >= 0 && face !== this.side) {
      this.detours++;
      if (!this.entity.canFly || this.detours > MAX_DETOURS) this.side = face;
    }
    if (face !== this.side) {
      this.landOnComb(this.side, centerY, centerZ);
      return false;
    }
    this.detours = 0;
    return true;
  }

  /** Flies into the hive and lands on the given face of the comb, near (centerY, centerZ). True once it stands there. */
  landOnComb(side: number, centerY: number, centerZ: number): boolean {
    this.landingSpot ??= this.chooseLandingSpot(centerY, centerZ);
    const [y, z] = this.landingSpot;
    const { body } = this.entity;
    const comb = side >> 1;
    const outward = side & 1 ? 1 : -1;
    if (body.mode === Mode.walk) {
      this.combDive = 0;
      if (body.tag === Surface.comb && body.ref === comb && body.nx * outward > 0.5) {
        this.landingSpot = null;
        return true;
      }
      this.rise();
      return false;
    }
    if (this.combDive > 0) {
      this.combDive -= THINK_INTERVAL_SECONDS;
      this.flyIntoComb(outward);
      // it has missed the comb: next time another place
      if (this.combDive <= 0) this.landingSpot = null;
      return false;
    }
    const lane = laneX(side);
    if (body.z - HIVE.z > 31 || this.entity.inside < 0.3) this.flyThroughEntrance();
    else if (Math.abs(body.x - lane) > 2.6) this.changeLane(lane, y);
    else if (this.fly(lane, y, z, 1, false, 4) < 4 || Math.abs(body.y - y) + Math.abs(body.z - z) < 4) {
      this.flyIntoComb(outward);
      this.combDive = COMB_DIVE_SECONDS;
    }
    return false;
  }

  private chooseLandingSpot(centerY: number, centerZ: number): [number, number] {
    const { rng, world } = this.game;
    const y = centerY + rng.range(-LANDING_SPREAD, LANDING_SPREAD) * 0.8;
    const z = centerZ + rng.range(-LANDING_SPREAD, LANDING_SPREAD);
    const reach = COMB.halfZ - EDGE_MARGIN;
    return [
      clamp(y, world.hiveY + COMB_BOTTOM + EDGE_MARGIN, world.hiveY + COMB.top - EDGE_MARGIN),
      clamp(z, HIVE.z - reach, HIVE.z + reach),
    ];
  }

  private flyIntoComb(outward: number) {
    const { input } = this.entity;
    input.wx = -outward;
    input.wy = 0;
    input.wz = 0;
    // the use key would steer to the nearest surface, which may be the comb on the other side of the lane
    input.btn = 0;
  }

  private flyThroughEntrance() {
    const { body, input, inside } = this.entity;
    const entranceY = this.game.world.hiveY + HIVE.mouthY;
    const depth = body.z - HIVE.z;
    const offAxis = Math.hypot(body.x - HIVE.x, body.y - entranceY);
    const isBehindWall = offAxis > 4 && inside < 0.6;
    const isBeforeEntrance = depth > 68 && (offAxis > 2.6 || depth > 90);
    if (!isBehindWall && !isBeforeEntrance) {
      this.fly(HIVE.x, entranceY, HIVE.z + 24, 1, false, 4);
      return;
    }
    const isFar = Math.hypot(body.x - HIVE.x, depth - 80) > 40;
    this.fly(HIVE.x, entranceY, HIVE.z + (offAxis > 2.6 ? 84 : 60), 1, isFar, isFar ? 14 : 4);
    if (isBehindWall && !isFar && Math.hypot(body.x - HIVE.x, depth) < 76) {
      // too close to the trunk: back out first
      input.wx = (body.x - HIVE.x) * 0.004;
      input.wy = 0;
      input.wz = 1;
    }
  }

  /** Between the combs there is no way sideways: comes out to the front first, then moves to the lane. */
  private changeLane(lane: number, y: number) {
    const { body } = this.entity;
    const { hiveY } = this.game.world;
    if (body.z - HIVE.z < 20.5) this.fly(body.x, body.y, HIVE.z + 26, 1, false, 3);
    else this.fly(lane, Math.min(hiveY + 28, Math.max(hiveY - 20, y)), HIVE.z + 25, 1, false, 3);
  }

  /** Flies out of the hive. True once it is outside. */
  leaveHive(): boolean {
    const { body } = this.entity;
    const depth = body.z - HIVE.z;
    const entranceY = this.game.world.hiveY + HIVE.mouthY;
    if (!this.home || depth > 88) return true;
    if (body.mode === Mode.walk) {
      this.rise();
      return false;
    }
    if (depth >= 31 || Math.hypot(body.x - HIVE.x, body.y - entranceY) <= 2.2)
      this.fly(HIVE.x, entranceY, HIVE.z + 130, 1, false, 4);
    else if (depth < 20.5) this.fly(body.x, body.y, HIVE.z + 26, 1, false, 3);
    else this.fly(HIVE.x, entranceY, HIVE.z + 26, 1, false, 3);
    return false;
  }

  // ---- on the comb ----
  /** Walks to a cell of the comb, with the head over it. Returns the distance. */
  walkToCell(cell: number): number {
    const { body, input } = this.entity;
    this.game.world.cell(cell, cellPosition);
    const y = cellPosition[1]! - body.y - body.hy * 0.5;
    const z = cellPosition[2]! - body.z - body.hz * 0.5;
    const distance = Math.hypot(y, z) || 1e-6;
    const pace = distance > 2.5 ? 1 : 0.55;
    input.btn = 0;
    input.wx = 0;
    input.wy = (y / distance) * pace;
    input.wz = (z / distance) * pace;
    if (distance < 0.25) {
      input.wy = 0;
      input.wz = 0;
    }
    return distance;
  }

  /** Strolls about on the comb without leaving it. */
  wander() {
    const { rng, world } = this.game;
    const { body, input } = this.entity;
    if (rng.chance(0.12)) {
      const angle = rng.range(0, 6.28);
      input.wy = Math.cos(angle) * 0.35;
      input.wz = Math.sin(angle) * 0.35;
      input.wx = 0;
    } else if (rng.chance(0.2)) this.stop();
    input.btn = 0;
    const height = body.y - world.hiveY;
    if (height > 33) input.wy = -0.4;
    if (height < COMB_BOTTOM + 3) input.wy = 0.4;
    if (Math.abs(body.z - HIVE.z) > 15) input.wz = -Math.sign(body.z - HIVE.z) * 0.4;
  }
}
