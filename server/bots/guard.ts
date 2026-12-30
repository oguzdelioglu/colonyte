// The guard: keeps watch at the entrance of the hive.
import { Act, Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { HIVE, Surface } from '../../shared/world.ts';
import type { Brain } from './brain.ts';
import { sleepOrShiver } from './house.ts';

/** Above this hive temperature every second guard fans fresh air into the hive (°C). */
const FANNING_TEMPERATURE = 35.6;

export function guardEntrance(brain: Brain, isBadWeather: boolean) {
  const { game, entity: bee } = brain;
  const { body, input } = bee;
  if (isBadWeather || bee.energy < 45) {
    goOffDuty(brain);
    return;
  }
  if (bee.act === Act.sleep) bee.setAct(Act.none);
  if (brain.home && body.z < HIVE.z + 58 && body.tag !== Surface.fungus) {
    brain.leaveHive();
    return;
  }
  if (body.mode === Mode.fly) {
    flyToPost(brain);
    return;
  }
  brain.stop();
  if (game.rng.chance(0.02)) {
    const angle = game.rng.range(0, 6.28);
    input.wx = Math.cos(angle) * 0.4;
    input.wz = Math.sin(angle) * 0.4;
  }
  actOnWatch(brain);
}

/** Eats and sleeps on the comb. */
function goOffDuty(brain: Brain) {
  const { game, entity: bee } = brain;
  const { body } = bee;
  if (body.mode !== Mode.walk || body.tag !== Surface.comb) {
    brain.landOnComb(brain.side, game.world.hiveY - 2, HIVE.z + 12);
    return;
  }
  if (bee.energy < 80) {
    brain.state = 'eat';
    brain.timer = 25;
    return;
  }
  sleepOrShiver(brain);
}

/** Every guard has its own post on the landing board. */
function flyToPost(brain: Brain) {
  const { entity: bee } = brain;
  const { body, input, id } = bee;
  const entranceY = brain.game.world.hiveY + HIVE.mouthY;
  const angle = (id * 2.4) % 6.28;
  const x = HIVE.x + Math.cos(angle) * (7 + (id % 4));
  const z = HIVE.z + 66 + Math.abs(Math.sin(angle)) * 5;
  brain.fly(x, entranceY + 1.5, z, 1, Math.abs(body.z - z) > 40, 5);
  if (Math.hypot(body.x - x, body.y - entranceY, body.z - z) < 5) input.btn = Button.use;
}

function actOnWatch(brain: Brain) {
  const { entity: bee } = brain;
  const { colony, rng } = brain.game;
  if (colony.temp > FANNING_TEMPERATURE && bee.id % 2) {
    bee.setAct(Act.fan);
    colony.cooling = Math.min(4, colony.cooling + 0.004);
  } else if (bee.act === Act.none && rng.chance(0.06)) bee.setAct(rng.chance(0.6) ? Act.guard : Act.sniff);
  else if (rng.chance(0.05)) bee.setAct(Act.none);
}
