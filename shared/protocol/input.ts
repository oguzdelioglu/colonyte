// The input of a player, sent by the client in every step.
import type { Reader, Writer } from './bytes.ts';
import { Msg } from './messages.ts';

export interface NetInput {
  /** Running number; the server confirms it with `ack`. */
  seq: number;
  /** Wish to move, each axis -1..1. */
  wx: number;
  wy: number;
  wz: number;
  /** View angles (radians). */
  yaw: number;
  pitch: number;
  /** Pressed buttons, see `Btn`. */
  btn: number;
}

/** Length of an input message. */
export const INPUT_BYTES = 12;

/** Largest number of the signed 8-bit and 16-bit fields. */
const I8_MAX = 127;
const I16_MAX = 32767;

/** Adding 0 turns -0 into 0, which is what the other side reads. */
const roundWithoutSign = (value: number) => Math.round(value) + 0;
const quantAxis = (value: number) => roundWithoutSign(Math.max(-1, Math.min(1, value)) * I8_MAX) / I8_MAX;
const quantAngle = (angle: number) => (roundWithoutSign((angle / Math.PI) * I16_MAX) / I16_MAX) * Math.PI;

/** Rounds the input to what the message can hold, so that the prediction and the server work with the same values. */
export const quantInput = (input: NetInput): NetInput => ({
  seq: input.seq & 65535,
  wx: quantAxis(input.wx),
  wy: quantAxis(input.wy),
  wz: quantAxis(input.wz),
  yaw: quantAngle(input.yaw),
  pitch: quantAngle(input.pitch),
  btn: input.btn & 65535,
});

export function writeInput(writer: Writer, input: NetInput) {
  writer
    .u8(Msg.input)
    .u16(input.seq)
    .i8(Math.round(input.wx * I8_MAX))
    .i8(Math.round(input.wy * I8_MAX))
    .i8(Math.round(input.wz * I8_MAX))
    .i16(Math.round((input.yaw / Math.PI) * I16_MAX))
    .i16(Math.round((input.pitch / Math.PI) * I16_MAX))
    .u16(input.btn);
}

/** Reads an input after the byte with its type. */
export const readInput = (reader: Reader): NetInput => ({
  seq: reader.u16(),
  wx: reader.i8() / I8_MAX,
  wy: reader.i8() / I8_MAX,
  wz: reader.i8() / I8_MAX,
  yaw: (reader.i16() / I16_MAX) * Math.PI,
  pitch: (reader.i16() / I16_MAX) * Math.PI,
  btn: reader.u16(),
});
