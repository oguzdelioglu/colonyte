// The storm front: it moves over the meadow towards the hive, and everybody has to be at home in time, see shared/storm.ts.
import { distanceToHive, frontRadius, STORM, STORM_SECONDS } from '../../shared/storm.ts';
import { tellHaul } from '../acts/haul.ts';
import { hasFinishedLessons } from '../duty.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { isAnyoneTrained } from './helpers.ts';
import { isFlyingWeather, MeadowEvent } from './types.ts';

/** It ends early when everybody is at home, but not before the front has come closer. */
const SHORTEST_STORM = STORM.warning + 25;
/** Players inside the hive by more than this are safe. */
const SAFE_INSIDE = 0.5;
/** Pause between two messages to a player whom the storm has caught, in seconds. */
const WARNING_PAUSE = 9;

export class StormFront extends MeadowEvent {
  readonly k = 'storm';
  readonly seconds = STORM_SECONDS;
  override readonly job = 'forager';

  /** Beginners are spared. */
  static isPossible(game: Game) {
    return isAnyoneTrained(game) && isFlyingWeather(game);
  }

  override begin(helpers: number) {
    this.goal = helpers;
    this.changeWeather('front');
  }

  /** Hurts whoever is behind the front, and counts who is at home. */
  override step() {
    const secondsLeft = this.until - this.game.time;
    const radius = frontRadius(secondsLeft);
    this.who.clear();
    let players = 0;
    for (const { entity } of this.game.clients) {
      if (!entity?.owner || !entity.isBee || !entity.alive || !hasFinishedLessons(entity)) continue;
      players++;
      if (entity.inside > SAFE_INSIDE) this.who.set(entity.owner.id, 1);
      else if (distanceToHive(entity.body) > radius) this.batter(entity);
    }
    this.n = this.who.size;
    this.goal = Math.max(1, players);
  }

  /** It hurts, but it leaves enough health to reach the hive. */
  private batter(entity: Entity) {
    const { time } = this.game;
    if (entity.hp > STORM.floor) entity.hp = Math.max(STORM.floor, entity.hp - STORM.hurt);
    if (time < entity.nextStormWarning) return;
    entity.nextStormWarning = time + WARNING_PAUSE;
    entity.client?.event({ t: 'caught' });
  }

  override get isDone() {
    const isOld = this.until - this.game.time < STORM_SECONDS - SHORTEST_STORM;
    return isOld && this.n >= this.goal;
  }

  /** Whoever has made it home has won, even if others have not. */
  override get isGoodEnough() {
    return this.n > 0;
  }

  /** The front has brought rain. */
  override end() {
    this.changeWeather('rain');
  }

  /** The weather follows, and the bonus of every flight changes. */
  private changeWeather(name: string) {
    this.game.sky.begin(name, this.game.now());
    for (const { entity } of this.game.clients) if (entity) tellHaul(this.game, entity);
  }
}
