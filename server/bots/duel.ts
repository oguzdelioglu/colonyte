// How two bees fight: they circle each other, always trying to get behind the opponent, dart in to sting or to clasp it,
// and back off before the answer comes. Used by bees that defend the hive and by robbers.
import { Mode } from '../../shared/actions.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { Surface } from '../../shared/world.ts';
import { canGrapple } from '../combat/grapple.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import type { Brain } from './brain.ts';

type Phase = 'circle' | 'lunge' | 'recoil';

/** Distance while circling (cm), how far the circle reaches behind the opponent, and how long it lasts (s). */
const CIRCLE_RADIUS = 6.5;
const BEHIND = 0.8;
const CIRCLE_SECONDS = [0.7, 1.7] as const;
/** Someone attacked by a bot gets a longer look at it when it is a player. */
const CIRCLE_SECONDS_FOR_PLAYERS = [1.1, 2.4] as const;
const LUNGE_SECONDS = 1.4;
const RECOIL_SECONDS = [0.35, 0.6] as const;
/** From this distance a sting or a clasp is tried (cm). */
const STRIKE_DISTANCE = 2.6;
/** The circle begins inside this distance (cm). */
const ENGAGE_DISTANCE = 13;
const CLASP_CHANCE = 0.4;
/** Distance within which two bees on the comb walk towards each other instead of taking off (cm). */
const WALKING_DISTANCE = 16;
/** How much further away from its middle a mouse is stung (cm). */
const SIZE_OF_MOUSE = 1.4;

/** Bots that are fighting this one right now. */
export function countDuelists(game: Game, opponent: Entity): number {
  let count = 0;
  for (const { bot, isOnFeet } of game.entities) {
    if (bot && isOnFeet && bot.state === 'duel' && bot.opponent === opponent) count++;
  }
  return count;
}

export function startDuel(brain: Brain, opponent: Entity, seconds: number) {
  if (brain.state !== 'duel' || brain.opponent !== opponent) brain.duel.reset();
  brain.opponent = opponent;
  brain.state = 'duel';
  brain.timer = seconds;
  brain.focus = null;
}

export class Duel {
  private readonly brain: Brain;
  private phase: Phase = 'circle';
  private secondsLeft = 0;
  /** direction of the circle: 1 or -1 */
  private turn = 1;
  /** this attack is meant to clasp the opponent, not to sting it */
  private isClasp = false;

  constructor(brain: Brain) {
    this.brain = brain;
  }

  reset() {
    this.phase = 'circle';
    this.secondsLeft = 0.4;
    this.turn = this.brain.game.rng.chance(0.5) ? 1 : -1;
  }

  step(opponent: Entity, dt: number) {
    const { brain } = this;
    const { body, input } = brain.entity;
    this.secondsLeft -= dt;
    if (body.mode === Mode.walk) {
      if (isOnSameComb(brain.entity, opponent)) this.fightOnComb(opponent);
      else brain.rise();
      return;
    }
    const distance = Math.sqrt(opponent.distanceSquaredTo(body));
    if (distance > ENGAGE_DISTANCE) {
      this.approach(opponent, distance);
      return;
    }
    if (this.phase === 'circle') this.circle(opponent);
    else if (this.phase === 'lunge') this.lunge(opponent, distance);
    else this.recoil(opponent, distance);
    this.lookAt(opponent);
    // clasped by someone else: it only watches, or helps with its sting
    if (opponent.grapple && brain.entity.isRival) input.btn = 0;
  }

  private approach({ body: target }: Entity, distance: number) {
    const { brain } = this;
    const isFar = distance > 30;
    brain.fly(target.x + target.vx * 0.15, target.y + target.vy * 0.15, target.z + target.vz * 0.15, 1, isFar);
    if (distance > 24) brain.entity.input.btn = Button.sprint;
  }

  /** Swings around the opponent towards its back. */
  private circle(opponent: Entity) {
    const { brain, turn } = this;
    const { rng, time } = brain.game;
    const { body } = brain.entity;
    const target = opponent.body;
    const angle = Math.atan2(body.x - target.x, body.z - target.z) + turn * 0.9;
    // inside the hive the lanes between the combs are too narrow for a circle
    const radius = brain.entity.inside > 0.5 ? CIRCLE_RADIUS * 0.4 : CIRCLE_RADIUS;
    brain.fly(
      target.x + (Math.sin(angle) - target.hx * BEHIND) * radius,
      target.y + 1.5 + Math.sin(time * 5 + brain.entity.id) * 1.6,
      target.z + (Math.cos(angle) - target.hz * BEHIND) * radius,
      1,
      false,
      5,
    );
    if (this.secondsLeft > 0) return;
    this.phase = 'lunge';
    this.secondsLeft = LUNGE_SECONDS;
    this.isClasp = rng.chance(CLASP_CHANCE) && canGrapple(brain.game, brain.entity, opponent);
  }

  private lunge(opponent: Entity, distance: number) {
    const { brain } = this;
    const { body, input } = brain.entity;
    const target = opponent.body;
    input.wx = (target.x + target.vx * 0.12 - body.x) / distance;
    input.wy = (target.y + target.vy * 0.12 - body.y) / distance;
    input.wz = (target.z + target.vz * 0.12 - body.z) / distance;
    input.btn = 0;
    if (distance < STRIKE_DISTANCE && brain.entity.attackCooldown <= 0) {
      input.btn = this.isClasp && canGrapple(brain.game, brain.entity, opponent) ? Button.guard : Button.attack;
      this.phase = 'recoil';
      this.secondsLeft = brain.game.rng.range(...RECOIL_SECONDS);
    } else if (this.secondsLeft < 0) this.startCircle(opponent);
  }

  /** The first thought after the attack still follows the opponent, so that the sting goes in. */
  private recoil({ body: target, client }: Entity, distance: number) {
    const { body, input } = this.brain.entity;
    input.btn = 0;
    input.wx = (body.x - target.x) / distance;
    input.wy = (body.y - target.y) / distance + 0.4;
    input.wz = (body.z - target.z) / distance;
    if (this.secondsLeft < 0) this.startCircle({ client });
  }

  private startCircle({ client }: Pick<Entity, 'client'>) {
    const { rng } = this.brain.game;
    this.phase = 'circle';
    const [shortest, longest] = client ? CIRCLE_SECONDS_FOR_PLAYERS : CIRCLE_SECONDS;
    this.secondsLeft = rng.range(shortest, longest);
    if (rng.chance(0.35)) this.turn = -this.turn;
  }

  private lookAt({ body: target }: Entity) {
    const { body, input } = this.brain.entity;
    const x = target.x - body.x;
    const y = target.y - body.y;
    const z = target.z - body.z;
    input.yaw = Math.atan2(-x, -z);
    input.pitch = Math.asin(y / (Math.hypot(x, y, z) || 1));
  }

  /** On the comb they run at each other. */
  private fightOnComb({ body: target, kind }: Entity) {
    const { brain } = this;
    const { body, input, attackCooldown } = brain.entity;
    const size = kind === Kind.mouse ? SIZE_OF_MOUSE : 0;
    const x = target.x - body.x;
    const y = target.y - body.y;
    const z = target.z - body.z;
    const distance = Math.hypot(x, y, z) || 1;
    const pace = distance > 1.8 + size ? 1 : 0.2;
    input.wx = (x / distance) * pace;
    input.wy = (y / distance) * pace;
    input.wz = (z / distance) * pace;
    input.btn = distance < STRIKE_DISTANCE + size && attackCooldown <= 0 && brain.thoughts % 2 ? Button.attack : 0;
  }
}

/** Both walk on the same side of the same comb, not far from each other. */
export function isOnSameComb({ body: a }: Entity, { body: b }: Entity): boolean {
  if (a.tag !== Surface.comb || b.tag !== Surface.comb || b.mode !== Mode.walk || a.ref !== b.ref) return false;
  if (a.nx * b.nx <= 0) return false;
  return (a.y - b.y) ** 2 + (a.z - b.z) ** 2 < WALKING_DISTANCE * WALKING_DISTANCE;
}
