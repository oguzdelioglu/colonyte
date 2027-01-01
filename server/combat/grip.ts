// Catching, carrying and breaking free: hornets seize bees, bees carry the wounded home, spider webs hold their prey.
import { Act, Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { type Body, takeoff } from '../../shared/move.ts';
import type { Entity } from '../entity.ts';
import { learnFromFight } from '../game/fairness.ts';
import type { Game } from '../game.ts';
import { dodged, evading } from '../wild.ts';
import { findTarget, tellIfSpared } from './targeting.ts';

const CATCH_REACH = 2.9;
const LIFT_REACH = 2.6;
/** A bee with less health than this cannot fight the grip off at once. */
const WEAK_HP = 50;
/** Time until the caught bee dies: injured and healthy (s). */
const KILL_INJURED_SECONDS = 3;
const KILL_SECONDS = 10;

/** Progress of the struggle (1 = free): per key press, per jerk of a bot, and the loss per second. */
const PRESS_AGAINST_JAWS = 0.085;
const PRESS_AGAINST_WEB = 0.075;
/** A hornet is stronger than a bee and tears the threads sooner. */
const HORNET_STRENGTH = 1.6;
/** Bots jerk seldom but hard: few get free from jaws in time, more from a web. Jerks per second, and what one is worth. */
const BOT_JERKS = 0.5;
const BOT_JERK_AGAINST_JAWS = 0.2;
const BOT_JERK_AGAINST_WEB = 0.25;
const STRUGGLE_LOSS = 0.06;

const isCatchable = (other: Entity) =>
  other.isBee && other.alive && !other.holder && other.body.mode !== Mode.cell && other.body.mode !== Mode.cling;

const isLiftable = (other: Entity) => other.isBee && other.hp <= 0 && other.body.mode === Mode.down && !other.holder;

// ---- hornet ----
/** The hornet seizes a bee in front of it; a healthy one often gets away with a wound. */
export function catchBee(game: Game, hornet: Entity) {
  const bee = findTarget(game, hornet, CATCH_REACH, isCatchable);
  if (!bee) {
    tellIfSpared(game, hornet, CATCH_REACH);
    return;
  }
  if (evading(bee)) {
    dodged(game, bee, hornet);
    return;
  }
  hornet.setAct(Act.bite, 0.34);
  const { body } = bee;
  const isEasy = body.mode === Mode.down || bee.hp < WEAK_HP;
  if (!isEasy && game.rng.chance(0.45)) {
    game.combat.hurt(bee, 12, hornet, 'hornet');
    return;
  }
  bee.holder = hornet;
  hornet.holding = bee;
  bee.struggle = 0;
  bee.heldSeconds = 0;
  body.mode = Mode.held;
  body.vx = 0;
  body.vy = 0;
  body.vz = 0;
  bee.setAct(Act.struggle);
  game.combat.alarm(body.x, body.y, body.z, bee);
  bee.client?.event({ t: 'grabbed' });
}

/** After a while the bee dies and becomes food for the larvae of the nest. */
export function carryPrey(game: Game, hornet: Entity, dt: number) {
  const bee = hornet.holding!;
  if (!bee.alive || bee.gone) {
    hornet.holding = null;
    return;
  }
  if (hornet.act === Act.none) hornet.setAct(Act.carry);
  bee.heldSeconds += dt;
  if (bee.heldSeconds <= (bee.hp <= 0 ? KILL_INJURED_SECONDS : KILL_SECONDS)) return;
  hornet.holding = null;
  bee.holder = null;
  bee.cause = 'hornet';
  game.die(bee, hornet);
  if (!learnFromFight(game, hornet, bee, 5)) return;
  takePrey(hornet, bee);
  game.count(hornet, 'prey', 1);
}

/** The hornet takes the dead animal along to the nest. */
export function takePrey(hornet: Entity, animal: Entity) {
  hornet.prey = Math.min(hornet.preyLimit, hornet.prey + 1);
  hornet.preyId = animal.id;
}

// ---- carrying the wounded ----
/** Picks up an injured bee in front. False if there is none. */
export function liftWounded(game: Game, bee: Entity): boolean {
  const patient = findTarget(game, bee, LIFT_REACH, isLiftable);
  if (!patient) return false;
  patient.holder = bee;
  bee.holding = patient;
  patient.body.mode = Mode.held;
  bee.setAct(Act.carry);
  return true;
}

/** The injured bee recovers as soon as it is put down in the hive. */
export function carryWounded(game: Game, bee: Entity) {
  const patient = bee.holding!;
  if (!patient.alive || patient.gone) {
    dropCarried(bee, false);
    return;
  }
  if (bee.act === Act.none) bee.setAct(Act.carry);
  if (bee.inside > 0.6 && bee.body.mode === Mode.walk) {
    dropCarried(bee, true);
    game.revive(patient, bee);
  } else if (bee.pressed(Button.guard)) dropCarried(bee, true);
}

export function dropCarried(carrier: Entity, free: boolean) {
  const { holding: carried } = carrier;
  if (!carried) return;
  carrier.holding = null;
  carried.holder = null;
  if (carrier.act === Act.carry) carrier.setAct(Act.none);
  if (!free || !carried.alive) return;
  carried.setAct(Act.none);
  carried.struggle = 0;
  if (carried.hp <= 0) {
    carried.body.mode = Mode.down;
    return;
  }
  jumpFree(carried.body, 0.8);
  carried.stun = 0;
}

function jumpFree(body: Body, strength: number) {
  body.nx = 0;
  body.ny = 1;
  body.nz = 0;
  takeoff(body, strength);
}

// ---- breaking free ----
/** A bee held by a hornet or a web breaks free by pressing keys again and again. */
export function struggle(game: Game, bee: Entity, dt: number) {
  const { holder } = bee;
  if (holder) {
    if (holder.gone || !holder.isOnFeet) {
      dropCarried(holder, true);
      return;
    }
  }
  if (bee.hp <= 0) {
    if (bee.act) bee.setAct(Act.none);
    return;
  }
  if (bee.act === Act.none) bee.setAct(Act.struggle);
  bee.struggle = Math.max(0, bee.struggle + effortOfKeys(bee) + effortOfBot(game, bee, dt) - dt * STRUGGLE_LOSS);
  bee.workProgress = Math.min(1, bee.struggle);
  if (bee.struggle < 1) return;
  bee.struggle = 0;
  bee.workProgress = 0;
  if (holder) escapeFromHolder(game, bee, holder);
  else if (bee.web >= 0) escapeFromWeb(game, bee);
}

function effortOfKeys(bee: Entity): number {
  const hasPressed = bee.pressed(Button.up) || bee.pressed(Button.attack) || bee.pressed(Button.use);
  if (!hasPressed) return 0;
  if (bee.holder) return PRESS_AGAINST_JAWS;
  return bee.isHornet ? PRESS_AGAINST_WEB * HORNET_STRENGTH : PRESS_AGAINST_WEB;
}

function effortOfBot(game: Game, { bot, holder }: Entity, dt: number): number {
  if (!bot || !game.rng.chance(BOT_JERKS * dt)) return 0;
  return holder ? BOT_JERK_AGAINST_JAWS : BOT_JERK_AGAINST_WEB;
}

function escapeFromHolder(game: Game, bee: Entity, holder: Entity) {
  holder.stun = 1;
  game.combat.hurt(holder, 4, bee, 'sting');
  dropCarried(holder, true);
  game.count(bee, 'escape', 1);
}

function escapeFromWeb(game: Game, bee: Entity) {
  game.hazards.tear(bee.web);
  bee.web = -1;
  bee.setAct(Act.none);
  jumpFree(bee.body, 0.6);
  game.count(bee, 'escape', 1);
}
