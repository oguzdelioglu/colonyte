// How long cold and wet wings keep a bee on the ground. Two things are measured in every season, by day and by night, dry
// and soaked by a downpour that has just ended: the wait at the flowers of a whole trip, and the wait after standing
// around for a while. It counts from the press of the fly key. See LIMITS for what may be.
// node tests/sim/trips.ts   exit code 1 if a limit is broken (about 20 s)
import assert from 'node:assert/strict';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Mode } from '../../shared/actions.ts';
import { Button, DT } from '../../shared/constants.ts';
import { advance, createGame, makeExperienced, Player, placeInAir } from '../unit/helpers.ts';

const SEASONS = { 'early spring': 0.15, spring: 0.6, summer: 1.5, autumn: 2.4, 'late autumn': 2.85, winter: 3.5 };
const HOURS = { noon: 0.5, morning: 0.3, night: 0.04 };
/** A trip: so many flowers, with work, a look around and a flight for each of them (s). */
const FLOWERS = 6;
const AT_WORK = 10;
const LOOKING_AROUND = 4;
const ON_THE_WAY = 8;
const REST_SECONDS = [30, 120, 600];
/** Longest waits in seconds: dry at a flower, dry after two minutes on the ground, in a winter night too, and soaked. */
const LIMITS = { atFlower: 2 * DT, rested: 3, restedInWinterNight: 5, soaked: 8 };
/** A grown bee in good health that has just landed. */
const START = { age: 22, hp: 100, heat: 36 };
/** It is hungry enough to rest, which is work that can be done everywhere. */
const ENERGY = 30;
const PLACE = { x: 300, y: 60, z: 900 };
const LONGEST_WAIT = 60;

class Trip {
  private readonly game: Game;
  private readonly player: Player;
  private readonly bee: Entity;
  private readonly wet: number;

  constructor(season: number, day: number, wet: number) {
    this.game = createGame({ bees: 1, season, day });
    this.player = new Player(this.game).join();
    this.bee = this.player.entity;
    this.game.emerge(this.bee);
    makeExperienced(this.bee);
    this.bee.duty = null;
    Object.assign(this.bee, START);
    this.wet = wet;
    this.land();
  }

  private land() {
    const { bee, game, player } = this;
    const { x, z } = PLACE;
    placeInAir(bee, x, game.world.height(x, z) + 3, z);
    Object.assign(player.input, { btn: 0, wy: -1 });
    this.pass(20, () => bee.body.mode === Mode.walk);
    player.input.wy = 0;
    assert.equal(bee.body.mode, Mode.walk);
  }

  /** Lets time pass and returns how much it was. The wings stay as wet as they have to be. */
  private pass(seconds: number, isOver = () => false, wet = this.wet): number {
    const { bee, game, player } = this;
    return advance(game, seconds, [player], () => {
      Object.assign(bee, { energy: ENERGY, hp: 100, wet: Math.max(bee.wet, wet) });
      return isOver();
    });
  }

  /** Presses the fly key, with which the bee also shakes its wings dry. Returns the wait. */
  takeOff(): number {
    this.player.input.btn = Button.up;
    return this.pass(LONGEST_WAIT, () => this.bee.body.mode === Mode.fly, 0);
  }

  stand(seconds: number): number {
    this.player.input.btn = 0;
    this.pass(seconds);
    return this.takeOff();
  }

  /** The waits at every flower. */
  visitFlowers(): number[] {
    return Array.from({ length: FLOWERS }, () => {
      this.player.input.btn = Button.use;
      this.pass(AT_WORK);
      const wait = this.stand(LOOKING_AROUND);
      this.player.input.btn = 0;
      placeInAir(this.bee, PLACE.x, PLACE.y, PLACE.z);
      this.pass(ON_THE_WAY);
      this.land();
      return wait;
    });
  }
}

const faults: string[] = [];
const rows = Object.entries(SEASONS).flatMap(([season, time]) =>
  Object.entries(HOURS).flatMap(([hour, day]) =>
    [0, 1].map((wet) => {
      const name = `${season}, ${hour}${wet ? ', soaked' : ''}`;
      const waits = new Trip(time, day, wet).visitFlowers();
      const longest = Math.max(...waits);
      const afterRest = REST_SECONDS.map((seconds) => new Trip(time, day, wet).stand(seconds));
      const check = (wait: number, limit: number, where: string) => {
        if (wait > (wet ? LIMITS.soaked : limit)) faults.push(`${name}: ${wait.toFixed(1)} s ${where}`);
      };
      check(longest, LIMITS.atFlower, 'at a flower');
      const isWinterNight = season === 'winter' && hour === 'night';
      check(afterRest[1]!, isWinterNight ? LIMITS.restedInWinterNight : LIMITS.rested, 'after a rest');
      return {
        when: name,
        'longest wait at a flower': +longest.toFixed(1),
        ...Object.fromEntries(
          REST_SECONDS.map((seconds, index) => [`after ${seconds} s`, +afterRest[index]!.toFixed(1)]),
        ),
      };
    }),
  ),
);
console.table(rows);
if (faults.length) {
  console.error(faults.join('\n'));
  process.exit(1);
}
