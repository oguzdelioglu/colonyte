// Spider webs: they hold whatever flies into them, and after a moment the spider comes to bite.
import { Act, Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import type { Web } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import type { Hazards } from '../hazards.ts';

const SPIDER_HP = 60;
const SPIDER_DAMAGE = 13;
/** The spider waits this long before it goes to its prey: the time to break free (s). */
const SPIDER_DELAY_SECONDS = 4;
/** Values of `on` in the web message; 0 = torn. */
const WEB_INTACT = 1;
const WEB_CAUGHT_YOU = 2;

export function spawnSpiders(game: Game): Entity[] {
  return game.world.webs.map((web) => {
    const spider = game.spawn(Kind.spider);
    const { x, y, z, nx, nz } = web;
    Object.assign(spider.body, { x, y, z, nx, ny: 0, nz, hx: 0, hy: -1, hz: 0, mode: Mode.walk });
    spider.hp = SPIDER_HP;
    return spider;
  });
}

export function updateWebs(hazards: Hazards, dt: number) {
  const { game, broken, spiders } = hazards;
  const { webs } = game.world;
  const { season } = game.sky.calendar;
  const isWinter = season > 2.95 || season < 0.2;
  for (let i = 0; i < webs.length; i++) {
    const web = webs[i]!;
    const spider = spiders[i]!;
    if (broken[i]! > 0) {
      if (game.time <= broken[i]!) {
        // the spider waits at the upper edge until the web is repaired
        spider.body.y += (web.y + web.r - 1 - spider.body.y) * dt;
        continue;
      }
      repairWeb(hazards, i, web, spider);
    }
    if (!isWinter) hunt(hazards, i, web, spider, dt);
  }
}

function repairWeb({ game, broken }: Hazards, i: number, web: Web, spider: Entity) {
  broken[i] = -1;
  game.broadcast({ t: 'web', i, on: WEB_INTACT });
  spider.body.x = web.x;
  spider.body.y = web.y;
  spider.body.z = web.z;
  spider.body.mode = Mode.walk;
  spider.hp = SPIDER_HP;
}

function hunt(hazards: Hazards, i: number, web: Web, spider: Entity, dt: number) {
  const { game } = hazards;
  let prey: Entity | null = null;
  for (const insect of game.entities) {
    if (insect.web === i && insect.body.mode === Mode.held) {
      insect.heldSeconds += dt;
      prey = insect;
      continue;
    }
    if (insect.body.mode !== Mode.fly || insect.kind > Kind.hornet || !insect.isOnFeet) continue;
    if (!touchesWeb(insect, web, dt)) continue;
    if (insect.isHornet) {
      // too strong: it flies through the web
      hazards.tear(i);
      insect.stun = 0.4;
      return;
    }
    catchInWeb(insect, i, web);
    prey = insect;
  }
  if (spider.body.mode !== Mode.dead) moveSpider(game, i, web, spider, prey, dt);
}

/** Distance of the insect from the plane of the web, along its normal (cm). */
const distanceToPlane = ({ body }: Entity, web: Web) => (body.x - web.x) * web.nx + (body.z - web.z) * web.nz;

function touchesWeb(insect: Entity, web: Web, dt: number): boolean {
  const { body } = insect;
  const x = body.x - web.x;
  const y = body.y - web.y;
  const z = body.z - web.z;
  const toPlane = distanceToPlane(insect, web);
  const pathThisStep = Math.abs(body.vx * web.nx + body.vz * web.nz) * dt;
  return Math.abs(toPlane) <= 1.3 + pathThisStep && x * x + y * y + z * z - toPlane * toPlane <= web.r * web.r * 0.9;
}

function catchInWeb(insect: Entity, i: number, web: Web) {
  const { body } = insect;
  const toPlane = distanceToPlane(insect, web);
  insect.web = i;
  insect.struggle = 0;
  insect.heldSeconds = 0;
  body.mode = Mode.held;
  body.x -= web.nx * toPlane;
  body.z -= web.nz * toPlane;
  body.vx = 0;
  body.vy = 0;
  body.vz = 0;
  body.nx = web.nx;
  body.ny = 0;
  body.nz = web.nz;
  body.hx = 0;
  body.hy = 1;
  body.hz = 0;
  insect.setAct(Act.struggle);
  insect.client?.event({ t: 'web', i, on: WEB_CAUGHT_YOU });
}

/** Goes to the prey, or back to the middle of the web. */
function moveSpider(game: Game, i: number, web: Web, spider: Entity, prey: Entity | null, dt: number) {
  const { body } = spider;
  const goal = prey ? prey.body : web;
  const mayMove = !prey || prey.heldSeconds > SPIDER_DELAY_SECONDS;
  const dx = goal.x - body.x;
  const dy = goal.y - body.y;
  const dz = goal.z - body.z;
  const distance = Math.hypot(dx, dy, dz);
  if (!prey) spider.setAct(Act.none);
  else spider.setAct(distance < 2 ? Act.bite : Act.guard);
  if (mayMove && distance > (prey ? 1.4 : 0.1)) {
    const step = Math.min(distance, dt * (prey ? 1.7 : 1)) / distance;
    body.x += dx * step;
    body.y += dy * step;
    body.z += dz * step;
    body.hx = dx / distance;
    body.hy = dy / distance;
    body.hz = dz / distance;
  }
  if (prey && distance < 1.6 && (game.tick + i) % 30 === 0) game.combat.hurt(prey, SPIDER_DAMAGE, spider, 'spider');
}
