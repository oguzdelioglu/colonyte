// What the winter does to the hive: snow drifts into the entrance, and bees that stray from the cluster get numb.
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { isWinter } from '../../shared/seasons.ts';
import { Surface } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** The heaviest snowfall fills the entrance in this time. Mild air clears it again, above the temperature in °C (s). */
const SNOWED_IN_SECONDS = 90;
const MELTING = { above: 4, seconds: 300 } as const;
/** Snow falls below this temperature, and only this much of it counts (°C, 0..1). */
const SNOWFALL = { below: 2, from: 0.1 } as const;
/** What a bee clears away at a time (0..1), and less than this is in nobody's way. */
const LOAD = 0.12;
const MIN_DRIFT = 0.02;

/** Every now and then a bee strays from the cluster, as long as there are not more than so many (s). */
const STRAY_INTERVAL = [14, 30] as const;
const MOST_NUMB = 3;
/** They come round by themselves after this time (s). */
const NUMB_SECONDS = 100;

export class Winter {
  /** 0..1: how much snow lies in the entrance. */
  drift = 0;
  private readonly game: Game;
  private nextStray = 0;

  constructor(game: Game) {
    this.game = game;
  }

  /** Once per second. */
  step() {
    const { sky, time, rng } = this.game;
    if (sky.temp < SNOWFALL.below && sky.rain > SNOWFALL.from)
      this.drift = Math.min(1, this.drift + sky.rain / SNOWED_IN_SECONDS);
    else if (sky.temp > MELTING.above) this.drift = Math.max(0, this.drift - 1 / MELTING.seconds);
    if (!isWinter(sky.calendar.season) || time < this.nextStray) return;
    this.nextStray = time + rng.range(...STRAY_INTERVAL);
    if (this.numb().length < MOST_NUMB) this.letStray(this.strays());
  }

  // ---- snow ----

  get isSnowedIn(): boolean {
    return this.drift > MIN_DRIFT;
  }

  /** One load of snow less. False when there is none. */
  shovel(): boolean {
    if (!this.isSnowedIn) return false;
    this.drift = Math.max(0, this.drift - LOAD);
    return true;
  }

  // ---- numb bees ----

  numb(): Entity[] {
    return this.game.entities.filter(({ bot }) => bot?.isNumb);
  }

  /** In a night of frost more bees than usual do not find back to the cluster. */
  letSomeStray(count: number) {
    for (let i = 0; i < count; i++) this.letStray(this.strays());
  }

  /** Makes sure that somebody who looks for a numb bee finds one. */
  provideNumb(near: Entity) {
    if (this.numb().length) return;
    const sameSide = this.strays().filter(({ body }) => body.ref === near.body.ref && body.nx * near.body.nx > 0);
    this.letStray(sameSide.length ? sameSide : this.strays());
  }

  /**
   * One more bee gets numb, for so many seconds, and none of those that have been numb already. When nobody can be spared,
   * the colony has one more for it.
   */
  letOneStray(seconds: number, before: ReadonlySet<Entity>): Entity {
    const { game } = this;
    const candidates = this.strays().filter((bee) => !before.has(bee));
    const bee = candidates.length ? game.rng.pick(candidates) : game.spawnBot(Kind.bee, 'cleaner');
    bee.bot!.stray(seconds);
    return bee;
  }

  /** Bees of the cluster whom nobody would miss for a while. */
  private strays(): Entity[] {
    return this.game.entities.filter(
      ({ bot, owner, isBee, isOnFeet, body }) =>
        bot?.canStray && !owner && isBee && isOnFeet && body.mode === Mode.walk && body.tag === Surface.comb,
    );
  }

  private letStray(candidates: readonly Entity[]) {
    if (candidates.length) this.game.rng.pick(candidates).bot!.stray(NUMB_SECONDS);
  }
}
