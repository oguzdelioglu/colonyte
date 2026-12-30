import { Mode } from '../../shared/actions.ts';
import { DOWN_S } from '../../shared/constants.ts';
import { Flag, type SelfState } from '../../shared/protocol.ts';
import { clamp } from '../../shared/rng.ts';
import { Surf } from '../../shared/world.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';

/** The display warns of an alarm for this long, in seconds. */
const ALARM_SECONDS = 8;
/** Older actions look the same, in seconds. */
const MAX_ACTION_AGE = 16;

function flagsOf(game: Game, ent: Ent): number {
  const { body } = ent;
  const isDanceReady = ent.site && body.tag === Surf.comb && body.mode === Mode.walk;
  const hasAlarm = game.combat.alarms.some((alarm) => game.time - alarm.t < ALARM_SECONDS);
  return (
    (ent.canFly ? Flag.canFly : 0) |
    (ent.inside > 0.5 ? Flag.inside : 0) |
    (ent.sheltered ? Flag.sheltered : 0) |
    (isDanceReady ? Flag.danceReady : 0) |
    (hasAlarm ? Flag.alarm : 0) |
    (ent.prey > 0 ? Flag.prey : 0) |
    (ent.holding ? Flag.holding : 0) |
    (ent.holder ? Flag.held : 0) |
    (ent.web >= 0 ? Flag.web : 0) |
    (ent.dash > 0 ? Flag.dash : 0) |
    (ent.has('quick') ? Flag.quick : 0) |
    (ent.cargo > 0 ? Flag.cargo : 0)
  );
}

/** What a player is told about their own bee in every snapshot. */
export function describeSelf(game: Game, ent: Ent): SelfState {
  return {
    ...ent.body,
    ack: ent.ack,
    id: ent.id,
    act: ent.act,
    actAge: Math.min(ent.actT, MAX_ACTION_AGE),
    speed: ent.speed,
    windX: game.sky.windX,
    windZ: game.sky.windZ,
    flags: flagsOf(game, ent),
    energy: ent.energy,
    heat: ent.heat,
    hp: Math.min(100, ent.hp),
    wear: ent.wear,
    nectar: ent.nectar,
    pollen: ent.pollen,
    pollenSp: ent.pollenSp,
    water: ent.water,
    resin: ent.resin,
    wax: ent.wax,
    jelly: ent.jelly,
    wet: ent.wet,
    age: ent.age,
    hint: ent.hint,
    hintRef: ent.hintRef,
    // wounded, the ring shows the time that is left
    prog: ent.hp <= 0 ? clamp(ent.downT / DOWN_S) : ent.prog,
    sweet: ent.sweet,
    wide: ent.wide,
    pace: ent.pace,
    spent: ent.spent ? 1 : 0,
    meter: ent.meter,
    clingers: ent.clingers.size,
  };
}
