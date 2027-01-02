// How two practised players do the tasks for two: every function returns what both do in each tick of such a task, for
// `playUntilDone` in couple.ts. Shared by the tests of the tasks and of the adventures.
import { Hint, Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { ringAt } from '../../shared/rings.ts';
import { HIVE, Hit } from '../../shared/world.ts';
import {
  type Couple,
  care,
  caring,
  drinkFrom,
  findFlowers,
  flyLoaded,
  flyTo,
  type Place,
  standAtLoad,
  stop,
} from './couple.ts';
import { faceTowards, type Player, placeInAir } from './helpers.ts';

type Act = (second: number, tick: number) => void;

/** A key that is pressed again and again. */
const PULSE = { ticks: 6, held: 3 } as const;
const pulse = (tick: number, button: number) => (tick % PULSE.ticks < PULSE.held ? button : 0);

/** Relay race: whoever is on turn gets to the next ring every two seconds. */
export function flyInTurn(couple: Couple): Act {
  const { game, both } = couple;
  return (_second, tick) => {
    caring(couple);
    if (tick % 60 !== 30) return;
    const { n, course } = both[0].entity.duty!;
    const ring = Math.round(n);
    const [x, y, z] = ringAt(game.world, 'relay', ring, course);
    placeInAir(both[ring % 2]!.entity, x, y, z);
  };
}

/** Heavy load: both take their end and fly side by side. */
export function carryTogether(couple: Couple): Act {
  return (_second, tick) => {
    caring(couple);
    if (tick === 0) standAtLoad(couple);
    if (couple.ada.entity.duty!.n >= 1) flyLoaded(couple);
  };
}

/** Convoy: one waits for those that stray, the other one gets them. Both are at the meeting place already. */
export function leadTheYoung(couple: Couple): Act {
  const { game, ada, bora } = couple;
  return () => {
    caring(couple);
    const { part, at } = ada.entity.duty!;
    if (part === 'lead') flyTo(ada, at!.slice(0, 3) as unknown as Place);
    else stop(ada);
    const { foe } = bora.entity.duty!;
    const stray = foe && game.byId.get(foe[0]);
    const { body } = stray ?? ada.entity;
    flyTo(bora, [body.x, body.y + (stray ? 1 : 9), body.z]);
  };
}

/** Both hover where a convoy begins. */
export function meetForConvoy({ ada, both }: Couple) {
  const [x, y, z] = ada.entity.duty!.at!;
  both.forEach(({ entity }, index) => {
    placeInAir(entity, x + index * 8, y, z);
  });
}

/** Both stand in the entrance, beside each other. */
export function standInEntrance({ game, both }: Couple) {
  both.forEach(({ entity }, index) => {
    const ground = new Hit();
    const [x, y, z] = [HIVE.x + (index ? -2.5 : 2.5), game.world.gate(0)[1] - 5, game.world.gate(5)[2]];
    game.world.nearest(x, y, z, ground);
    const { nx, ny, nz, tag, ref } = ground;
    Object.assign(entity.body, { mode: Mode.walk, x, y, z, vx: 0, vy: 0, vz: 0, nx, ny, nz, tag, ref });
  });
}

/** Wing duet: presses the key whenever it is this player's turn. */
export function playBeats(couple: Couple): Act {
  return () => {
    caring(couple);
    for (const { entity, input } of couple.both) {
      input.btn = entity.duty?.part === 'beat' && entity.hint === Hint.fan && !entity.mustRelease ? Button.use : 0;
    }
  };
}

/** Lantern: one gathers, the other one hovers beside it with the light. It stays night, and the crops never get full. */
export function gatherByLight(couple: Couple, distance = 12): Act {
  const { game, ada, bora, both } = couple;
  const flowers = findFlowers(game);
  return (_second, tick) => {
    game.sky.night = 1;
    for (const { entity } of both) Object.assign(entity, { nectar: Math.min(entity.nectar, 0.5), pollen: 0 });
    const isFirst = ada.entity.duty!.part === 'pick' || ada.entity.duty!.part === 'dark';
    const [gatherer, bearer] = isFirst ? [ada, bora] : [bora, ada];
    drinkFrom(game, gatherer, flowers, tick);
    care(bearer.entity);
    stop(bearer);
    const { x, y, z } = gatherer.entity.body;
    placeInAir(bearer.entity, x + distance, y + 6, z);
  };
}

/** Guarded harvest: the first one gathers, the other one stays beside it and stings every robber. */
export function harvestUnderGuard({ game, both: [gatherer, guard] }: Couple): Act {
  const flowers = findFlowers(game);
  return (_second, tick) => {
    drinkFrom(game, gatherer, flowers, tick);
    care(guard.entity);
    Object.assign(gatherer.entity, {
      nectar: Math.min(gatherer.entity.nectar, 0.5),
      pollen: Math.min(gatherer.entity.pollen, 0.5),
    });
    const { part, foe } = guard.entity.duty!;
    const robber = part === 'defend' && foe ? game.byId.get(foe[0]) : undefined;
    const { x, y, z } = gatherer.entity.body;
    guard.input.btn = robber ? pulse(tick, Button.attack) : 0;
    if (!robber) {
      placeInAir(guard.entity, x + 12, y + 8, z);
      return;
    }
    placeInAir(guard.entity, robber.body.x + 2, robber.body.y, robber.body.z);
    faceTowards(guard.entity, robber);
    guard.input.yaw = Math.PI / 2;
  };
}

/** Decoy: the second one stays in front of the animal, and the first one stings while it looks at the other. */
export function stingFromBehind(couple: Couple): Act {
  const { game, ada, bora } = couple;
  return (_second, tick) => {
    caring(couple);
    const { part, foe } = bora.entity.duty!;
    const animal = foe && game.byId.get(foe[0]);
    if (!animal) return;
    const { x, y, z } = animal.body;
    const faceFrom = (player: Player, dx: number) => {
      placeInAir(player.entity, x + dx, y + 2, z);
      faceTowards(player.entity, animal);
      player.input.yaw = dx > 0 ? Math.PI / 2 : -Math.PI / 2;
    };
    const isBusy = part === 'lure';
    faceFrom(bora, -6);
    if (isBusy) faceFrom(ada, 2.4);
    else placeInAir(ada.entity, x + 90, y + 30, z);
    ada.input.btn = isBusy ? pulse(tick, Button.attack) : 0;
  };
}
