// Spider webs: they hold whatever flies into them, and after a moment the spider comes to bite. See ./spiders.ts.
import { Act, Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import type { Web } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Hazards } from '../hazards.ts';
import { replaceDead, SPIDER_HP, sitInWeb, stepSpider } from './spiders.ts';

/** Values of `on` in the web message; 0 = torn. */
const WEB_INTACT = 1;
const WEB_CAUGHT_YOU = 2;

/** In winter the spiders sleep, and their webs hold nobody. */
export const areWebsUp = (season: number) => season >= 0.2 && season <= 2.95;

export function updateWebs(hazards: Hazards, dt: number) {
  const { game, broken, spiders } = hazards;
  const { webs } = game.world;
  const isWinter = !areWebsUp(game.sky.calendar.season);
  for (let i = 0; i < webs.length; i++) {
    const web = webs[i]!;
    const { animal } = spiders[i]!;
    if (broken[i]! > 0 && game.time > broken[i]!) repairWeb(hazards, i, web, animal);
    const isIntact = broken[i]! <= 0;
    // the spider waits at the upper edge until the web is repaired
    if (!isIntact && animal.alive) animal.body.y += (web.y + web.r - 1 - animal.body.y) * dt;
    const prey = isIntact && !isWinter ? holdPrey(hazards, i, web, dt) : null;
    if (!animal.alive) spiders[i] = replaceDead(game, spiders[i]!, web, dt);
    else if (!isWinter) stepSpider(game, spiders[i]!, web, prey, broken[i]! <= 0, dt);
  }
}

function repairWeb({ game, broken }: Hazards, i: number, web: Web, spider: Entity) {
  broken[i] = -1;
  game.broadcast({ t: 'web', i, on: WEB_INTACT });
  if (!spider.alive) return;
  sitInWeb(spider, web);
  spider.hp = SPIDER_HP;
}

/** Catches whatever flies into the web. Returns the insect that hangs in it. */
function holdPrey(hazards: Hazards, i: number, web: Web, dt: number): Entity | null {
  let prey: Entity | null = null;
  for (const insect of hazards.game.entities) {
    if (insect.web === i && insect.body.mode === Mode.held) {
      insect.heldSeconds += dt;
      prey = insect;
      continue;
    }
    if (insect.body.mode !== Mode.fly || insect.kind > Kind.hornet || !insect.isOnFeet) continue;
    if (insect.isUntouchable) continue;
    if (!touchesWeb(insect, web, dt)) continue;
    if (insect.isHornet && insect.bot) {
      // hornets of the nest know the webs and tear through them
      hazards.tear(i);
      insect.stun = 0.4;
      return null;
    }
    catchInWeb(insect, i, web);
    prey = insect;
  }
  return prey;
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
