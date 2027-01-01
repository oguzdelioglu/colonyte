// A night of hard frost: the cluster has to be kept warm until the morning.
import { Act } from '../../shared/actions.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { helpersIn } from './helpers.ts';
import { type Deed, MeadowEvent } from './types.ts';

/** From late autumn to early spring (season axis 0..4), in the dark. */
const FROM_SEASON = 2.9;
const UNTIL_SEASON = 0.12;
const DARK = 0.5;
/** It gets so much colder (°C). */
const DROP = 9;
/** Seconds of shivering that are needed: for everybody, and for each helper. */
const WARMTH = 40;
const WARMTH_PER_HELPER = 60;
/** Side by side two bees lose less warmth: what a second counts then, and how near that is (cm). */
const TOGETHER = 1.5;
const SIDE_BY_SIDE = 6;
/** Bees that stray from the cluster when it begins, and after how many seconds each further one follows. */
const STRAYS = 2;
const NEXT_STRAY = 25;

export class Frost extends MeadowEvent {
  readonly k = 'frost';
  readonly seconds = 150;
  override readonly job = 'nurse';
  private secondsPassed = 0;

  static isPossible({ sky }: Game) {
    const { season } = sky.calendar;
    return sky.night > DARK && (season > FROM_SEASON || season < UNTIL_SEASON);
  }

  override begin(helpers: number) {
    const { sky, winter } = this.game;
    this.goal = WARMTH + WARMTH_PER_HELPER * helpers;
    sky.begin('clear', this.game.now());
    sky.frost = DROP;
    winter.letSomeStray(STRAYS);
  }

  override step() {
    this.secondsPassed++;
    if (this.secondsPassed % NEXT_STRAY === 0) this.game.winter.letSomeStray(1);
  }

  override counts(deed: Deed) {
    return deed === 'warm';
  }

  override take(entity: Entity, deed: Deed, target: number, amount: number) {
    const isWithFriend = helpersIn(this.game).some(
      (other) =>
        other !== entity && other.act === Act.shiver && other.distanceSquaredTo(entity.body) < SIDE_BY_SIDE ** 2,
    );
    super.take(entity, deed, target, amount * (isWithFriend ? TOGETHER : 1));
  }

  override end(isWon: boolean) {
    this.game.sky.frost = 0;
    if (!isWon) this.game.colony.freeze();
  }
}
