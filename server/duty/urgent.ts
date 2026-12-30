// Urgent duties interrupt other work: saving a wounded bee nearby, or fighting a hornet that attacks the hive.
import { Mode } from '../../shared/actions.ts';
import { HIVE } from '../../shared/world.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';
import { send } from './assign.ts';
import { finish, resume } from './completion.ts';
import { PLAIN } from './lessons.ts';
import type { Duty } from './types.ts';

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
export function call(game: Game, ent: Ent, kind: UrgentKind, target: Ent, seconds: number) {
  const { duty } = ent;
  if (!duty || !canBeCalled(ent, duty)) return false;
  if (game.time - (ent.called[kind] ?? -1e9) < CALL_INTERVAL[kind]) return false;
  ent.called[kind] = game.time;
  ent.duty = {
    k: kind,
    goal: kind === 'defend' ? 2 : 1,
    n: 0,
    job: kind === 'defend' ? 'guard' : 'nurse',
    step: PLAIN,
    who: target.id,
    ttl: seconds,
    back: duty,
  };
  send(game, ent);
  return true;
}

function canBeCalled(ent: Ent, duty: Duty): boolean {
  const { mode } = ent.body;
  const isStuck = mode === Mode.cell || mode === Mode.held;
  return !!ent.client && ent.isBee && ent.up && !isStuck && duty.who === undefined && duty.k !== 'emerge';
}

/** Once per second: is there somebody to fight or to save nearby? */
export function callIfNeeded(game: Game, ent: Ent): boolean {
  const hornet = findIntruder(game, ent);
  if (hornet && call(game, ent, 'defend', hornet, DEFEND_SECONDS)) return true;
  const wounded = findWoundedBot(game, ent);
  if (!wounded || ent.rookie || !call(game, ent, 'rescue', wounded, RESCUE_SECONDS)) return false;
  wounded.downT = Math.max(wounded.downT, RESCUE_DOWN_SECONDS);
  return true;
}

function findWoundedBot(game: Game, ent: Ent): Ent | undefined {
  return game.ents.find(
    (other) =>
      other !== ent &&
      other.bot &&
      other.isBee &&
      other.body.mode === Mode.down &&
      other.downT > MIN_RESCUE_SECONDS &&
      other.inside > 0.5 === ent.inside > 0.5 &&
      other.dist2(ent.body) < RESCUE_DISTANCE * RESCUE_DISTANCE,
  );
}

/** A hornet in front of the hive, if there was an alarm and the player is near and strong enough. */
function findIntruder(game: Game, ent: Ent): Ent | undefined {
  if (ent.rookie || ent.hp < 45 || ent.energy < 20) return undefined;
  const hasAlarm = game.combat.alarms.some((alarm) => game.time - alarm.t < ALARM_SECONDS);
  if (!hasAlarm) return undefined;
  const front = { x: HIVE.x, y: game.world.hiveY, z: HIVE.z + HIVE_FRONT };
  if (ent.dist2(front) > DEFENDER_DISTANCE * DEFENDER_DISTANCE) return undefined;
  return game.ents.find(
    ({ isHornet, up, inside, body }) =>
      isHornet && up && inside < 0.5 && Math.hypot(body.x - HIVE.x, body.z - HIVE.z - HIVE_FRONT) < INTRUDER_DISTANCE,
  );
}

/** Once per second: ends an urgent duty when its time or its reason is over. */
export function reviewUrgent(game: Game, ent: Ent, duty: Duty) {
  const target = game.byId.get(duty.who!);
  duty.ttl = (duty.ttl ?? 0) - 1;
  if (!target || isSettled(duty, target) || duty.ttl <= 0) {
    if (duty.n > 0) finish(game, ent, duty);
    else {
      ent.client?.event({ t: 'calm', k: duty.k });
      resume(game, ent, duty);
    }
    return;
  }
  const { x, y, z } = target.body;
  const hasMoved = !duty.at || Math.hypot(duty.at[0] - x, duty.at[1] - y, duty.at[2] - z) > TARGET_MOVED;
  if (hasMoved) send(game, ent);
}

/** Whether the bee has been saved or has died, or the hornet has been beaten or has left. */
function isSettled(duty: Duty, target: Ent): boolean {
  if (target.gone || !target.alive) return true;
  if (duty.k === 'rescue') return target.hp > 0;
  const { body } = target;
  return !target.up || target.inside > 0.5 || Math.hypot(body.x - HIVE.x, body.z - HIVE.z) > RETREAT_DISTANCE;
}
