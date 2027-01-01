// The swarm moves out: the old queen flies with half of the colony to a hollow tree, and hornets lie in wait on the way.
// Players stay with her and keep them off. Hornets of other players want the opposite.
import { Kind } from '../../shared/constants.ts';
import { type Hollow, hollowFor } from '../../shared/hollows.ts';
import { pursue } from '../bots/hornet.ts';
import { Journey } from '../bots/journey.ts';
import type { Entity } from '../entity.ts';
import { spawnRaider } from '../game/population.ts';
import type { Game } from '../game.ts';
import { isAnyoneTrained } from './helpers.ts';
import { type Deed, isFlyingWeather, MeadowEvent } from './types.ts';

/** Hours of the day in which it can begin: there has to be enough light for the whole way. */
const FIRST_HOUR = 0.27;
const LAST_HOUR = 0.58;
const FIRST_SEASON = 0.3;
const MOST_RAIN = 0.15;
/** The swarm flies on while somebody is within this distance, and slows down with hornets this near (cm). */
const ESCORT_DISTANCE = 95;
const ATTACK_DISTANCE = 45;
/** Shares of the way at which hornets come, how many at once, and from how far away (cm). */
const AMBUSHES = [0.13, 0.42, 0.72] as const;
const MOST_RAIDERS = 4;
const AMBUSH_DISTANCE = [150, 190] as const;
const AMBUSH_HEIGHT = [40, 75] as const;
/** What a hit counts compared with a second beside the queen. */
const HIT_CREDIT = 3;

export class Exodus extends MeadowEvent {
  readonly k = 'exodus';
  readonly seconds = 240;
  override readonly xp = 30;
  override readonly isContested = true;
  private queen!: Entity;
  private journey!: Journey;
  private home!: Hollow;
  private raiders: Entity[] = [];
  private helpers = 1;
  private ambushes = 0;

  static isPossible(game: Game) {
    const { day } = game.sky.calendar;
    const isMorning = day > FIRST_HOUR && day < LAST_HOUR;
    const isReady = game.colony.succession.isReady && isAnyoneTrained(game);
    return isReady && isMorning && game.sky.rain < MOST_RAIN && isFlyingWeather(game, undefined, FIRST_SEASON);
  }

  override begin(helpers: number) {
    const { game } = this;
    const { world, colony } = game;
    this.goal = 100;
    this.helpers = helpers;
    this.home = hollowFor(world, colony.generation);
    this.journey = new Journey(world, this.home);
    this.queen = game.entities.find(({ kind, alive }) => kind === Kind.queen && alive) ?? game.spawnBot(Kind.queen);
    this.queen.bot!.journey = this.journey;
    colony.succession.isSwarming = true;
    this.followQueen();
  }

  override step() {
    if (this.isFailed) return;
    const { journey } = this;
    const { body } = this.queen;
    this.followQueen();
    journey.isEscorted = this.thankEscort();
    this.raiders = this.raiders.filter(({ gone, alive }) => !gone && alive);
    journey.isAttacked = this.raiders.some((raider) => raider.distanceSquaredTo(body) < ATTACK_DISTANCE ** 2);
    const nextAmbush = AMBUSHES[this.ambushes];
    if (nextAmbush !== undefined && journey.share > nextAmbush) {
      this.ambushes++;
      this.sendRaiders();
    }
    for (const { bot } of this.raiders) if (bot) pursue(bot, this.queen);
    this.n = journey.stage === 'arrived' ? this.goal : Math.min(this.goal - 1, Math.floor(journey.share * this.goal));
  }

  private followQueen() {
    const { x, y, z } = this.queen.body;
    this.at = [x, y, z, ESCORT_DISTANCE];
    this.zone = this.game.world.zone(x, z);
  }

  /** Whether anybody is with the queen. Each second beside her counts. */
  private thankEscort(): boolean {
    let isAnyoneThere = false;
    for (const { entity } of this.game.clients) {
      if (!entity?.isBee || !entity.isOnFeet) continue;
      if (entity.distanceSquaredTo(this.queen.body) > ESCORT_DISTANCE ** 2) continue;
      isAnyoneThere = true;
      this.credit(entity, 1);
    }
    return isAnyoneThere;
  }

  private sendRaiders() {
    const { game, queen } = this;
    if (!game.hasHornets || !game.bots.hornets) return;
    const { rng, world } = game;
    const all = Math.min(MOST_RAIDERS, 1 + Math.floor(this.helpers / 2));
    // the first time one less comes
    const count = this.ambushes > 1 ? all : Math.max(1, all - 1);
    for (let i = 0; i < count; i++) {
      const angle = rng.range(0, 6.28);
      const distance = rng.range(...AMBUSH_DISTANCE);
      const x = queen.body.x + Math.sin(angle) * distance;
      const z = queen.body.z + Math.cos(angle) * distance;
      this.raiders.push(spawnRaider(game, x, world.height(x, z) + rng.range(...AMBUSH_HEIGHT), z));
    }
  }

  /** The escort keeps hornets off, hornets of players go for the queen. */
  override take(entity: Entity, deed: Deed, target: number) {
    if (deed === 'hit' && target === (entity.isHornet ? Kind.queen : Kind.hornet)) this.credit(entity, HIT_CREDIT);
  }

  override get isFailed() {
    // in the hollow nobody gets at her any more
    return this.journey.stage !== 'arrived' && (this.queen.gone || !this.queen.alive);
  }

  override isWonBy(entity: Entity, isWon: boolean) {
    return entity.isHornet ? this.isFailed : isWon;
  }

  override end(isWon: boolean) {
    const { game, queen } = this;
    const { succession } = game.colony;
    for (const { bot, alive } of this.raiders) if (bot && alive) bot.state = 'home';
    const { bot } = queen;
    if (bot) bot.journey = null;
    if (isWon) {
      game.remove(queen);
      game.colony.divide();
    } else if (this.isFailed) succession.settle();
    else {
      succession.giveUp();
      if (bot) bot.isReturning = true;
    }
  }

  override get news() {
    return `${super.news} ${this.health} ${this.journey.stage} ${this.journey.isEscorted}`;
  }

  private get health() {
    return Math.max(0, Math.round((this.queen.hp / this.queen.maxHp) * 100));
  }

  override details() {
    const { x, y, z } = this.home;
    return {
      id: this.queen.id,
      hp: this.health,
      stage: this.journey.stage,
      alone: this.journey.isEscorted ? 0 : 1,
      to: [x, y, z].map(Math.round),
    };
  }
}
