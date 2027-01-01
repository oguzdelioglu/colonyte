// The gamepads: reading their buttons and sticks, buttons that change places, pads that the browser does not know, and
// the way of the mark through a window.

import assert from 'node:assert/strict';
import test from 'node:test';
import { bindPad, buttonFor, PAD_WORK, padKeyOf, workOf } from '../../client/src/game/pad-keys.ts';
import { PAD_KINDS, padKind, padName } from '../../client/src/game/pad-kinds.ts';
import { PadLearner, type PadPart } from '../../client/src/game/pad-learner.ts';
import {
  cleanPadKeys,
  cleanPadMaps,
  PAD_AXES,
  PAD_BUTTONS,
  type PadButton,
  type PadMap,
} from '../../client/src/game/pad-maps.ts';
import { Pads, stickPoint } from '../../client/src/game/pads.ts';
import { LANGUAGES } from '../../client/src/i18n/languages.ts';
import { padGlyph } from '../../client/src/ui/pad-glyphs.ts';
import { type Box, nearestInDirection, nearestTo, Repeater, stickDirection } from '../../client/src/ui/pad-moves.ts';
import { change, settings } from '../../client/src/ui/store.ts';
import { cleanName } from '../../server/names.ts';
import { FAMILY_NAME_LENGTH } from '../../shared/family.ts';

const XBOX = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';
const PLAYSTATION = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
const FRAME = 1 / 60;

const near = (value: number, wanted: number, tolerance: number, name: string) =>
  assert.ok(Math.abs(value - wanted) < tolerance, `${name}: ${value}`);

/** A gamepad that the test holds in its hands. */
class TestPad {
  readonly index: number;
  readonly id: string;
  readonly mapping: string;
  readonly connected = true;
  readonly buttons: { pressed: boolean; value: number }[];
  readonly axes: number[];

  constructor({ index = 0, id = XBOX, mapping = 'standard', buttons = 17, axes = [0, 0, 0, 0] } = {}) {
    this.index = index;
    this.id = id;
    this.mapping = mapping;
    this.buttons = Array.from({ length: buttons }, () => ({ pressed: false, value: 0 }));
    this.axes = [...axes];
  }

  set(button: PadButton | number, value: number) {
    const number = typeof button === 'number' ? button : PAD_BUTTONS.indexOf(button);
    this.buttons[number] = { pressed: value > 0.5, value };
  }
}

/** Connects the pads to a reader and writes down what it reports. */
function connect(...connected: TestPad[]) {
  const pads = new Pads({});
  const news: string[] = [];
  const plugged = [...connected];
  pads.source = () => plugged as unknown as Gamepad[];
  pads.onPress = (button) => news.push(`+${button}`);
  pads.onRelease = (button) => news.push(`-${button}`);
  pads.onLost = () => news.push('lost');
  pads.onKind = () => news.push(`kind ${pads.kind}`);
  const poll = () => {
    news.length = 0;
    const wasUsed = pads.poll();
    return { news: [...news], wasUsed };
  };
  poll();
  return { pads, plugged, poll };
}

// ---- reading ----

test('a press and a release are reported once', () => {
  const pad = new TestPad();
  const { pads, poll } = connect(pad);
  pad.set('south', 1);
  assert.deepEqual(poll(), { news: ['+south'], wasUsed: true });
  assert.deepEqual(poll(), { news: [], wasUsed: false });
  assert.ok(pads.isHeld('south'));
  pad.set('south', 0);
  assert.deepEqual(poll(), { news: ['-south'], wasUsed: false });
  assert.ok(!pads.isHeld('south'));
});

test('a trigger counts from half of its way on, and until it is nearly released', () => {
  const pad = new TestPad();
  const { poll } = connect(pad);
  const pull = (value: number) => {
    pad.set('r2', value);
    return poll().news;
  };
  assert.deepEqual(pull(0.4), []);
  assert.deepEqual(pull(0.55), ['+r2']);
  assert.deepEqual(pull(0.4), []);
  assert.deepEqual(pull(0.6), []);
  assert.deepEqual(pull(0.2), ['-r2']);
});

test('while the buttons of a pad are set up, the game does not get its presses', () => {
  const pad = new TestPad();
  const { pads, poll } = connect(pad);
  const captured: PadButton[] = [];
  pads.capture = (button) => captured.push(button);
  pad.set('east', 1);
  assert.deepEqual(poll().news, []);
  assert.deepEqual(captured, ['east']);
});

test('the dead zone hides a drifting stick, the edge is the full speed', () => {
  assert.deepEqual(stickPoint(0.1, -0.08, 0.15), { x: 0, y: 0 });
  near(stickPoint(0.97, 0, 0.15).x, 1, 0.001, 'full deflection');
  const soft = stickPoint(0.2, 0, 0.15);
  assert.ok(soft.x > 0 && soft.x < 0.1, 'it starts softly');
  const diagonal = stickPoint(0.8, 0.8, 0.15);
  near(Math.hypot(diagonal.x, diagonal.y), 1, 0.001, 'diagonally it is not faster');
  assert.ok(stickPoint(0.5, 0, 0.15, 1.7).x < stickPoint(0.5, 0, 0.15).x, 'looking is slower near the centre');
});

test('a stick steers after the dead zone, and both can change places', () => {
  const pad = new TestPad();
  const { pads, poll } = connect(pad);
  pad.axes[0] = 1;
  pad.axes[3] = -1;
  assert.ok(poll().wasUsed);
  assert.deepEqual(pads.move, { x: 1, y: 0 });
  assert.deepEqual(pads.look, { x: 0, y: -1 });
  change({ padSwap: true });
  poll();
  assert.deepEqual(pads.move, { x: 0, y: -1 });
  change({ padSwap: false });
});

test('a drifting stick does not count as the player, a push does', () => {
  const pad = new TestPad();
  const { poll } = connect(pad);
  for (const drift of [0.1, 0.16, 0.2, 0.12]) {
    pad.axes[0] = drift;
    assert.ok(!poll().wasUsed);
  }
  pad.axes[0] = 0.8;
  assert.ok(poll().wasUsed);
});

test('an axis that rests at its end is a trigger: it moves nobody before it has been in the centre', () => {
  const pad = new TestPad({ axes: [0, 0, -1, 0] });
  const { pads, poll } = connect(pad);
  pad.set('south', 1);
  poll();
  assert.deepEqual(pads.look, { x: 0, y: 0 });
});

// ---- several pads ----

test('the pad that was used last steers, and lets go of what the other one held', () => {
  const [first, second] = [new TestPad(), new TestPad({ index: 1, id: PLAYSTATION })];
  const { pads, poll } = connect(first, second);
  first.set('west', 1);
  assert.deepEqual(poll().news, ['+west']);
  second.set('south', 1);
  assert.deepEqual(poll().news, ['-west', 'kind playstation', '+south']);
  assert.deepEqual(
    pads.list.map(({ isActive }) => isActive),
    [false, true],
  );
});

test('a lost pad lets go of its buttons; only the one in use interrupts the game', () => {
  const [first, second] = [new TestPad(), new TestPad({ index: 1 })];
  const { pads, plugged, poll } = connect(first, second);
  first.set('r1', 1);
  poll();
  plugged.splice(1, 1);
  assert.deepEqual(poll().news, []);
  plugged.length = 0;
  assert.deepEqual(poll().news, ['-r1', 'lost']);
  assert.deepEqual(pads.move, { x: 0, y: 0 });
});

test('kind and name of a pad, as Chrome, Firefox and Safari tell them', () => {
  const samples: [id: string, kind: string, name: string][] = [
    [XBOX, 'xbox', 'Xbox 360 Controller'],
    ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', 'xbox', 'Xbox Wireless Controller'],
    [PLAYSTATION, 'playstation', 'DualSense Wireless Controller'],
    ['Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', 'playstation', 'Wireless Controller'],
    ['54c-ce6-DualSense Wireless Controller', 'playstation', 'DualSense Wireless Controller'],
    ['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'switch', 'Pro Controller'],
    ['045e-028e-Microsoft X-Box 360 pad', 'xbox', 'Microsoft X-Box 360 pad'],
    ['DualShock 4 Extended Gamepad', 'playstation', 'DualShock 4'],
    ['USB Gamepad (Vendor: 0079 Product: 0011)', 'generic', 'USB Gamepad'],
    ['', 'generic', 'Gamepad'],
  ];
  for (const [id, kind, name] of samples) {
    assert.equal(padKind(id), kind, id);
    assert.equal(padName(id), name, id);
  }
});

test('every button has a picture for every kind of pad', () => {
  for (const kind of PAD_KINDS)
    for (const button of [...PAD_BUTTONS, 'leftStick', 'rightStick', 'leftStickUp', 'rightStickUp'] as const)
      assert.match(padGlyph(button, kind), new RegExp(`^<i class="pg ${kind} ${button}"><svg .+</svg></i>$`));
});

// ---- buttons that change places ----

test('two buttons change places, and every action keeps a button', () => {
  assert.ok(bindPad('south', 'r2'));
  assert.equal(buttonFor('south'), 'r2');
  assert.equal(workOf('south').press, 'attack');
  assert.deepEqual(padKeyOf('up'), { button: 'r2', isHeld: false });
  assert.ok(bindPad('south', 'west'));
  assert.equal(new Set(PAD_BUTTONS.map(buttonFor)).size, PAD_BUTTONS.length);
  for (const { press, hold } of Object.values(PAD_WORK))
    for (const action of [press, hold]) if (action) assert.ok(padKeyOf(action), action);
  assert.deepEqual(cleanPadKeys(settings.padKeys), settings.padKeys);
  assert.ok(!bindPad('east', 'menu'), 'the button for the pause keeps its work');
  for (const button of PAD_BUTTONS) if (buttonFor(button) !== button) bindPad(button, button);
  assert.deepEqual(settings.padKeys, {});
});

test('held buttons: the league and another task', () => {
  assert.deepEqual(padKeyOf('colony'), { button: 'view', isHeld: true });
  assert.deepEqual(padKeyOf('skip'), { button: 'dpadRight', isHeld: true });
  assert.equal(padKeyOf('chat'), null);
});

test('stored exchanges count only when no action loses its button', () => {
  assert.deepEqual(cleanPadKeys({ south: 'east', east: 'south' }), { south: 'east', east: 'south' });
  for (const broken of [
    { south: 'east' },
    { south: 'east', east: 'east' },
    { south: 'menu', menu: 'south' },
    { south: 'nose', nose: 'south' },
    ['south'],
    'south',
    null,
  ])
    assert.deepEqual(cleanPadKeys(broken), {});
});

test('stored set-ups are cleaned', () => {
  const good: PadMap = {
    buttons: { south: { button: 2 }, dpadUp: { axis: 9, at: -1, reach: 0.3 } },
    axes: { leftX: { axis: 0, sign: -1 } },
  };
  assert.deepEqual(cleanPadMaps({ Pad: good }), { Pad: good });
  const broken = { buttons: { south: { button: -1 }, nose: { button: 1 }, east: 'x' }, axes: { leftX: { axis: 1e9 } } };
  assert.deepEqual(cleanPadMaps({ Pad: broken, Other: null }), {
    Pad: { buttons: {}, axes: {} },
    Other: { buttons: {}, axes: {} },
  });
  assert.deepEqual(cleanPadMaps([1, 2]), {});
});

// ---- an unknown pad ----

/** At rest its cross reports a number beyond the end of the axis. */
const CROSS_AT_REST = 3.2857;
const CROSS_AXIS = 9;
/** Where the parts of an unknown pad are: the number of a button, or an axis and its value. */
const UNKNOWN: Record<PadPart, number | readonly [axis: number, value: number]> = {
  south: 2,
  east: 1,
  west: 3,
  north: 0,
  l1: 4,
  r1: 5,
  // triggers that are axes and rest at one end
  l2: [3, 1],
  r2: [4, 1],
  view: 8,
  menu: 9,
  l3: 10,
  r3: 11,
  dpadUp: [CROSS_AXIS, -1],
  dpadRight: [CROSS_AXIS, -0.4286],
  dpadDown: [CROSS_AXIS, 0.1429],
  dpadLeft: [CROSS_AXIS, 0.7143],
  leftX: [0, 1],
  leftY: [1, 1],
  rightX: [2, 1],
  // this one points the other way
  rightY: [5, -1],
};
const unknownPad = () =>
  new TestPad({
    id: 'Mystery Pad',
    mapping: '',
    buttons: 12,
    axes: [0.02, -0.01, 0, -1, -1, 0, 0, 0, 0, CROSS_AT_REST],
  });

/** Presses a part, or lets go of it. */
function touch(pad: TestPad, part: PadPart, isPressed: boolean, atRest: readonly number[]) {
  const source = UNKNOWN[part];
  if (typeof source === 'number') pad.set(source, isPressed ? 1 : 0);
  else pad.axes[source[0]] = isPressed ? source[1] : atRest[source[0]]!;
}

/** Runs frames until something happens. */
function wait(learner: PadLearner, pad: TestPad) {
  for (let frame = 0; frame < 30; frame++) {
    const news = learner.read(pad, FRAME);
    if (news) return news;
  }
  return null;
}

function learn(pad: TestPad): PadLearner {
  const learner = new PadLearner();
  const atRest = [...pad.axes];
  while (learner.part) {
    const { part } = learner;
    assert.equal(wait(learner, pad), null, `${part}: nothing is pressed yet`);
    touch(pad, part, true, atRest);
    assert.equal(wait(learner, pad), 'found', part);
    assert.equal(wait(learner, pad), null, `${part}: the player still holds it`);
    touch(pad, part, false, atRest);
  }
  return learner;
}

test('the player shows the buttons of an unknown pad, and then all of them work', () => {
  const pad = unknownPad();
  const { pads, poll } = connect(pad);
  pads.onKind = () => {};
  assert.ok(pads.list[0]!.needsSetUp);
  const { map } = learn(pad);
  assert.deepEqual(cleanPadMaps({ pad: map }), { pad: map }, 'it survives the storage');
  pads.setMap(pad.id, map);
  assert.ok(!pads.list[0]!.needsSetUp);
  const atRest = [...pad.axes];
  for (const button of PAD_BUTTONS) {
    touch(pad, button, true, atRest);
    assert.deepEqual(poll().news, [`+${button}`]);
    touch(pad, button, false, atRest);
    assert.deepEqual(poll().news, [`-${button}`]);
  }
  for (const axis of PAD_AXES) {
    touch(pad, axis, true, atRest);
    poll();
    const { x, y } = axis.startsWith('left') ? pads.move : pads.look;
    near(axis.endsWith('X') ? x : y, 1, 0.01, axis);
    touch(pad, axis, false, atRest);
  }
});

test('a cross that reports eight directions: between two of them both are pressed', () => {
  const pad = unknownPad();
  const { pads, poll } = connect(pad);
  pads.onKind = () => {};
  pads.setMap(pad.id, learn(pad).map);
  pad.axes[CROSS_AXIS] = -0.7143;
  assert.deepEqual(poll().news.sort(), ['+dpadRight', '+dpadUp']);
});

test('the round buttons are buttons: a cross that is let go meanwhile does not count', () => {
  const pad = unknownPad();
  const atRest = [...pad.axes];
  // the player has shown with the cross that the pad is there
  touch(pad, 'dpadUp', true, atRest);
  const learner = new PadLearner();
  assert.equal(wait(learner, pad), null);
  touch(pad, 'dpadUp', false, atRest);
  assert.equal(wait(learner, pad), null);
  assert.equal(learner.part, 'south');
});

test('the first button stops the set-up at once, and later it skips a part that does not exist', () => {
  const pad = unknownPad();
  const atRest = [...pad.axes];
  const learner = new PadLearner();
  const press = (part: PadPart) => {
    wait(learner, pad);
    touch(pad, part, true, atRest);
    const news = wait(learner, pad);
    touch(pad, part, false, atRest);
    return news;
  };
  assert.equal(press('south'), 'found');
  assert.ok(learner.canStop);
  assert.equal(press('south'), 'stop');
  assert.equal(press('east'), 'found');
  assert.equal(learner.part, 'west');
  assert.equal(press('south'), 'missing');
  assert.equal(learner.part, 'north');
  assert.equal(press('east'), null, 'a button that has its work already');
  assert.equal(learner.part, 'north');
  assert.equal(learner.map.buttons.west, undefined);
});

// ---- the mark ----

const box = (left: number, top: number, width = 100, height = 40): Box => ({ left, top, width, height });

test('the mark goes to the nearest button in the direction of the push', () => {
  const grid = [box(0, 0), box(110, 0), box(0, 50), box(110, 50)];
  const go = (from: number, direction: Parameters<typeof nearestInDirection>[2]) =>
    nearestInDirection(grid[from]!, grid, direction);
  assert.equal(go(0, 'right'), 1);
  assert.equal(go(0, 'down'), 2);
  assert.equal(go(3, 'up'), 1);
  assert.equal(go(3, 'left'), 2);
  assert.equal(go(0, 'up'), -1);
  assert.equal(go(1, 'right'), -1);
});

test('a wide button below small ones is reached from each of them, and the way back leads to the nearer one', () => {
  const [left, right, wide] = [box(0, 0), box(300, 0), box(0, 60, 400)];
  const all = [left, right, wide];
  assert.equal(nearestInDirection(left, all, 'down'), 2);
  assert.equal(nearestInDirection(right, all, 'down'), 2);
  assert.ok(nearestInDirection(wide, all, 'up') >= 0);
});

test('what lies straight ahead comes before something nearer at the side', () => {
  const from = box(0, 0);
  assert.equal(nearestInDirection(from, [box(140, 45), box(0, 100)], 'down'), 1);
});

test('a small button on a field lies at its side', () => {
  const [field, button, below] = [box(0, 0, 300, 50), box(255, 4, 42, 42), box(0, 60, 300)];
  const all = [field, button, below];
  const go = (from: number, direction: Parameters<typeof nearestInDirection>[2]) =>
    nearestInDirection(all[from]!, all, direction);
  assert.equal(go(0, 'right'), 1);
  assert.equal(go(1, 'left'), 0);
  assert.equal(go(0, 'down'), 2);
  assert.equal(go(1, 'down'), 2);
  assert.equal(go(0, 'left'), -1);
  assert.equal(go(1, 'up'), -1);
});

test('when a window has been built again, the button at the same place is found', () => {
  assert.equal(nearestTo(box(100, 100), [box(0, 0), box(95, 108), box(300, 100)]), 1);
  assert.equal(nearestTo(box(0, 0), []), -1);
});

test('a push of the stick is a direction only when it is clear', () => {
  assert.equal(stickDirection({ x: 0.3, y: -0.4 }), null);
  assert.equal(stickDirection({ x: 0.3, y: -0.8 }), 'up');
  assert.equal(stickDirection({ x: 0.9, y: 0.6 }), 'right');
});

test('a held direction moves at once, then after a pause, then quickly', () => {
  const repeater = new Repeater();
  const steps = (seconds: number) => {
    let count = 0;
    for (let time = 0; time < seconds - 1e-9; time += FRAME) if (repeater.step('down', FRAME)) count++;
    return count;
  };
  assert.equal(repeater.step('down', FRAME), 'down');
  assert.equal(steps(0.3), 0);
  assert.equal(steps(0.15), 1);
  assert.ok(steps(1) >= 7);
  assert.equal(repeater.step(null, FRAME), null);
  assert.equal(repeater.step('left', FRAME), 'left');
});

test('a direction that was held before the window opened does not move its mark', () => {
  const repeater = new Repeater();
  repeater.ignore('up');
  for (let frame = 0; frame < 120; frame++) assert.equal(repeater.step('up', FRAME), null);
  assert.equal(repeater.step(null, FRAME), null);
  assert.equal(repeater.step('up', FRAME), 'up');
});

// ---- names ----

test('the server takes every suggested name as it is', () => {
  for (const { messages } of Object.values(LANGUAGES)) {
    const { readyNames, familyNames } = messages;
    for (const names of [readyNames, familyNames]) assert.equal(new Set(names).size, names.length);
    for (const name of readyNames) assert.equal(cleanName(String(name), '-'), name);
    for (const name of familyNames) assert.equal(cleanName(String(name), '-', FAMILY_NAME_LENGTH), name);
  }
});
