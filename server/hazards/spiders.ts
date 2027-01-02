// The web spiders. Each one lives in its web: it goes to whatever hangs there, and it strikes back at a player who comes
// close or attacks it. A strike is announced like those of the other animals, so a dash avoids it.
import { Act, Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import type { Web } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { dodged, evading } from '../wild.ts';

export const SPIDER_HP = 60;
/** Damage of a bite: prey that hangs in the web, and an opponent outside of it. */
const PREY_DAMAGE = 13;
const STRIKE_DAMAGE = 15;
/** The spider waits this long before it goes to its prey: the time to break free (s). */
const PREY_DELAY_SECONDS = 4;
/** So near it bites, in cm. */
const AT_PREY = 1.4;
/** A killed spider is replaced after this time (s). */
const RETURN_SECONDS = 120;

/** A player this near is an opponent, and so is whoever has hurt the spider in the last seconds (cm, s). */
const NOTICE_DISTANCE = 3.6;
const ANGER_SECONDS = 8;
const ANGRY_DISTANCE = 9;
const STRIKE_REACH = 4;
/** Warning before a strike, and the pause after it (s). */
const AIM_SECONDS = 0.8;
const STRIKE_PAUSE_SECONDS = 2;

/** Speed toward prey, toward an opponent and back to the middle (cm/s). */
const PREY_SPEED = 1.7;
const LUNGE_SPEED = 5;
const RETURN_SPEED = 1;

/** A bee that hangs in the web as part of a task, see ../scenes/cobweb.ts, and the seconds until the spider is there. */
export interface Quarry {
  bee: Entity;
  seconds: number;
}

export interface Spider {
  animal: Entity;
  quarry: Quarry | null;
  /** Who it is about to strike, and the seconds until then. */
  target: Entity | null;
  aimLeft: number;
  cooldown: number;
  /** Seconds since its death. */
  deadSeconds: number;
}

export function spawnSpider(game: Game, web: Web): Spider {
  const animal = game.spawn(Kind.spider);
  Object.assign(animal.body, { ny: 0, nx: web.nx, nz: web.nz, hx: 0, hy: -1, hz: 0, mode: Mode.walk });
  animal.hp = SPIDER_HP;
  sitInWeb(animal, web);
  return { animal, quarry: null, target: null, aimLeft: 0, cooldown: 0, deadSeconds: 0 };
}

export function sitInWeb({ body }: Entity, { x, y, z }: Web) {
  body.x = x;
  body.y = y;
  body.z = z;
}

/** After its death another spider takes over the web. Returns the spider that lives there now. */
export function replaceDead(game: Game, spider: Spider, web: Web, dt: number): Spider {
  spider.deadSeconds += dt;
  if (spider.target) loseTarget(spider);
  return spider.deadSeconds > RETURN_SECONDS ? spawnSpider(game, web) : spider;
}

/** One step of a living spider. `prey` hangs in its web; `isWebIntact`: otherwise it has to stay at the edge. */
export function stepSpider(
  game: Game,
  spider: Spider,
  web: Web,
  prey: Entity | null,
  isWebIntact: boolean,
  dt: number,
) {
  spider.cooldown = Math.max(0, spider.cooldown - dt);
  if (prey) {
    if (spider.target) loseTarget(spider);
    goForPrey(game, spider, web, prey, dt);
    return;
  }
  if (spider.target) {
    threaten(game, spider, web, spider.target, isWebIntact, dt);
    return;
  }
  const opponent = spider.cooldown > 0 ? null : findOpponent(game, spider);
  if (opponent) takeAim(spider, opponent);
  else if (spider.quarry) creepTo(spider.animal, spider.quarry, dt);
  else {
    if (spider.animal.act === Act.guard) spider.animal.setAct(Act.none);
    if (isWebIntact) moveTo(spider.animal, web.x, web.y, web.z, 0.1, RETURN_SPEED, dt);
  }
}

// ---- prey in the web ----

function goForPrey(game: Game, spider: Spider, web: Web, prey: Entity, dt: number) {
  const { animal } = spider;
  const distance = Math.sqrt(animal.distanceSquaredTo(prey.body));
  animal.setAct(distance < 2 ? Act.bite : Act.guard);
  if (prey.heldSeconds > PREY_DELAY_SECONDS) {
    moveTo(animal, prey.body.x, prey.body.y, prey.body.z, AT_PREY, PREY_SPEED, dt);
  } else if (distance > web.r) sitInWeb(animal, web);
  if (distance < 1.6 && spider.cooldown <= 0) {
    spider.cooldown = 1;
    game.combat.hurt(prey, PREY_DAMAGE, animal, 'spider');
  }
}

/** It takes its time, and is there when the seconds are over. */
function creepTo(animal: Entity, { bee: { body }, seconds }: Quarry, dt: number) {
  if (animal.act !== Act.none) animal.setAct(Act.none);
  const distance = Math.sqrt(animal.distanceSquaredTo(body));
  moveTo(animal, body.x, body.y, body.z, AT_PREY, distance / Math.max(seconds, dt), dt);
}

// ---- opponents outside the web ----

const canBeStruck = (other: Entity) => {
  const { mode } = other.body;
  if (other.gone || !other.isOnFeet || other.isUntouchable) return false;
  return mode !== Mode.held && mode !== Mode.cling && mode !== Mode.cell;
};

function findOpponent(game: Game, { animal }: Spider): Entity | null {
  const { lastBy: attacker } = animal;
  const isAngry = attacker && game.time - animal.lastHurt < ANGER_SECONDS && canBeStruck(attacker);
  if (isAngry && attacker.distanceSquaredTo(animal.body) < ANGRY_DISTANCE ** 2) return attacker;
  for (const { entity } of game.clients) {
    if (entity && canBeStruck(entity) && entity.distanceSquaredTo(animal.body) < NOTICE_DISTANCE ** 2) return entity;
  }
  return null;
}

function takeAim(spider: Spider, opponent: Entity) {
  const { animal } = spider;
  spider.target = opponent;
  spider.aimLeft = AIM_SECONDS;
  animal.setAct(Act.guard);
  opponent.client?.event({ t: 'aim', id: animal.id, k: animal.kind, s: AIM_SECONDS });
}

function loseTarget(spider: Spider) {
  spider.target?.client?.event({ t: 'unaim', id: spider.animal.id });
  spider.target = null;
  spider.animal.setAct(Act.none);
}

/** Lifts its front legs, comes as near as the web allows, and strikes when the time of the warning is over. */
function threaten(game: Game, spider: Spider, web: Web, target: Entity, isWebIntact: boolean, dt: number) {
  const { animal } = spider;
  if (!canBeStruck(target) || target.distanceSquaredTo(animal.body) > (ANGRY_DISTANCE + 3) ** 2) {
    loseTarget(spider);
    spider.cooldown = 0.5;
    return;
  }
  if (isWebIntact) lunge(animal, web, target, dt);
  spider.aimLeft -= dt;
  if (spider.aimLeft > 0) return;
  spider.target = null;
  spider.cooldown = STRIKE_PAUSE_SECONDS;
  animal.setAct(Act.bite, 0.4);
  if (evading(target) || Math.sqrt(target.distanceSquaredTo(animal.body)) > STRIKE_REACH) {
    dodged(game, target, animal);
    return;
  }
  game.combat.hurt(target, STRIKE_DAMAGE, animal, 'spider');
}

/** The spider does not leave the plane of its web, nor its edge. */
function lunge(animal: Entity, web: Web, { body: target }: Entity, dt: number) {
  const x = target.x - web.x;
  const y = target.y - web.y;
  const z = target.z - web.z;
  const toPlane = x * web.nx + z * web.nz;
  const inPlaneX = x - web.nx * toPlane;
  const inPlaneZ = z - web.nz * toPlane;
  const share = Math.min(1, (web.r * 0.9) / (Math.hypot(inPlaneX, y, inPlaneZ) || 1));
  moveTo(animal, web.x + inPlaneX * share, web.y + y * share, web.z + inPlaneZ * share, 0.4, LUNGE_SPEED, dt);
}

function moveTo({ body }: Entity, x: number, y: number, z: number, near: number, speed: number, dt: number) {
  const dx = x - body.x;
  const dy = y - body.y;
  const dz = z - body.z;
  const distance = Math.hypot(dx, dy, dz);
  if (distance <= near) return;
  const step = Math.min(distance, dt * speed) / distance;
  body.x += dx * step;
  body.y += dy * step;
  body.z += dz * step;
  body.hx = dx / distance;
  body.hy = dy / distance;
  body.hz = dz / distance;
}
