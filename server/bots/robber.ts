// The robber: a bee of another colony. It sways in front of the entrance and looks for a gap in the guard, slips in, fills
// its crop with honey and makes off. Whoever gets in its way is fought.
import { Hint, Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Button } from '../../shared/constants.ts';
import { HIVE, Surface } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import { isPlayerNear } from '../wild/placement.ts';
import type { Brain } from './brain.ts';
import { workOnCells } from './cell-work.ts';
import { countDuelists, startDuel } from './duel.ts';

/** How long it looks for a gap, and how long it flies in, takes honey and fights at most (s). */
const SCOUT_SECONDS = [5, 11] as const;
const ENTRY_SECONDS = 40;
const LOOT_SECONDS = 55;
const DUEL_SECONDS = 12;
/** After a fight it has a moment before it picks the next one (s). */
const PEACE_SECONDS = 5;
/** Distance of its swaying flight from the entrance, and from which on it counts as there (cm). */
const SCOUT_DISTANCE = 34;
/** Whoever is this near while it scouts is attacked (cm). */
const TEMPER_DISTANCE = 24;
const TEMPER_CHANCE = 0.3;
/** At this distance from the hive it is gone for good (cm). */
const GONE_DISTANCE = 460;
/** A raider looks for its prey for this long (s), attacks from this distance, and leaves unseen beyond this one (cm). */
const RAID_SECONDS = 15;
const RAID_ATTACK_DISTANCE = 45;
const OUT_OF_SIGHT = 170;

export function rob(brain: Brain, dt: number) {
  const { entity: robber } = brain;
  switch (brain.state) {
    case 'scout':
      scout(brain);
      break;
    case 'enter':
      if (brain.landOnComb(brain.side, brain.game.world.hiveY + 4, HIVE.z)) {
        brain.state = 'loot';
        brain.timer = LOOT_SECONDS;
      } else if (brain.timer < 0) brain.state = 'escape';
      break;
    case 'loot':
      loot(brain);
      break;
    case 'duel':
      fight(brain, dt);
      break;
    case 'raid':
      comeCloser(brain);
      break;
    case 'escape':
      makeOff(brain);
      break;
    default:
      brain.state = robber.nectar >= 1 ? 'escape' : 'scout';
      brain.timer = brain.game.rng.range(...SCOUT_SECONDS);
  }
}

/** Swings from side to side with the head to the entrance, as robbers do, and dodges the guards. */
function scout(brain: Brain) {
  const { game, entity: robber } = brain;
  const { body, input, id } = robber;
  if (body.mode === Mode.walk) {
    brain.rise();
    return;
  }
  const [x, y, z] = game.world.gate(SCOUT_DISTANCE);
  const sway = game.time * 1.7 + id;
  const distance = brain.fly(
    x + Math.sin(sway) * 13,
    y + 4 + Math.sin(sway * 1.9) * 4,
    z + Math.sin(sway * 0.6) * 8,
    1,
    robber.distanceSquaredTo({ x, y, z }) > 1600,
    6,
  );
  if (distance > 40) {
    // the time for scouting starts at the entrance
    brain.timer = Math.max(brain.timer, 4);
    return;
  }
  input.yaw = Math.atan2(body.x - x, body.z - (z - SCOUT_DISTANCE));
  const nearby = brain.thoughts % 5 === 0 && game.rng.chance(TEMPER_CHANCE) ? findOffender(brain) : null;
  if (nearby) {
    attack(brain, nearby);
    return;
  }
  if (brain.timer > 0) return;
  brain.side = game.rng.pick([1, 2, 3, 4]);
  brain.state = 'enter';
  brain.timer = ENTRY_SECONDS;
}

/** A bee that comes too near. New players are left alone, and nobody is attacked by two robbers at once. */
function findOffender(brain: Brain): Entity | null {
  const { game, entity: robber } = brain;
  if (game.time < brain.peaceUntil) return null;
  let nearest: Entity | null = null;
  let nearestSquared = TEMPER_DISTANCE * TEMPER_DISTANCE;
  for (const bee of game.entities) {
    if (!bee.isBee || !bee.isOnFeet || bee.isProtected || bee.isUntouchable) continue;
    if (bee.holder || bee.grapple || bee.inside > 0.6) continue;
    const squared = bee.distanceSquaredTo(robber.body);
    if (squared < nearestSquared && countDuelists(game, bee) === 0) {
      nearest = bee;
      nearestSquared = squared;
    }
  }
  return nearest;
}

export function attack(brain: Brain, bee: Entity) {
  if (brain.state === 'escape') return;
  const isNew = brain.opponent !== bee;
  startDuel(brain, bee, DUEL_SECONDS);
  if (isNew) bee.client?.event({ t: 'hunt', id: brain.entity.id, rival: 1 });
}

/** Flies to somebody who gathers, to take away what is in the crop. */
export function startRaid(brain: Brain, prey: Entity) {
  brain.isRaider = true;
  brain.opponent = prey;
  brain.state = 'raid';
  brain.timer = RAID_SECONDS;
}

function comeCloser(brain: Brain) {
  const { entity: robber, opponent: prey } = brain;
  if (!prey || prey.gone || !prey.isOnFeet || brain.timer < 0) {
    brain.state = 'escape';
    return;
  }
  const { x, y, z } = prey.body;
  if (robber.distanceSquaredTo(prey.body) < RAID_ATTACK_DISTANCE ** 2) attack(brain, prey);
  else brain.fly(x, y + 6, z, 1, true);
}

function fight(brain: Brain, dt: number) {
  const { game, entity: robber, opponent } = brain;
  const hasOpponent = !!opponent && !opponent.gone && opponent.isOnFeet && !opponent.isUntouchable;
  const isOver = !hasOpponent || opponent.body.mode === Mode.cell || brain.timer < 0;
  if (isOver || opponent.distanceSquaredTo(robber.body) > 90 * 90) {
    brain.opponent = null;
    brain.peaceUntil = game.time + PEACE_SECONDS;
    if (brain.isRaider) brain.state = 'escape';
    else brain.state = robber.inside > 0.5 ? 'enter' : 'start';
    brain.timer = ENTRY_SECONDS;
    return;
  }
  brain.duel.step(opponent, dt);
}

function loot(brain: Brain) {
  const { entity: robber } = brain;
  const { body } = robber;
  if (body.mode !== Mode.walk || body.tag !== Surface.comb) {
    brain.state = 'enter';
    return;
  }
  const isBusy = robber.nectar < 1 && brain.timer > 0 && workOnCells(brain, Hint.loot, Cell.honey);
  if (!isBusy) brain.state = 'escape';
}

function makeOff(brain: Brain) {
  const { game, entity: robber } = brain;
  const { body, input, id } = robber;
  if (!brain.leaveHive()) return;
  if (body.mode === Mode.walk) {
    brain.rise();
    return;
  }
  // out of a field it simply flies on, away from the hive
  const angle = brain.isRaider ? Math.atan2(body.x - HIVE.x, body.z - HIVE.z) : Math.sin(id * 1.7);
  const startX = brain.isRaider ? body.x : HIVE.x;
  const startZ = brain.isRaider ? body.z : HIVE.z;
  brain.fly(startX + Math.sin(angle) * 900, game.world.height(body.x, body.z) + 110, startZ + Math.cos(angle) * 900);
  if (robber.energy > 20) input.btn = Button.sprint;
  const isFarFromHive = Math.hypot(body.x - HIVE.x, body.z - HIVE.z) > GONE_DISTANCE;
  const isSeen = brain.isRaider && isPlayerNear(game, body.x, body.y, body.z, OUT_OF_SIGHT);
  if (isFarFromHive && !isSeen) game.remove(robber);
}
