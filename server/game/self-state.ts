import { Mode } from '../../shared/actions.ts';
import { Flag, type SelfState } from '../../shared/protocol.ts';
import { clamp } from '../../shared/rng.ts';
import { Surface } from '../../shared/world.ts';
import { canShake } from '../combat/ball.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** The display warns of an alarm for this long, in seconds. */
const ALARM_SECONDS = 8;
/** Older actions look the same, in seconds. */
const MAX_ACTION_AGE = 16;

function flagsOf(game: Game, entity: Entity): number {
  const { body } = entity;
  const isDanceReady = entity.site && body.tag === Surface.comb && body.mode === Mode.walk;
  const hasAlarm = game.combat.alarms.some((alarm) => game.time - alarm.t < ALARM_SECONDS);
  return (
    (entity.canFly ? Flag.canFly : 0) |
    (entity.inside > 0.5 ? Flag.inside : 0) |
    (entity.sheltered ? Flag.sheltered : 0) |
    (entity.isProtected ? Flag.spared : 0) |
    (entity.canDashTwice ? Flag.twice : 0) |
    (isDanceReady ? Flag.danceReady : 0) |
    (hasAlarm ? Flag.alarm : 0) |
    (entity.stun > 0 ? Flag.stunned : 0) |
    (entity.prey > 0 ? Flag.prey : 0) |
    (entity.holding ? Flag.holding : 0) |
    (entity.holder ? Flag.held : 0) |
    (entity.web >= 0 ? Flag.web : 0) |
    (entity.dash > 0 || canShake(entity) ? Flag.dash : 0) |
    (entity.has('quick') ? Flag.quick : 0) |
    (entity.cargo > 0 ? Flag.cargo : 0)
  );
}

/** What a player is told about their own bee in every snapshot. */
export function describeSelf(game: Game, entity: Entity): SelfState {
  return {
    ...entity.body,
    ack: entity.ack,
    id: entity.id,
    act: entity.act,
    actAge: Math.min(entity.actSeconds, MAX_ACTION_AGE),
    speed: entity.speed,
    windX: entity.isInLee ? 0 : game.sky.windX,
    windZ: entity.isInLee ? 0 : game.sky.windZ,
    flags: flagsOf(game, entity),
    energy: entity.energy,
    heat: entity.heat,
    hp: Math.min(100, entity.hp),
    wear: entity.wear,
    nectar: entity.nectar,
    pollen: entity.pollen,
    pollenSp: entity.pollenSp,
    water: entity.water,
    resin: entity.resin,
    wax: entity.wax,
    jelly: entity.jelly,
    wet: entity.wet,
    age: entity.age,
    hint: entity.hint,
    hintTarget: entity.hintTarget,
    // wounded, the ring shows the time that is left
    workProgress: entity.hp <= 0 ? clamp(entity.downSeconds / entity.rescueSeconds) : entity.workProgress,
    zoneStart: entity.zoneStart,
    zoneWidth: entity.zoneWidth,
    pace: entity.pace,
    mustRelease: entity.mustRelease ? 1 : 0,
    meter: entity.meter,
    clingers: entity.clingers.size,
    carrier: entity.carrier?.id ?? 0,
    seat: entity.seat,
  };
}
