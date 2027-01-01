// The attack of the animals: choose a victim, warn, strike at a point, and count dodges.
import { Act, Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { GIFT } from '../../shared/lineage.ts';
import { SYNERGY } from '../../shared/synergy.ts';
import type { Entity } from '../entity.ts';
import { damageShareOf } from '../game/newcomers.ts';
import type { Game } from '../game.ts';
import type { Beast } from './beast.ts';

/** After a dodge the next sting is stronger for this long (s). */
const RIPOSTE_SECONDS = 2.4;
/** Bots count as further away than players (factor on the squared distance). */
const BOT_DISTANCE_FACTOR = 2.2;
/** Share of the damage that bots take. */
const BOT_DAMAGE = 0.6;

/** The first moments of a dash: no attack hits. */
export const evading = (entity: Entity) => entity.body.rush > 0 && entity.dash > 0;

/** A missed attack: a short chance to strike back, and it counts for duties and events. */
export function dodged(game: Game, entity: Entity, by: Entity) {
  if (entity.bot) return;
  const patience = (entity.combines('flurry') ? SYNERGY.flurry : 1) * (entity.hasGift('sting', 0) ? GIFT.riposte : 1);
  entity.riposte = game.time + RIPOSTE_SECONDS * patience;
  entity.client?.event({ t: 'dodge', id: by.id, k: by.foeKind });
  game.count(entity, 'dodge', 1);
  game.gain(entity, 'guard', 1.5);
  game.events.contribute(entity, 'dodge', by.foeKind, 1);
}

/** Whether the animal may hunt this one. An ant only fights the hornet that has bitten it. */
export function isPreyOf(beast: Beast, other: Entity): boolean {
  const { mode } = other.body;
  if (!other.isBee && !other.isHornet) return false;
  if (other.isHornet && beast.animal.kind === Kind.ant && beast.animal.lastBy !== other) return false;
  if (!other.isOnFeet || other.isUntouchable) return false;
  if (mode === Mode.held || mode === Mode.cell || mode === Mode.cling) return false;
  const isHuntingInside = beast.animal.kind === Kind.ant || beast.animal.kind === Kind.mouse;
  if (!isHuntingInside && other.inside >= 0.3) return false;
  // each animal only hunts a third of the bots
  return !other.bot || (other.bot.role !== 'idle' && (beast.animal.id + other.id) % 3 === 0);
}

/** The nearest prey in sight that also meets the condition; `distance` is the felt distance (cm). */
export function findPrey(
  game: Game,
  beast: Beast,
  canAttack: (other: Entity, distance: number) => boolean,
): Entity | null {
  const { body } = beast.animal;
  let best: Entity | null = null;
  let bestSquared = beast.spec.see * beast.spec.see;
  for (const other of game.entities) {
    if (!isPreyOf(beast, other)) continue;
    let squared = other.distanceSquaredTo(body);
    if (other.bot) squared *= BOT_DISTANCE_FACTOR;
    if (squared < bestSquared && canAttack(other, Math.sqrt(squared))) {
      bestSquared = squared;
      best = other;
    }
  }
  return best;
}

/** Starts the attack with the warning. */
export function takeAim(beast: Beast, victim: Entity) {
  const { animal, spec } = beast;
  beast.state = 'aim';
  beast.stateTimeLeft = spec.aim;
  beast.target = victim;
  animal.setAct(Act.guard);
  victim.client?.event({ t: 'aim', id: animal.id, k: animal.kind, s: spec.aim });
}

/** The victim got away during the warning: a dash also counts as a dodge here. */
export function letSlip(game: Game, beast: Beast) {
  if (beast.target && evading(beast.target)) {
    dodged(game, beast.target, beast.animal);
    beast.target = null;
  } else loseTarget(beast);
}

export function loseTarget(beast: Beast) {
  beast.target?.client?.event({ t: 'unaim', id: beast.animal.id });
  beast.target = null;
}

/** Sets the point of the strike: where the victim will be after `lead` seconds. */
export function aimAhead(beast: Beast, lead: number) {
  const { x, y, z, vx, vy, vz } = beast.target!.body;
  beast.goalX = x + vx * lead;
  beast.goalY = y + vy * lead;
  beast.goalZ = z + vz * lead;
}

/** Result of the strike: a dash avoids it, otherwise it hits within `radius` of the point it was aimed at. */
export function strike(game: Game, beast: Beast, radius: number): boolean {
  const { target: victim, spec } = beast;
  if (!victim?.isOnFeet || victim.gone) return false;
  const miss = Math.hypot(victim.body.x - beast.goalX, victim.body.y - beast.goalY, victim.body.z - beast.goalZ);
  if (victim.bot && game.rng.chance(0.5)) return false;
  if (evading(victim) || miss > radius) {
    dodged(game, victim, beast.animal);
    return false;
  }
  const share = victim.bot ? BOT_DAMAGE : damageShareOf(victim);
  game.combat.hurt(victim, spec.dmg * share * (0.9 + 0.2 * game.rng.next()), beast.animal, spec.key);
  if (victim.isOnFeet) knockBack(beast, victim);
  return true;
}

/** A heavy blow throws a walking bee into the air. */
function knockBack(beast: Beast, victim: Entity) {
  const { body } = victim;
  const x = body.x - beast.animal.body.x;
  const z = body.z - beast.animal.body.z;
  const distance = Math.hypot(x, z) || 1;
  if (body.mode === Mode.walk && beast.spec.dmg > 20 && victim.canFly) {
    body.mode = Mode.fly;
    body.nx = 0;
    body.ny = 1;
    body.nz = 0;
    body.air = 0;
  }
  if (body.mode !== Mode.fly) return;
  body.vx += (x / distance) * 30;
  body.vz += (z / distance) * 30;
  body.vy += 14;
}
