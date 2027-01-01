// The dangers of nature: spider webs, frogs, birds, and the pesticide in the garden.
// The animals are in files of their own in ./hazards/.
import type { Entity } from './entity.ts';
import type { Game } from './game.ts';
import { type Bird, updateBirds, watchHighFlyers } from './hazards/birds.ts';
import { type Frog, spawnFrogs, updateFrogs } from './hazards/frogs.ts';
import { sprayGarden } from './hazards/garden.ts';
import { type Spider, spawnSpider } from './hazards/spiders.ts';
import { updateWebs } from './hazards/webs.ts';

/** A torn web is repaired after this time (s). */
const WEB_REPAIR_SECONDS = 90;

export class Hazards {
  game: Game;
  /** For each web the game time at which it is repaired; -1 = intact. */
  broken: number[];
  /** The spider of each web, in the order of the webs. */
  spiders: Spider[];
  frogs: Frog[];
  birds: Bird[] = [];
  /** Pesticide in the garden: on, game times of the start and the end, day on which it was last decided. */
  spray = { on: false, warn: 0, until: 0, day: -1 };
  /** Time that insects have spent too high up (s); below 0 after an attack. */
  private highFlyers = new WeakMap<Entity, number>();

  constructor(game: Game) {
    this.game = game;
    this.broken = game.world.webs.map(() => -1);
    this.spiders = game.world.webs.map((web) => spawnSpider(game, web));
    this.frogs = spawnFrogs(game);
  }

  tear(i: number) {
    this.broken[i] = this.game.time + WEB_REPAIR_SECONDS;
    this.game.broadcast({ t: 'web', i, on: 0 });
  }

  step(dt: number) {
    updateWebs(this, dt);
    if ((this.game.tick & 1) === 0) {
      updateFrogs(this.game, this.frogs, dt * 2);
      watchHighFlyers(this.game, this.birds, this.highFlyers, dt * 2);
      updateBirds(this.game, this.birds, dt * 2);
    }
    if (this.game.tick % 15 === 0) sprayGarden(this.game, this.spray, 0.5);
  }

  /** The current state, for a player who has just connected. */
  state() {
    return { t: 'hz', webs: this.broken.map((repairAt) => (repairAt > 0 ? 0 : 1)), spray: this.spray.on ? 1 : 0 };
  }
}
