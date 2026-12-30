// The attack of the animals: choose a victim, warn, strike at a point, and count dodges.
import { Act, Mode } from '../../shared/actions.ts';
import { DASH, Kind } from '../../shared/constants.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';
import type { Beast } from './beast.ts';

/** After a dodge the next sting is stronger for this long (s). */
const RIPOSTE_SECONDS = 2.4;
/** Animals with more health than this also attack hornets. */
const HORNET_HUNTER_HP = 60;
/** Bots count as further away than players (factor on the squared distance). */
const BOT_DISTANCE_FACTOR = 2.2;
/** Share of the damage that bots and new players take. */
const BOT_DAMAGE = 0.6;
const ROOKIE_DAMAGE = 0.45;

/** The first moments of a dash: no attack hits. */
export const evading = (o: Ent) => o.body.dash > 0 && o.dash > 0 && o.body.dash > o.dash - DASH.safe;

/** A missed attack: a short chance to strike back, and it counts for duties and events. */
export function dodged(g: Game, o: Ent, by: Ent) {
  if (o.bot) return;
  o.riposte = g.time + RIPOSTE_SECONDS;
  o.client?.event({ t: 'dodge', id: by.id, k: by.kind });
  g.count(o, 'dodge', 1);
  g.gain(o, 'guard', 1.5);
  g.events.did(o, 'dodge', by.kind, 1);
}

/** Whether the animal may hunt this one. Crab spiders, ants and moths leave hornets alone. */
export function isPreyOf(beast: Beast, other: Ent): boolean {
  const { mode } = other.body;
  if (!other.isBee && !(other.isHornet && beast.s.hp > HORNET_HUNTER_HP)) return false;
  if (!other.up || mode === Mode.held || mode === Mode.cell || mode === Mode.cling) return false;
  if (beast.e.kind !== Kind.ant && other.inside >= 0.3) return false;
  // each animal only hunts a third of the bots
  return !other.bot || (other.bot.role !== 'idle' && (beast.e.id + other.id) % 3 === 0);
}

/** The nearest prey in sight that also meets the condition; `distance` is the felt distance (cm). */
export function findPrey(game: Game, beast: Beast, canAttack: (other: Ent, distance: number) => boolean): Ent | null {
  const { body } = beast.e;
  let best: Ent | null = null;
  let bestSquared = beast.s.see * beast.s.see;
  for (const other of game.ents) {
    if (!isPreyOf(beast, other)) continue;
    let squared = other.dist2(body);
    if (other.bot) squared *= BOT_DISTANCE_FACTOR;
    if (squared < bestSquared && canAttack(other, Math.sqrt(squared))) {
      bestSquared = squared;
      best = other;
    }
  }
  return best;
}

/** Starts the attack with the warning. */
export function takeAim(beast: Beast, victim: Ent) {
  const { e: animal, s: spec } = beast;
  beast.st = 'aim';
  beast.t = spec.aim;
  beast.target = victim;
  animal.setAct(Act.guard);
  victim.client?.event({ t: 'aim', id: animal.id, k: animal.kind, s: spec.aim });
}

/** The victim got away during the warning: a dash also counts as a dodge here. */
export function letSlip(game: Game, beast: Beast) {
  if (beast.target && evading(beast.target)) {
    dodged(game, beast.target, beast.e);
    beast.target = null;
  } else loseTarget(beast);
}

export function loseTarget(beast: Beast) {
  beast.target?.client?.event({ t: 'unaim', id: beast.e.id });
  beast.target = null;
}

/** Sets the point of the strike: where the victim will be after `lead` seconds. */
export function aimAhead(beast: Beast, lead: number) {
  const { x, y, z, vx, vy, vz } = beast.target!.body;
  beast.px = x + vx * lead;
  beast.py = y + vy * lead;
  beast.pz = z + vz * lead;
}

/** Result of the strike: a dash avoids it, otherwise it hits within `radius` of the point it was aimed at. */
export function strike(game: Game, beast: Beast, radius: number): boolean {
  const { target: victim, s: spec } = beast;
  if (!victim?.up || victim.gone) return false;
  const miss = Math.hypot(victim.body.x - beast.px, victim.body.y - beast.py, victim.body.z - beast.pz);
  if (victim.bot && game.rng.chance(0.5)) return false;
  if (evading(victim) || miss > radius) {
    dodged(game, victim, beast.e);
    return false;
  }
  game.combat.hurt(victim, spec.dmg * damageShare(victim) * (0.9 + 0.2 * game.rng.next()), beast.e, spec.key);
  if (victim.up) knockBack(beast, victim);
  return true;
}

function damageShare(victim: Ent): number {
  if (victim.bot) return BOT_DAMAGE;
  return victim.rookie ? ROOKIE_DAMAGE : 1;
}

/** A heavy blow throws a walking bee into the air. */
function knockBack(beast: Beast, victim: Ent) {
  const { body } = victim;
  const x = body.x - beast.e.body.x;
  const z = body.z - beast.e.body.z;
  const distance = Math.hypot(x, z) || 1;
  if (body.mode === Mode.walk && beast.s.dmg > 20 && victim.canFly) {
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
