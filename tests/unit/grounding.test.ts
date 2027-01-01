// What keeps an insect on the ground, how one press of the fly key gets it into the air all the same, and what its page
// tells the player meanwhile. The page is the real one, FlightCheck, and plays in a real game.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FlightCheck } from '../../client/src/game/flight-check.ts';
import { clingTo } from '../../server/combat/ball.ts';
import { Mode } from '../../shared/actions.ts';
import { BALL, Button, DT, HEAT, Kind, WET } from '../../shared/constants.ts';
import { type FlightCondition, type Grounding, groundingOf } from '../../shared/grounding.ts';
import { Reader, readSelf, type SelfState, Writer, writeSelf } from '../../shared/protocol.ts';
import { POND } from '../../shared/world.ts';
import { advance, createGame, type GameSetup, makeExperienced, Player, placeInAir } from './helpers.ts';

/** A grown insect in good health. */
const FIT = { age: 22, hp: 100, energy: 90, heat: 36, wet: 0 };
const MEADOW = { x: 300, z: 900 };
const AUTUMN_NOON = { season: 2.5, day: 0.5 };

/** The state as it arrives in the page, with its rounded numbers. */
function received(state: SelfState): SelfState {
  const writer = new Writer();
  writeSelf(writer, state);
  return readSelf(new Reader(writer.done()));
}

/** A player whose page tells why the insect cannot fly, and keeps a press of the fly key valid. */
class Flyer {
  readonly game;
  readonly player: Player;
  readonly check = new FlightCheck();
  /** Everything that the page has told, in order, like 'cold waiting'. */
  readonly told: string[] = [];
  /** Waits and refusals that are over: the reason, and whether the insect has taken off. */
  readonly ended: [Grounding, boolean][] = [];
  /** What the player holds down. */
  buttons = 0;

  constructor(setup: GameSetup = {}, kind: number = Kind.bee) {
    this.game = createGame({ bees: 1, ...AUTUMN_NOON, ...setup });
    this.player = new Player(this.game).join({ kind });
    const { insect, check, ended, game } = this;
    if (kind === Kind.bee) game.emerge(insect);
    makeExperienced(insect);
    insect.duty = null;
    Object.assign(insect, FIT);
    check.onEnd = (reason, _seconds, hasTakenOff) => ended.push([reason, hasTakenOff]);
  }

  get insect() {
    return this.player.entity;
  }

  get isFlying() {
    return this.insect.body.mode === Mode.fly;
  }

  /** Lets time pass, at most until `isOver`, and returns how much it was. */
  pass(seconds: number, isOver: () => boolean = () => false): number {
    const { game, player, check, insect, told } = this;
    return advance(game, seconds, [player], () => {
      const { buttons } = this;
      check.update(DT, received(game.selfState(insect)), insect.body, buttons, game.sky.rain);
      player.input.btn = check.isWaiting ? buttons | Button.up : buttons;
      const { notice } = check;
      if (notice && told.at(-1) !== `${notice.reason} ${notice.stage}`) told.push(`${notice.reason} ${notice.stage}`);
      return isOver();
    });
  }

  /** Presses a key for a moment. */
  press(button: number) {
    this.buttons = button;
    this.pass(0.1);
    this.buttons = 0;
  }

  /** Stands on the meadow in this condition. */
  stand(condition: Partial<typeof FIT> = {}) {
    const { game, player, insect } = this;
    const { x, z } = MEADOW;
    placeInAir(insect, x, game.world.height(x, z) + 3, z);
    Object.assign(player.input, { btn: 0, wy: -1 });
    advance(game, 10, [player], () => !this.isFlying);
    player.input.wy = 0;
    assert.equal(insect.body.mode, Mode.walk);
    Object.assign(insect, FIT, condition);
    return this;
  }

  /** Hovers this far above the meadow in this condition. */
  hover(height: number, condition: Partial<typeof FIT> = {}) {
    const { game, insect } = this;
    const { x, z } = MEADOW;
    placeInAir(insect, x, game.world.height(x, z) + height, z);
    Object.assign(insect, FIT, condition);
    return this;
  }

  /** Seconds until it is in the air, after one press. */
  takeOff(longest = 20): number {
    this.press(Button.up);
    const seconds = this.pass(longest, () => this.isFlying);
    this.pass(0.2);
    return seconds;
  }
}

test('the reasons in the order in which they are told', () => {
  const ready: FlightCondition = {
    ...{ energy: 50, heat: 36, wet: 0, clingers: 0 },
    ...{ isStunned: false, isRaining: false, isFlying: false },
  };
  assert.equal(groundingOf(ready), null);
  const troubles: [Grounding, Partial<FlightCondition>][] = [
    ['cold', { heat: HEAT.takeoff }],
    ['wet', { wet: WET.grounds }],
    ['tired', { energy: 0 }],
    ['clung', { clingers: BALL.ground }],
    ['stunned', { isStunned: true }],
  ];
  let all = ready;
  for (const [reason, trouble] of troubles) {
    assert.equal(groundingOf({ ...ready, ...trouble }), reason);
    // each of them is told before all those above it
    all = { ...all, ...trouble };
    assert.equal(groundingOf(all), reason);
  }
  // who flies already can be colder, and wetter in the rain
  assert.equal(groundingOf({ ...ready, heat: HEAT.takeoff - 1, isFlying: true }), null);
  assert.equal(groundingOf({ ...ready, heat: HEAT.sustain, isFlying: true }), 'cold');
  const isRaining = true;
  assert.equal(groundingOf({ ...ready, wet: WET.takeoffInRain, isRaining }), 'wet');
  assert.equal(groundingOf({ ...ready, wet: WET.takeoffInRain, isRaining, isFlying: true }), null);
});

test('cold and wet wings only delay a take-off, and one press is enough', () => {
  const cases: [condition: Partial<typeof FIT>, longest: number, told: string[]][] = [
    [{}, 0.2, []],
    [{ heat: 10 }, 5, ['cold waiting']],
    [{ wet: 1 }, 4, ['wet waiting']],
    [{ wet: 1, heat: 10 }, 7, ['wet waiting', 'cold waiting']],
  ];
  for (const [condition, longest, told] of cases) {
    const flyer = new Flyer().stand(condition);
    const seconds = flyer.takeOff();
    const name = JSON.stringify(condition);
    assert.ok(seconds < longest, `${name}: ${seconds.toFixed(1)} s`);
    assert.deepEqual(flyer.told, told, name);
    const last = told.at(-1)?.split(' ')[0] as Grounding | undefined;
    assert.deepEqual(flyer.ended, last ? [[last, true]] : [], name);
    assert.equal(flyer.check.notice, null, 'nothing more to tell in the air');
  }
});

test('the ring only fills, and is full when the bee takes off', () => {
  const flyer = new Flyer().stand({ heat: 8, wet: 0.95 });
  flyer.press(Button.up);
  let share = 0;
  flyer.pass(20, () => {
    const now = flyer.check.notice?.share ?? share;
    assert.ok(now >= share && now <= 1, `${share} → ${now}`);
    share = now;
    return flyer.isFlying;
  });
  assert.ok(share > 0.95, `${share}`);
});

test('soaked to the skin in a downpour: the wings get dry enough for a start', () => {
  const flyer = new Flyer();
  flyer.game.sky.force = 'rain';
  advance(flyer.game, 60);
  assert.ok(flyer.game.sky.wetness > 0.7, `${flyer.game.sky.wetness}`);
  flyer.stand({ wet: 1 });
  const seconds = flyer.takeOff();
  assert.ok(seconds > 2 && seconds < 9, `${seconds.toFixed(1)} s`);
  assert.equal(flyer.ended[0]![1], true);
  // it carries for a while, and the page warns before it is over
  flyer.told.length = 0;
  const flight = flyer.pass(60, () => !flyer.insect.canFly);
  assert.ok(flight > 3, `${flight.toFixed(1)} s`);
  assert.deepEqual(flyer.told.slice(0, 2), ['wet fading', 'wet sinking']);
});

test('without strength the press is not kept: the player has to do something first', () => {
  const flyer = new Flyer().stand({ energy: 0 });
  flyer.press(Button.up);
  assert.deepEqual(flyer.told, ['tired blocked']);
  flyer.pass(4, () => {
    flyer.insect.energy = 0;
    return false;
  });
  assert.equal(flyer.check.notice, null, 'it is told for some seconds');
  assert.deepEqual(flyer.ended, [['tired', false]]);
  flyer.insect.energy = 60;
  flyer.pass(2);
  assert.equal(flyer.isFlying, false, 'the old press is forgotten');
  assert.ok(flyer.takeOff() < 0.2);
});

test('another key, a window and a long time end the wait', () => {
  const flyer = new Flyer().stand({ heat: 5 });
  flyer.press(Button.up);
  assert.ok(flyer.check.isWaiting);
  flyer.press(Button.down);
  assert.equal(flyer.check.isWaiting, false);
  flyer.pass(6);
  assert.equal(flyer.isFlying, false, 'it stays where it is');

  flyer.stand({ heat: 5 }).press(Button.up);
  flyer.check.cancel();
  flyer.pass(6);
  assert.equal(flyer.isFlying, false);

  flyer.stand({ heat: 5 }).press(Button.up);
  flyer.pass(60, () => {
    flyer.insect.heat = 5;
    return !flyer.check.isWaiting;
  });
  assert.equal(flyer.check.isWaiting, false, 'nobody waits for ever');
});

test('who gets too cold in flight lands with the fly key held, gets warm and goes on', () => {
  for (const isHeld of [true, false]) {
    const flyer = new Flyer({ season: 3.5, day: 0.5 }).hover(40, { heat: 15 });
    // a press during the fall counts for the ground as well
    flyer.press(Button.up);
    if (isHeld) flyer.buttons = Button.up;
    const fall = flyer.pass(12, () => !flyer.isFlying);
    assert.ok(fall < 6, `${fall.toFixed(1)} s in the air`);
    const rest = flyer.pass(12, () => flyer.isFlying);
    assert.ok(rest < 6, `${rest.toFixed(1)} s on the ground`);
    assert.deepEqual(flyer.told.slice(0, 2), ['cold sinking', 'cold waiting']);
    assert.deepEqual(flyer.ended[0], ['cold', true]);
  }
});

test('before a flight is over the page warns, and it stops when the danger has passed', () => {
  const flyer = new Flyer();
  for (const [condition, reason] of [
    [{ energy: 3 }, 'tired'],
    [{ heat: HEAT.sustain + 1 }, 'cold'],
  ] as const) {
    flyer.told.length = 0;
    flyer.hover(60, condition).pass(0.2);
    assert.deepEqual(flyer.told, [`${reason} fading`]);
    flyer.hover(60).pass(0.2);
    assert.equal(flyer.check.notice, null);
  }
  // wet wings are no danger as long as no rain falls
  flyer.told.length = 0;
  flyer.hover(60, { wet: 0.7 }).pass(0.5);
  assert.deepEqual(flyer.told, []);
});

test('in the pond: one press gets the bee out, a cold one shakes itself warm first', () => {
  const swim = (condition: Partial<typeof FIT>) => {
    const flyer = new Flyer();
    const { insect } = flyer;
    placeInAir(insect, POND.x, POND.level + 0.2, POND.z);
    flyer.pass(0.2);
    Object.assign(insect, FIT, condition);
    assert.ok(insect.body.swim > 0, 'it swims');
    return flyer;
  };
  const isOut = (flyer: Flyer) => flyer.insect.canFly && flyer.insect.body.swim <= 0;

  for (const [condition, longest] of [
    [{}, 2],
    [{ heat: 12 }, 9],
  ] as const) {
    const flyer = swim(condition);
    // swimming for long makes nobody too wet to leave
    flyer.pass(10);
    Object.assign(flyer.insect, FIT, condition, { wet: flyer.insect.wet });
    flyer.press(Button.up);
    const seconds = flyer.pass(15, () => isOut(flyer));
    assert.ok(seconds < longest, `${seconds.toFixed(1)} s`);
    flyer.pass(1);
    assert.ok(isOut(flyer), 'and it does not fall back');
  }

  const exhausted = swim({ energy: 0 });
  exhausted.pass(0.5);
  assert.deepEqual(exhausted.told, ['tired blocked'], 'told without a press');
  exhausted.pass(8);
  assert.ok(exhausted.check.notice, 'for as long as it swims');
});

test('dazed: the page knows it from the server, and the bee takes off when it is over', () => {
  const flyer = new Flyer().stand();
  flyer.insect.stun = 1.5;
  const seconds = flyer.takeOff();
  assert.ok(seconds > 1 && seconds < 2, `${seconds.toFixed(1)} s`);
  assert.deepEqual(flyer.told, ['stunned waiting']);
});

test('bees that hold on to a hornet keep it on the ground', () => {
  const flyer = new Flyer({ bees: 0 }, Kind.hornet).stand();
  const { game, insect: hornet } = flyer;
  for (let i = 0; i < BALL.ground; i++) {
    const bee = game.spawnBot(Kind.bee);
    Object.assign(bee.body, { x: hornet.body.x + i * 0.3, y: hornet.body.y + 1, z: hornet.body.z });
    clingTo(game, bee, hornet);
  }
  flyer.pass(0.1);
  flyer.press(Button.up);
  assert.deepEqual(flyer.told, ['clung blocked']);
});
