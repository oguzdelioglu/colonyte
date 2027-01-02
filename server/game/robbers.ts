// Robber bees: foragers of another colony that come for the honey. A single scout turns up now and then, and in the world
// event "robbers" they come in numbers. How they behave is in ../bots/robber.ts.
import { Kind } from '../../shared/constants.ts';
import { HIVE } from '../../shared/world.ts';
import { Brain } from '../bots.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** Pause between two scouts, in seconds. In late summer, when little is in bloom, they come more often. */
const PAUSE = [260, 460] as const;
const HUNGRY_SEASON = [1.7, 2.6] as const;
const HUNGRY_FACTOR = 0.6;
const CHECK_TICKS = 30;
/** They arrive from this far away, in cm. */
const ARRIVAL_DISTANCE = [270, 380] as const;
/** The same for one that is after somebody in a field, and how high above the ground it comes. */
const RAID_DISTANCE = [150, 190] as const;
const RAID_HEIGHT = 45;

export class Robbers {
  private game: Game;
  /** false: no scouts come on their own */
  private isEnabled: boolean;
  private nextScoutAt = 0;

  constructor(game: Game, isEnabled: boolean) {
    this.game = game;
    this.isEnabled = isEnabled;
  }

  get alive(): Entity[] {
    return this.game.entities.filter((entity) => entity.isRival && entity.alive);
  }

  step() {
    const { game } = this;
    if (!this.isEnabled || game.tick % CHECK_TICKS) return;
    if (!this.nextScoutAt) this.plan();
    if (game.time < this.nextScoutAt) return;
    this.plan();
    if (this.isRobbingWeather && this.hasDefenders && !game.events.current) this.send();
  }

  private plan() {
    const { sky, rng, time } = this.game;
    const { season } = sky.calendar;
    const isHungrySeason = season > HUNGRY_SEASON[0] && season < HUNGRY_SEASON[1];
    this.nextScoutAt = time + rng.range(...PAUSE) * (isHungrySeason ? HUNGRY_FACTOR : 1);
  }

  /** Robbers fly by day, in the warm and dry part of the year. */
  get isRobbingWeather(): boolean {
    const { night, rain, temp, calendar } = this.game.sky;
    return calendar.season > 0.3 && calendar.season < 2.8 && night < 0.35 && rain < 0.25 && temp > 13;
  }

  /** Without players nobody would see them. */
  private get hasDefenders(): boolean {
    for (const { entity } of this.game.clients) if (entity?.isBee && !entity.rookie) return true;
    return false;
  }

  /** A robber appears in front of the hive, too far away to be noticed. */
  send(): Entity {
    const { rng, world } = this.game;
    const robber = this.create();
    const angle = rng.range(-1.1, 1.1);
    const distance = rng.range(...ARRIVAL_DISTANCE);
    const { body } = robber;
    body.x = HIVE.x + Math.sin(angle) * distance;
    body.z = HIVE.z + 62 + Math.cos(angle) * distance;
    body.y = Math.max(world.height(body.x, body.z) + 40, world.hiveY + rng.range(0, 40));
    return robber;
  }

  /** A robber that goes for somebody who gathers, wherever that is. */
  raid(prey: Entity): Entity {
    const { rng, world } = this.game;
    const robber = this.create();
    const angle = rng.range(0, 6.28);
    const distance = rng.range(...RAID_DISTANCE);
    const { body, bot } = robber;
    body.x = prey.body.x + Math.sin(angle) * distance;
    body.z = prey.body.z + Math.cos(angle) * distance;
    body.y = world.height(body.x, body.z) + RAID_HEIGHT;
    bot!.raid(prey);
    return robber;
  }

  private create(): Entity {
    const { game } = this;
    const { rng } = game;
    const robber = game.spawn(Kind.bee);
    robber.isRival = true;
    robber.hp = robber.maxHp;
    robber.age = rng.range(22, 32);
    robber.energy = 95;
    robber.wear = 0.25;
    robber.bot = new Brain(game, robber, 'robber');
    return robber;
  }

  /** A visitor turns out to be one of them. */
  unmask(bee: Entity, hp: number): Brain {
    const brain = new Brain(this.game, bee, 'robber');
    Object.assign(bee, { isGuest: false, isRival: true, hp, bot: brain });
    return brain;
  }

  /** All of them give up and fly away. */
  sendAway() {
    for (const { bot } of this.alive) if (bot) bot.state = 'escape';
  }
}
