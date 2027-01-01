// The bot hornet: hunts bees at the hive and in the meadow, feeds the larvae in its nest and rests there.
import { Act, Hint, Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { HIVE, NEST } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Brain } from './brain.ts';

/** From how far away a hunting hornet sees its prey (cm). */
const SIGHT = 95;
/** Shortest time between two attacks on the same player (s): it shrinks with the age of the bee (days). */
const HUNT_PAUSE_SECONDS = 330;
const HUNT_PAUSE_PER_DAY = 6;
const MIN_HUNT_PAUSE_SECONDS = 150;
/** With less health than this it goes home. One that has come for a swarm gives up sooner. */
const WOUNDED = 34;
const DISCOURAGED = 62;
/** Energy with which it leaves the nest, and with which it does when the larvae have hardly any juice left. */
const RESTED = 85;
const HUNGRY = 55;
const SCARCE_JUICE = 5;
/** For a swarm it comes back again and again, until somebody draws it away: with this chance, for so long (s). */
const RAID_SECONDS = 40;
const TURN_CHANCE = 0.4;
const TURN_SECONDS = [3.5, 6] as const;
/** Values of `target` while hunting. */
const AT_HIVE = 0;
const AT_LAIR = 1;
/** Middle of the comb on which they rest, along the axis of the nest (cm), and how far from it each has its own place. */
const RESTING_PLACE = -14;
const RESTING_CIRCLE = 6;
/** They fly so high above the comb, and come down when they are this near to their place (cm). */
const OVER_COMB = 11.5;
const AT_PLACE = 3;

/** Point on the axis of the nest: `along` cm from the middle towards the entrance, `lift` cm higher. */
const onNestAxis = (nestY: number, along: number, lift = 0): [number, number, number] => [
  NEST.x + NEST.ax * along,
  nestY + NEST.ay * along + lift,
  NEST.z + NEST.az * along,
];

function flyAlongNest(brain: Brain, along: number, lift: number, top: number): number {
  const [x, y, z] = onNestAxis(brain.game.world.nestY, along, lift);
  return brain.fly(x, y, z, top, false);
}

export function huntAsHornet(brain: Brain, dt: number) {
  const { game, entity: hornet } = brain;
  const { body } = hornet;
  const alongNest = (body.x - NEST.x) * NEST.ax + (body.z - NEST.z) * NEST.az;
  const isInNest =
    Math.hypot(body.x - NEST.x, body.y - game.world.nestY, body.z - NEST.z) < 85 && alongNest < NEST.half + 4;
  chooseUrgentState(brain);
  switch (brain.state) {
    case 'escape':
      shakeOffBees(brain);
      break;
    case 'nest':
      restInNest(brain, isInNest);
      break;
    case 'home':
      flyHome(brain, alongNest, isInNest);
      break;
    case 'hunt':
      lookForPrey(brain, alongNest, isInNest);
      break;
    case 'chase':
      chase(brain, dt);
      break;
    default:
      brain.state = isInNest ? 'nest' : 'hunt';
      brain.timer = game.rng.range(8, 30);
  }
}

/** Bees on the back, injuries and prey to carry home come before everything else. */
function chooseUrgentState(brain: Brain) {
  const { entity: hornet } = brain;
  if (hornet.clingers.size > 2) {
    brain.state = 'escape';
    brain.timer = 5;
  }
  const limit = brain.isRaider ? DISCOURAGED : WOUNDED;
  if (hornet.hp < limit && brain.state !== 'home' && brain.state !== 'nest') {
    brain.state = 'home';
    brain.timer = 60;
  }
  if ((hornet.holding || hornet.prey > 0) && brain.state !== 'nest') brain.state = 'home';
}

/** Night, rain and cold keep hornets in the nest. */
function staysInNest(brain: Brain): boolean {
  const { night, rain, temp } = brain.game.sky;
  return night > 0.5 || rain > 0.3 || temp < 12;
}

function shakeOffBees(brain: Brain) {
  const { entity: hornet } = brain;
  const { input } = hornet;
  const angle = brain.game.rng.range(0, 6.28);
  input.wx = Math.cos(angle);
  input.wz = Math.sin(angle);
  input.wy = 0.6;
  input.btn = Button.sprint | (brain.thoughts % 2 ? Button.attack : 0);
  if (!hornet.clingers.size || brain.timer < 0) brain.state = 'home';
}

// ---- nest ----
function restInNest(brain: Brain, isInNest: boolean) {
  const { entity: hornet } = brain;
  const { rng } = brain.game;
  const { body, input } = hornet;
  if (body.mode !== Mode.walk) {
    if (isInNest) landInNest(brain);
    else brain.state = 'home';
    return;
  }
  brain.stop();
  if (hornet.hint === Hint.feedNest || hornet.hint === Hint.secretion) {
    input.btn = Button.use;
    return;
  }
  const enough = brain.game.nest.sugar > SCARCE_JUICE ? RESTED : HUNGRY;
  const isRested = hornet.energy > enough && hornet.hp > 70 && !staysInNest(brain) && brain.timer < 0;
  if (isRested || hornet.prey > 0) {
    brain.state = hornet.prey > 0 ? 'home' : 'hunt';
    brain.timer = rng.range(50, 90);
    brain.rise();
  } else if (hornet.act === Act.none && rng.chance(0.02)) hornet.setAct(Act.groom);
}

/** Every hornet has its own place on the comb. */
function landInNest(brain: Brain) {
  const { input, id } = brain.entity;
  const [x, y, z] = onNestAxis(brain.game.world.nestY, RESTING_PLACE, OVER_COMB);
  const angle = (id * 2.4) % 6.28;
  const distance = brain.fly(
    x + Math.cos(angle) * RESTING_CIRCLE,
    y,
    z + Math.sin(angle) * RESTING_CIRCLE,
    0.8,
    false,
    6,
  );
  if (distance >= AT_PLACE) return;
  input.wy = -1;
  input.wx = 0;
  input.wz = 0;
  input.btn = Button.use;
}

function flyHome(brain: Brain, alongNest: number, isInNest: boolean) {
  const { game, entity: hornet } = brain;
  const { body, input } = hornet;
  if (body.mode === Mode.walk) {
    brain.rise();
    return;
  }
  if (isInNest || isOnEntranceAxis(brain, alongNest)) {
    flyAlongNest(brain, Math.max(RESTING_PLACE, alongNest - 30), 6, 0.9);
    if (alongNest < 10) {
      brain.state = 'nest';
      brain.timer = game.rng.range(10, 25);
    }
    return;
  }
  const [x, y, z] = onNestAxis(game.world.nestY, 118, 4);
  const distance = Math.hypot(body.x - x, body.z - z);
  if (distance > 26) brain.fly(x, y, z);
  else flyAlongNest(brain, 60, 2, 0.8);
  if (distance > 80 && !hornet.holding) input.btn |= Button.sprint;
}

function isOnEntranceAxis(brain: Brain, alongNest: number): boolean {
  if (alongNest <= 40) return false;
  const { body } = brain.entity;
  const [x, y, z] = onNestAxis(brain.game.world.nestY, alongNest);
  return Math.hypot(body.x - x, body.y - y, body.z - z) < 8;
}

// ---- hunt ----
function lookForPrey(brain: Brain, alongNest: number, isInNest: boolean) {
  const { game, entity: hornet } = brain;
  const { body } = hornet;
  if (body.mode === Mode.walk) {
    brain.rise();
    return;
  }
  if (isInNest || (alongNest > 0 && Math.hypot(body.x - NEST.x, body.z - NEST.z) < 100)) {
    flyAlongNest(brain, 150, 20, 1);
    return;
  }
  if (brain.timer < 0 || staysInNest(brain) || hornet.energy < 35) {
    brain.state = 'home';
    return;
  }
  if (brain.target < 0 || game.time > brain.lairUntil) chooseLair(brain);
  const distance = flyToLair(brain);
  if (distance >= 70) return;
  hornet.setAct(Act.hawk);
  if (distance < 14) brain.stop();
  const prey = findPrey(brain);
  if (prey && brain.thoughts % 6 === 0) startChase(brain, prey, game.rng.range(5, 9));
}

/** Waits in front of the hive or where a bee is working outside. */
function chooseLair(brain: Brain) {
  const { rng, entities, time, world } = brain.game;
  brain.target = rng.chance(0.45) ? AT_HIVE : AT_LAIR;
  brain.lairUntil = time + rng.range(14, 24);
  if (brain.target === AT_HIVE) return;
  const bee = rng.pick(entities);
  if (bee?.isBee && bee.inside < 0.1 && bee.isOnFeet && !bee.isProtected && !bee.isUntouchable) {
    const { x, y, z } = bee.body;
    brain.lair = [x, Math.max(y, world.height(x, z)) + 28, z];
  } else brain.target = AT_HIVE;
}

function flyToLair(brain: Brain): number {
  const { time, world } = brain.game;
  if (brain.target === AT_HIVE)
    return brain.fly(HIVE.x + Math.sin(time * 0.35 + brain.entity.id) * 34, world.hiveY + 14, HIVE.z + 122);
  const { lair } = brain;
  return brain.fly(lair[0]!, lair[1]!, lair[2]!);
}

function findPrey(brain: Brain): Entity | null {
  const { body } = brain.entity;
  let best: Entity | null = null;
  let bestDistance = SIGHT * SIGHT;
  for (const bee of brain.game.entities) {
    if (!bee.isBee || !bee.isOnFeet || bee.isUntouchable || bee.inside >= 0.2 || bee.holder) continue;
    if (bee.body.mode === Mode.cling || bee.age <= 0.2 || !isFairGame(brain, bee)) continue;
    const distance = bee.distanceSquaredTo(body) * (bee.client ? 0.6 : 1);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = bee;
    }
  }
  return best;
}

/** Players are only attacked from time to time, new players never. The older the bee, the shorter the pause. */
function isFairGame(brain: Brain, bee: Entity): boolean {
  if (!bee.owner) return true;
  const pause = Math.max(MIN_HUNT_PAUSE_SECONDS, HUNT_PAUSE_SECONDS - HUNT_PAUSE_PER_DAY * bee.age);
  return !bee.isProtected && brain.game.time - bee.hunted > pause;
}

/** Goes after this bee; a player is told about it. */
export function startChase(brain: Brain, bee: Entity, seconds: number) {
  const { game, entity: hornet } = brain;
  brain.opponent = bee;
  brain.state = 'chase';
  brain.timer = seconds;
  brain.retreatTime = 0;
  hornet.setAct(Act.none);
  if (!bee.owner) return;
  bee.hunted = game.time;
  bee.client?.event({ t: 'hunt', id: hornet.id });
}

/** Goes for the queen of a swarm as soon as it has nothing else on its mind. */
export function pursue(brain: Brain, queen: Entity) {
  if (brain.state === 'hunt' || brain.state === 'start') startChase(brain, queen, RAID_SECONDS);
}

/** Somebody who stings it may draw it away from the queen for a while. */
export function turnAgainst(brain: Brain, bee: Entity) {
  const { rng } = brain.game;
  const isBusy = brain.state !== 'chase' || brain.opponent === bee || brain.opponent?.isBee;
  if (isBusy || bee.isProtected || bee.isChild || !rng.chance(TURN_CHANCE)) return;
  startChase(brain, bee, rng.range(...TURN_SECONDS));
}

function chase(brain: Brain, dt: number) {
  const { game, entity: hornet, opponent: bee } = brain;
  const { body, input } = hornet;
  if (!bee || hasLostPrey(brain, bee)) {
    brain.state = 'hunt';
    brain.timer = Math.max(brain.timer, 25);
    brain.lairUntil = 0;
    return;
  }
  // after biting a player or a queen it turns away before the next attack: that leaves a moment to escape
  const isSpared = bee.owner || !bee.isBee;
  const hasJustBitten = isSpared && bee.lastBy === hornet && game.time - bee.lastHurt < 0.3;
  if (hasJustBitten) brain.retreatTime = game.rng.range(1.5, 2.4);
  if (bee.client && brain.thoughts % 10 === 0) bee.client.event({ t: 'chase', id: hornet.id });
  if (brain.retreatTime > 0) {
    brain.retreatTime -= dt;
    brain.fly(body.x + body.hx * 40, body.y + 14, body.z + body.hz * 40, 0.9);
    return;
  }
  const target = bee.body;
  const distance = brain.fly(
    target.x + target.vx * 0.1,
    target.y + target.vy * 0.1,
    target.z + target.vz * 0.1,
    1,
    bee.distanceSquaredTo(body) > 500,
  );
  if (distance < 6) aimAt(brain, bee);
  input.btn = distance > 16 && hornet.energy > 50 ? Button.sprint : 0;
  // a queen is too heavy to be carried away
  const canCarry = bee.isBee && (bee.hp < 60 || !bee.isOnFeet);
  if (distance < 2.9 && brain.thoughts % 2) input.btn = canCarry ? Button.guard : Button.attack;
}

function hasLostPrey(brain: Brain, bee: Entity): boolean {
  if (bee.gone || !bee.alive || bee.isUntouchable || bee.inside > 0.4 || brain.timer < 0) return true;
  if (bee.holder && bee.holder !== brain.entity) return true;
  return bee.owner !== null && bee.hp <= 0;
}

/** Flies straight at the bee and looks at it: bites only hit what is in front. */
function aimAt(brain: Brain, bee: Entity) {
  const { body, input } = brain.entity;
  const x = bee.body.x - body.x;
  const y = bee.body.y - body.y;
  const z = bee.body.z - body.z;
  const distance = Math.hypot(x, y, z) || 1;
  input.yaw = Math.atan2(-x, -z);
  input.pitch = Math.asin(y / distance);
  input.wx = x / distance;
  input.wy = y / distance;
  input.wz = z / distance;
}
