// How bees react to hornets, robbers and mice: answering an alarm, joining the ball of bees around the hornet, stopping a
// robber at the entrance, mobbing a mouse on their comb, or fleeing into the hive.
import { Mode } from '../../shared/actions.ts';
import { BALL, Button, Kind } from '../../shared/constants.ts';
import { HIVE, Surface } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Brain } from './brain.ts';
import { countDuelists, isOnSameComb, startDuel } from './duel.ts';

/** From how far away an alarm is answered (cm). */
const ALARM_RADIUS = 130;
const GUARD_ALARM_RADIUS = 420;
/** Defenders do not follow a hornet further than this from the entrance (cm). */
const PURSUIT_RADIUS = 620;
/** Distance at which a bee can grab hold of the hornet (cm). */
const CLING_DISTANCE = 3.4;
/** From how far away a guard and any other bee notice a robber (cm), and how many fight the same one. */
const GUARD_SIGHT = 85;
const BEE_SIGHT = 15;
const MAX_DEFENDERS = 2;
/** A mouse on their comb is mobbed by more of them. */
const MAX_DEFENDERS_AGAINST_MOUSE = 5;
const DUEL_SECONDS = 14;
/** Robbers are only followed this far from the entrance (cm). */
const ROBBER_PURSUIT_RADIUS = 170;

/** Looks for an alarm or a hornet nearby and switches to defending or fleeing. */
export function noticeDanger(brain: Brain) {
  const { game, entity: bee } = brain;
  const { x, y, z } = bee.body;
  const isGuard = brain.role === 'guard';
  if (stopIntruder(brain, isGuard ? GUARD_SIGHT : BEE_SIGHT)) return;
  const alarm = game.combat.nearestAlarm(x, y, z, isGuard ? GUARD_ALARM_RADIUS : ALARM_RADIUS);
  // about half of the other bees answer; which ones changes with every alarm
  const isVolunteer = alarm !== null && (bee.id * 7 + Math.floor(alarm.t)) % 10 < 5 && bee.energy > 40;
  if (alarm && (isGuard || isVolunteer) && bee.hp > 45 && bee.inside < 0.9 + (isGuard ? 1 : 0)) {
    const hornet = nearestHornet(brain, alarm.x, alarm.y, alarm.z, 160);
    if (hornet) {
      brain.opponent = hornet;
      brain.state = 'defend';
      brain.timer = 24;
    }
  } else if (bee.inside < 0.3 && !isGuard) {
    const hornet = nearestHornet(brain, x, y, z, 26);
    if (hornet && hornet.clingers.size < 3) {
      brain.state = 'flee';
      brain.timer = 6;
    }
  }
}

/** Turns to a robber or a mouse in sight that has not enough opponents yet. */
function stopIntruder(brain: Brain, sight: number): boolean {
  const { game, entity: bee } = brain;
  if (bee.hp < 45 || bee.energy < 30) return false;
  for (const intruder of game.entities) {
    const isMouse = intruder.kind === Kind.mouse;
    if (!isMouse && !intruder.isRival) continue;
    if (!canStop(brain, intruder) || intruder.distanceSquaredTo(bee.body) > sight * sight) continue;
    if (countDuelists(game, intruder) >= (isMouse ? MAX_DEFENDERS_AGAINST_MOUSE : MAX_DEFENDERS)) continue;
    startDuel(brain, intruder, DUEL_SECONDS);
    return true;
  }
  return false;
}

function canStop({ game, entity: bee }: Brain, intruder: Entity): boolean {
  if (intruder.gone || !intruder.isOnFeet || intruder.hp <= 0) return false;
  // nobody runs after a mouse that has leapt away
  if (intruder.kind === Kind.mouse) return isOnSameComb(bee, intruder);
  const entrance = { x: HIVE.x, y: game.world.hiveY, z: HIVE.z + 60 };
  return intruder.distanceSquaredTo(entrance) < ROBBER_PURSUIT_RADIUS ** 2;
}

export function fightIntruder(brain: Brain, dt: number) {
  const { entity: bee, opponent: intruder } = brain;
  if (intruder && canStop(brain, intruder) && brain.timer > 0 && bee.hp > 20) {
    brain.duel.step(intruder, dt);
    return;
  }
  brain.state = 'start';
  brain.opponent = null;
  brain.timer = 0;
}

function nearestHornet(brain: Brain, x: number, y: number, z: number, radius: number): Entity | null {
  let nearest: Entity | null = null;
  let nearestSquared = radius * radius;
  for (const other of brain.game.entities) {
    if (!other.isHornet || !other.isOnFeet || other.inside >= 0.5 + (brain.home ? 1 : 0)) continue;
    const squared = other.distanceSquaredTo({ x, y, z });
    if (squared < nearestSquared) {
      nearestSquared = squared;
      nearest = other;
    }
  }
  return nearest;
}

/** Flies home at full speed. */
export function flee(brain: Brain) {
  const { entity: bee } = brain;
  const { body } = bee;
  const hornet = nearestHornet(brain, body.x, body.y, body.z, 60);
  if (brain.timer < 0 || bee.inside > 0.6 || !hornet) {
    brain.state = 'start';
    return;
  }
  if (body.mode === Mode.walk) {
    brain.rise();
    return;
  }
  const [x, y, z] = brain.game.world.gate(20);
  brain.fly(x, y, z, 1);
  bee.input.btn |= Button.sprint;
}

/** Joins the ball: grabs hold of the hornet and shivers. */
export function defend(brain: Brain) {
  const { entity: bee, opponent: hornet } = brain;
  const { body, input } = bee;
  if (!hornet || !canDefendAgainst(brain, hornet)) {
    brain.state = 'start';
    brain.opponent = null;
    brain.timer = 0;
    return;
  }
  if (body.mode === Mode.walk) {
    if (hornet.distanceSquaredTo(body) < 9) input.btn = Button.guard;
    else if (brain.home && body.tag === Surface.comb) brain.leaveHive();
    else brain.rise();
    return;
  }
  if (brain.home && body.z < HIVE.z + 62) {
    brain.leaveHive();
    return;
  }
  const target = hornet.body;
  const distance = brain.fly(
    target.x + target.vx * 0.12,
    target.y + target.vy * 0.12,
    target.z + target.vz * 0.12,
    1,
    hornet.distanceSquaredTo(body) > 900,
  );
  input.btn = (distance > 9 ? Button.sprint : 0) | (distance < CLING_DISTANCE ? Button.guard : 0);
  if (distance < CLING_DISTANCE) {
    input.wx = (target.x - body.x) / distance;
    input.wy = (target.y - body.y) / distance;
    input.wz = (target.z - body.z) / distance;
  }
}

function canDefendAgainst(brain: Brain, hornet: Entity): boolean {
  if (hornet.gone || !hornet.isOnFeet || brain.timer < 0 || brain.entity.hp < 22) return false;
  if (hornet.clingers.size >= BALL.maxBots) return false;
  const entrance = { x: HIVE.x, y: brain.game.world.hiveY, z: HIVE.z + 60 };
  return hornet.distanceSquaredTo(entrance) <= PURSUIT_RADIUS * PURSUIT_RADIUS;
}
