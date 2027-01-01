// Urgent duties interrupt other work: saving a wounded bee nearby, or fighting a hornet that attacks the hive.
import { Mode } from '../../shared/actions.ts';
import { HIVE } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { send } from './assign.ts';
import { finish, resume } from './completion.ts';
import { PLAIN } from './lessons.ts';
import { type Duty, isInterruption } from './types.ts';

type UrgentKind = 'defend' | 'rescue';

/** A player is not called again for the same reason within this time, in seconds. */
const CALL_INTERVAL: Record<UrgentKind, number> = { defend: 150, rescue: 60 };
const DEFEND_SECONDS = 60;
const RESCUE_SECONDS = 45;
/** A wounded bot holds out at least this long once a player is called, in seconds. */
const RESCUE_DOWN_SECONDS = 40;
/** Nobody is called to a bee that dies sooner than this, in seconds. */
const MIN_RESCUE_SECONDS = 8;
const RESCUE_DISTANCE = 90;
/** An alarm older than this is over, in seconds. */
const ALARM_SECONDS = 10;
/** Distances from the front of the hive, in cm. */
const HIVE_FRONT = 60;
const DEFENDER_DISTANCE = 330;
const INTRUDER_DISTANCE = 210;
/** The hornet has given up when it is this far from the hive, in cm. */
const RETREAT_DISTANCE = 420;
/** The place on the compass is refreshed when the target has moved this far, in cm. */
const TARGET_MOVED = 12;

/** Interrupts the player's work with an urgent duty. False when the player cannot come. */
export function call(game: Game, entity: Entity, kind: UrgentKind, target: Entity, seconds: number) {
  const { duty } = entity;
  if (!duty || !canBeCalled(entity, duty)) return false;
  if (game.time - (entity.called[kind] ?? -1e9) < CALL_INTERVAL[kind]) return false;
  entity.called[kind] = game.time;
  entity.duty = {
    k: kind,
    goal: kind === 'defend' ? 2 : 1,
    n: 0,
    job: kind === 'defend' ? 'guard' : 'nurse',
    step: PLAIN,
    who: target.id,
    ttl: seconds,
    back: duty,
  };
  send(game, entity);
  return true;
}

function canBeCalled(entity: Entity, duty: Duty): boolean {
  const { mode } = entity.body;
  const isStuck = mode === Mode.cell || mode === Mode.held;
  return !!entity.client && entity.isBee && entity.isOnFeet && !isStuck && !isInterruption(duty) && duty.k !== 'emerge';
}

/** Once per second: is there somebody to fight or to save nearby? */
export function callIfNeeded(game: Game, entity: Entity): boolean {
  const hornet = findIntruder(game, entity);
  if (hornet && call(game, entity, 'defend', hornet, DEFEND_SECONDS)) return true;
  const wounded = findWoundedBot(game, entity);
  if (!wounded || entity.rookie || !call(game, entity, 'rescue', wounded, RESCUE_SECONDS)) return false;
  wounded.downSeconds = Math.max(wounded.downSeconds, RESCUE_DOWN_SECONDS);
  return true;
}

function findWoundedBot(game: Game, entity: Entity): Entity | undefined {
  return game.entities.find(
    (other) =>
      other !== entity &&
      other.bot &&
      other.isBee &&
      other.body.mode === Mode.down &&
      other.downSeconds > MIN_RESCUE_SECONDS &&
      other.inside > 0.5 === entity.inside > 0.5 &&
      other.distanceSquaredTo(entity.body) < RESCUE_DISTANCE * RESCUE_DISTANCE,
  );
}

/** A hornet in front of the hive, if there was an alarm and the player is near and strong enough. */
function findIntruder(game: Game, entity: Entity): Entity | undefined {
  if (entity.rookie || entity.hp < 45 || entity.energy < 20) return undefined;
  const hasAlarm = game.combat.alarms.some((alarm) => game.time - alarm.t < ALARM_SECONDS);
  if (!hasAlarm) return undefined;
  const front = { x: HIVE.x, y: game.world.hiveY, z: HIVE.z + HIVE_FRONT };
  if (entity.distanceSquaredTo(front) > DEFENDER_DISTANCE * DEFENDER_DISTANCE) return undefined;
  return game.entities.find(
    ({ isHornet, isOnFeet, inside, body }) =>
      isHornet &&
      isOnFeet &&
      inside < 0.5 &&
      Math.hypot(body.x - HIVE.x, body.z - HIVE.z - HIVE_FRONT) < INTRUDER_DISTANCE,
  );
}

/** Once per second: ends an urgent duty when its time or its reason is over. */
export function reviewUrgent(game: Game, entity: Entity, duty: Duty) {
  const target = game.byId.get(duty.who!);
  duty.ttl = (duty.ttl ?? 0) - 1;
  if (!target || isSettled(duty, target) || duty.ttl <= 0) {
    if (duty.n > 0) finish(game, entity, duty);
    else {
      entity.client?.event({ t: 'calm', k: duty.k });
      resume(game, entity, duty);
    }
    return;
  }
  const { x, y, z } = target.body;
  const hasMoved = !duty.at || Math.hypot(duty.at[0] - x, duty.at[1] - y, duty.at[2] - z) > TARGET_MOVED;
  if (hasMoved) send(game, entity);
}

/** Whether the bee has been saved or has died, or the hornet has been beaten or has left. */
function isSettled(duty: Duty, target: Entity): boolean {
  if (target.gone || !target.alive) return true;
  if (duty.k === 'rescue') return target.hp > 0;
  const { body } = target;
  return !target.isOnFeet || target.inside > 0.5 || Math.hypot(body.x - HIVE.x, body.z - HIVE.z) > RETREAT_DISTANCE;
}
