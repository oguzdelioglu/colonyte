// The binary protocol: what one side writes, the other side reads back.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  decodeRuns,
  encodeRuns,
  type NetEntity,
  packDirection,
  packLook,
  packPosition,
  quantInput,
  Reader,
  readEntity,
  readInput,
  readSelf,
  type SelfState,
  unpackDirection,
  unpackLook,
  unpackPosition,
  Writer,
  writeEntity,
  writeInput,
  writeSelf,
} from '../../shared/protocol.ts';
import { Rng } from '../../shared/rng.ts';

const INPUT_LENGTH = 12;

test('input survives the round trip exactly, so prediction and server see the same values', () => {
  const rng = new Rng(1);
  for (let round = 0; round < 500; round++) {
    const input = quantInput({
      seq: rng.int(65536),
      wx: rng.range(-1, 1),
      wy: rng.range(-1, 1),
      wz: rng.range(-1, 1),
      yaw: rng.range(-3.14, 3.14),
      pitch: rng.range(-1.5, 1.5),
      btn: rng.int(512),
    });
    const writer = new Writer();
    writeInput(writer, input);
    assert.equal(writer.n, INPUT_LENGTH);
    const reader = new Reader(writer.done());
    reader.u8();
    assert.deepEqual(readInput(reader), input);
  }
});

test('delta coding of entities does not add up errors', () => {
  const UPDATES = 3000;
  /** Largest allowed error of a coordinate, in quantisation steps. */
  const TOLERANCE = 4;
  const rng = new Rng(4);
  const known = new Map<number, NetEntity>();
  let base: NetEntity | undefined;
  const entity: NetEntity = {
    id: 7,
    kind: 0,
    // letters outside ASCII take more than one byte
    name: 'Bal Köpüğü',
    looksSeed: 3,
    px: packPosition(10),
    py: packPosition(50),
    pz: packPosition(-300),
    mode: 0,
    act: 0,
    actAge: 0,
    carrier: 0,
    seat: 0,
    o0: 3,
    o1: 0,
    o2: 0,
    look: 0,
    hp: 250,
    flags: 0,
    kin: 12,
    style: 0,
  };
  /** Mostly small moves, regularly a larger one, sometimes a teleport. */
  const moveSize = (update: number) => {
    if (update % 50 === 0) return 4000;
    return update % 3 ? 90 : 700;
  };
  let bytes = 0;
  for (let update = 0; update < UPDATES; update++) {
    const size = moveSize(update);
    entity.px = packPosition(unpackPosition(entity.px) + rng.range(-size, size) / 256);
    entity.py = packPosition(unpackPosition(entity.py) + rng.range(-size, size) / 256);
    entity.pz = packPosition(unpackPosition(entity.pz) + rng.range(-size, size) / 256);
    if (update % 9 === 0) {
      entity.mode = rng.int(3);
      entity.act = rng.int(5);
      entity.o1 = rng.int(256);
      entity.kin = rng.int(256);
      entity.style = rng.int(65536);
    }
    entity.o0 = rng.int(256);
    if (entity.mode === 0) {
      entity.o1 = 0;
      entity.o2 = 0;
    }
    entity.look = packLook(rng.next(), rng.int(9), rng.next(), 0.5, 0, 0, 0, 0);

    const writer = new Writer();
    const wasWritten = writeEntity(writer, entity, base);
    bytes += writer.n;
    if (!base) base = { ...entity };
    if (!wasWritten) continue;
    const received = readEntity(new Reader(writer.done()), known)!;
    assert.equal(received.name, 'Bal Köpüğü');
    assert.ok(
      Math.abs(received.px - entity.px) <= TOLERANCE &&
        Math.abs(received.py - entity.py) <= TOLERANCE &&
        Math.abs(received.pz - entity.pz) <= TOLERANCE,
      `update ${update}`,
    );
    assert.equal(received.mode, entity.mode);
    assert.equal(received.o0, entity.o0);
    assert.equal(received.look, entity.look);
    assert.equal(received.kin, entity.kin);
    assert.equal(received.style, entity.style);
  }
  assert.ok(bytes / UPDATES < 20);
});

test('a packet about an unknown entity does not break the stream', () => {
  const entity: NetEntity = {
    id: 9,
    kind: 0,
    name: 'x',
    looksSeed: 0,
    px: 5,
    py: 5,
    pz: 5,
    mode: 1,
    act: 0,
    actAge: 0,
    carrier: 0,
    seat: 0,
    o0: 1,
    o1: 2,
    o2: 3,
    look: 9,
    hp: 1,
    flags: 0,
    kin: 0,
    style: 0,
  };
  const base = { ...entity, px: 1, look: 0 };
  const writer = new Writer();
  writeEntity(writer, entity, base);
  writer.u8(42);
  const reader = new Reader(writer.done());
  assert.equal(readEntity(reader, new Map()), null);
  assert.equal(reader.u8(), 42);
});

test('round trip of the own state', () => {
  const state = {
    ack: 9,
    id: 3,
    kind: 1,
    mode: 1,
    act: 2,
    actAge: 1,
    x: 1.5,
    y: -2.25,
    z: 900.125,
    vx: 1,
    vy: 2,
    vz: 3,
    nx: 0,
    ny: 1,
    nz: 0,
    hx: 1,
    hy: 0,
    hz: 0,
    air: 0.5,
    swim: 0,
    speed: 1,
    windX: -3.25,
    windZ: 2,
    flags: 5,
    energy: 80,
    heat: 35.25,
    hp: 100,
    wear: 0.5,
    nectar: 1,
    pollen: 0,
    pollenSp: 4,
    water: 0,
    resin: 0,
    wax: 0,
    jelly: 0,
    wet: 0,
    age: 12.345,
    hint: 3,
    hintTarget: 700,
    workProgress: 0.5,
    meter: 0,
  } as SelfState;
  const writer = new Writer();
  writeSelf(writer, state);
  const received = readSelf(new Reader(writer.done()));
  for (const field of Object.keys(state) as (keyof SelfState)[])
    assert.ok(Math.abs(received[field] - state[field]) < 0.01, field);
});

test('appearance, normals and run-length coding', () => {
  const look = unpackLook(packLook(1, 6, 0.2, 0, 1, 0, 0.4, 1));
  assert.equal(look.pollen, 1);
  assert.equal(look.pollenSp, 6);
  assert.ok(Math.abs(look.dust - 0.4) < 0.04);

  for (const [x, y, z] of [
    [0, 1, 0],
    [0, -1, 0],
    [1, 0, 0],
    [0.6, -0.8, 0],
    [-0.3, 0.2, 0.93],
  ] as const) {
    const decoded = unpackDirection(...packDirection(x, y, z));
    const length = Math.hypot(x, y, z);
    assert.ok(decoded[0] * x + decoded[1] * y + decoded[2] * z > length * 0.999);
  }

  const cells = new Uint8Array(28800);
  cells.fill(3, 100, 9000);
  cells[20000] = 7;
  const packed = encodeRuns(cells);
  assert.deepEqual(decodeRuns(packed, cells.length), cells);
  assert.ok(packed.length < 300);
});

test('a text that is too long is cut between characters', () => {
  const longName = `a${'ü'.repeat(40)}`;
  const message = new Writer().str(longName).u8(7).done();
  const reader = new Reader(message);
  assert.equal(reader.str(), `a${'ü'.repeat(29)}`);
  assert.equal(reader.u8(), 7);
});
