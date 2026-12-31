// The garden of the humans is sprayed on some mornings; the cloud hurts every insect in it.
import { GARDEN } from '../../shared/world.ts';
import type { Game } from '../game.ts';
import type { Hazards } from '../hazards.ts';

const SPRAY_CHANCE = 0.4;
/** Time between the warning and the cloud, and from the warning to the end (s). */
const WARNING_SECONDS = 12;
const SPRAY_SECONDS = 95;
/** Size of the cloud (cm). */
const CLOUD_RADIUS = 270;
const CLOUD_HEIGHT = 110;

export function sprayGarden(game: Game, spray: Hazards['spray'], dt: number) {
  if (!spray.on) decideForToday(game, spray);
  if (!spray.on) return;
  if (game.time > spray.until) {
    spray.on = false;
    game.broadcast({ t: 'spray', on: 0 });
    return;
  }
  if (game.time >= spray.warn) poisonInsects(game, dt);
}

/** Once each morning from spring to early autumn, only in dry weather. */
function decideForToday(game: Game, spray: Hazards['spray']) {
  const { calendar, rain } = game.sky;
  const isMorning = calendar.day > 0.36 && calendar.day < 0.5;
  const isSeason = calendar.season > 0.4 && calendar.season < 2.2;
  if (spray.day === calendar.dayIndex || !isMorning || !isSeason) return;
  spray.day = calendar.dayIndex;
  if (rain >= 0.1 || !game.rng.chance(SPRAY_CHANCE)) return;
  spray.on = true;
  spray.warn = game.time + WARNING_SECONDS;
  spray.until = game.time + SPRAY_SECONDS;
  game.broadcast({ t: 'spray', on: 1, s: WARNING_SECONDS });
}

function poisonInsects(game: Game, dt: number) {
  for (const insect of game.entities) {
    const { x, y, z } = insect.body;
    if ((!insect.isBee && !insect.isHornet) || !insect.alive || insect.isUntouchable) continue;
    if (Math.hypot(x - GARDEN.x, z - GARDEN.z) >= CLOUD_RADIUS) continue;
    if (y >= game.world.height(x, z) + CLOUD_HEIGHT) continue;
    game.combat.hurt(insect, 1.7 * dt * 2, null, 'poison');
    insect.stun = Math.max(insect.stun, 0.05);
  }
}
