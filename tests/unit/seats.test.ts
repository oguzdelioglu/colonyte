// Two players at one screen: who plays with what, and what the page with both halves remembers of it.
import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { Doorway } from '../../client/src/couch/doorway.ts';
import { type CouchRecord, createScreenCode, readText } from '../../client/src/couch/record.ts';
import { type PadState, padKey, Seats } from '../../client/src/couch/seats.ts';
import { KEYBOARD } from '../../client/src/game/seat.ts';

const SAME_PAD = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';

/** A table with gamepads. Every look at them is one frame later. */
class Table {
  readonly seats: Seats;
  changes = 0;
  private now = 0;
  private readonly pads = new Map<number, PadState>();

  constructor(record: Partial<CouchRecord> = {}) {
    this.seats = new Seats({ halves: [1, 2], keyboard: 0, pads: {}, ...record });
    this.seats.onChange = () => {
      this.changes++;
    };
  }

  look(ms = 16) {
    this.now += ms;
    this.seats.look([...this.pads.values()], this.now);
  }

  plug(index: number, id = SAME_PAD) {
    this.pads.set(index, { index, id, isPressed: false });
    this.look();
  }

  unplug(index: number) {
    this.pads.delete(index);
    this.look();
  }

  hold(index: number, isPressed: boolean) {
    this.pads.get(index)!.isPressed = isPressed;
    this.look();
  }

  press(index: number) {
    this.hold(index, true);
    this.hold(index, false);
  }
}

test('keyboard and gamepad: the first key and the first button give each device to a half', () => {
  const table = new Table();
  const { seats } = table;
  table.plug(0);
  assert.equal(seats.seatOf(0), 0, 'a gamepad belongs to nobody before it is used');
  assert.ok(!seats.hasDevice(1) && !seats.hasDevice(2));
  seats.click(1);
  assert.equal(seats.seatOf(KEYBOARD), 1);
  table.press(0);
  assert.equal(seats.seatOf(0), 2, 'the half without a device gets it');
  seats.pressKey(2);
  seats.click(2);
  assert.equal(seats.seatOf(KEYBOARD), 1, 'a later key changes nothing');
});

test('two gamepads of the same kind, in the order in which they are pressed', () => {
  const table = new Table();
  const { seats } = table;
  table.plug(0);
  table.plug(1);
  table.press(1);
  table.press(0);
  assert.deepEqual([seats.seatOf(1), seats.seatOf(0)], [1, 2]);
  assert.deepEqual(seats.record.pads, { [padKey(1, SAME_PAD)]: 1, [padKey(0, SAME_PAD)]: 2 });
  seats.pressKey(1);
  assert.equal(seats.seatOf(KEYBOARD), 1, 'the keys go where they were heard when both have a gamepad');
});

test('the press that gives a gamepad to its half chooses nothing there', () => {
  const table = new Table({ keyboard: 1 });
  const { seats } = table;
  table.plug(0);
  table.hold(0, true);
  assert.equal(seats.seatOf(0), 2);
  assert.ok(!seats.canRead(0, 2), 'the button is still held');
  table.look();
  assert.ok(!seats.canRead(0, 2));
  table.hold(0, false);
  assert.ok(seats.canRead(0, 2));
  assert.ok(!seats.canRead(0, 1), 'the other half never reads it');
  // a button that hangs must not lock the gamepad for ever
  table.plug(1);
  table.hold(1, true);
  assert.ok(!seats.canRead(1, 1));
  table.look(2000);
  assert.ok(seats.canRead(1, 1));
});

test('a gamepad that was lost comes back to its half, and another one can take its place', () => {
  const table = new Table({ keyboard: 1 });
  const { seats } = table;
  table.plug(0);
  table.press(0);
  table.unplug(0);
  assert.ok(!seats.hasDevice(2), 'the half waits');
  assert.ok(seats.hasDevice(1));
  table.plug(0);
  assert.equal(seats.seatOf(0), 2, 'without another press');
  table.unplug(0);
  table.plug(3, 'DualSense Wireless Controller');
  table.press(3);
  assert.equal(seats.seatOf(3), 2);
});

test('the settings give devices to the other half, and nobody is left with empty hands', () => {
  const table = new Table({ keyboard: 1 });
  const { seats } = table;
  table.plug(0);
  table.press(0);
  seats.assign(KEYBOARD, 2);
  assert.equal(seats.seatOf(KEYBOARD), 2);
  assert.equal(seats.seatOf(0), 1, 'the gamepad goes the other way');
  table.plug(1);
  seats.assign(1, 2);
  assert.deepEqual([seats.seatOf(0), seats.seatOf(1)], [1, 2], 'a device that nobody used is no exchange');
  const before = table.changes;
  seats.assign(1, 2);
  assert.equal(table.changes, before, 'nothing has changed');
});

test('one player: every device is theirs, and who stays keeps what they have when somebody joins', () => {
  const table = new Table({ halves: [1] });
  const { seats } = table;
  table.plug(0);
  table.plug(1);
  assert.ok(!seats.isShared);
  assert.deepEqual(
    [KEYBOARD, 0, 1].map((index) => seats.seatOf(index)),
    [1, 1, 1],
  );
  assert.ok(seats.canRead(0, 1) && seats.canRead(1, 1));
  seats.open(2, 1);
  assert.deepEqual(
    [KEYBOARD, 0, 1].map((index) => seats.seatOf(index)),
    [0, 0, 1],
  );
  assert.ok(seats.canRead(1, 1), 'the gamepad in their hands works on');
  table.press(0);
  assert.equal(seats.seatOf(0), 2);
});

test('whoever leaves takes nothing along: the other half has all devices', () => {
  const table = new Table({ keyboard: 1 });
  const { seats } = table;
  table.plug(0);
  table.press(0);
  seats.close(1);
  assert.deepEqual(seats.record.halves, [2]);
  assert.deepEqual([seats.seatOf(KEYBOARD), seats.seatOf(0)], [2, 2]);
  seats.close(2);
  assert.deepEqual(seats.record.halves, [2], 'the last one cannot be closed');
  seats.open(1, KEYBOARD);
  assert.deepEqual([seats.seatOf(KEYBOARD), seats.seatOf(0)], [2, 0]);
});

test('the record survives a reload, and nonsense gives none', () => {
  const screen = createScreenCode();
  assert.match(screen, /^[\w-]{8,24}$/, 'the server takes it, see server/origin.ts');
  assert.notEqual(screen, createScreenCode());
  const record: CouchRecord = { halves: [1, 2], keyboard: 2, pads: { '0|a': 1 }, isSwapped: true, screen };
  assert.deepEqual(readText(JSON.stringify(record)), record);
  const table = new Table(record);
  table.plug(0, 'a');
  assert.equal(table.seats.seatOf(0), 1, 'the gamepad needs no press after a reload');
  assert.deepEqual(readText('{"halves":[2,2,7,"1"],"keyboard":5,"pads":{"0|a":3,"1|b":2}}'), {
    halves: [2],
    keyboard: 0,
    pads: { '1|b': 2 },
    isSwapped: false,
    screen: '',
  });
  assert.equal(readText('{"halves":[1],"screen":"<b>"}')?.screen, '');
  for (const text of [null, '', '{', '[]', 'null', '{"halves":[]}', '{"halves":"12"}'])
    assert.equal(readText(text), null);
});

test('two who begin in the same moment go in one after the other, and nobody waits for long', async () => {
  const doorway = new Doorway();
  const order: string[] = [];
  const enter = (seat: 1 | 2) => doorway.enter(seat).then(() => order.push(`${seat} goes in`));
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

  const both = Promise.all([enter(2), enter(1)]);
  await settle();
  assert.deepEqual(order, ['2 goes in']);
  // the connection of the first one was lost, and it knocks again: nobody is in its way
  await enter(2);
  assert.deepEqual(order, ['2 goes in', '2 goes in']);
  doorway.clear(2);
  await both;
  assert.equal(order.at(-1), '1 goes in');

  // alone, or after the other one has arrived, there is nothing to wait for
  doorway.clear(1);
  await enter(2);
  assert.equal(order.at(-1), '2 goes in');

  // the other one never arrives
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const late = enter(1);
    await settle();
    assert.equal(order.at(-1), '2 goes in');
    mock.timers.tick(5000);
    await late;
    assert.equal(order.at(-1), '1 goes in');
  } finally {
    mock.timers.reset();
  }
});
