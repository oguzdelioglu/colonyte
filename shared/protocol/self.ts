// The state of the player's own creature: part of every snapshot.
import type { Reader, Writer } from './bytes.ts';

export interface SelfState {
  /** Last input that the server has used. */
  ack: number;
  id: number;
  /** See `Kind`, `Mode` and `Act`. */
  kind: number;
  mode: number;
  act: number;
  /** Time since the action began (s). */
  actAge: number;
  /** Movement, see `Body`. */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  nx: number;
  ny: number;
  nz: number;
  hx: number;
  hy: number;
  hz: number;
  air: number;
  swim: number;
  dash: number;
  rush: number;
  /** Conditions of the movement, see `MoveEnv`. */
  speed: number;
  windX: number;
  windZ: number;
  /** See `Flag`. */
  flags: number;
  energy: number;
  /** Temperature of the thorax (°C). */
  heat: number;
  hp: number;
  /** Wear of the wings, 0..1. */
  wear: number;
  /** Load, 0..1. */
  nectar: number;
  pollen: number;
  /** Species of the pollen: index in FLOWERS. */
  pollenSp: number;
  water: number;
  resin: number;
  wax: number;
  jelly: number;
  /** Wetness, 0..1. */
  wet: number;
  /** Age (days of a bee). */
  age: number;
  /** What the use key does, see `Hint`, and what it would act on. */
  hint: number;
  hintTarget: number;
  /** Progress of the work, 0..1. */
  workProgress: number;
  /** Bright zone of timed work: start and width (0: none). */
  zoneStart: number;
  zoneWidth: number;
  /** Speed of the ring of timed work (1/s). */
  pace: number;
  /** 1 when the use key must be released before the next work. */
  mustRelease: number;
  /** Second display next to the work, 0..1, for example the heat in a heat ball. */
  meter: number;
  /** Bees that cling to a hornet. */
  clingers: number;
  /** Who carries the player: the hornet it clings to, or the holder. 0: nobody. And its place on the hornet. */
  carrier: number;
  seat: number;
}

/** Bits of `SelfState.flags`. */
export const Flag = {
  canFly: 1,
  inside: 2,
  sheltered: 4,
  /** A new player: hornets and robbers leave the bee alone. */
  spared: 8,
  /** A second dash is possible while the first one recharges. */
  twice: 16,
  alarm: 32,
  stunned: 64,
  danceReady: 256,
  prey: 512,
  holding: 1024,
  held: 2048,
  web: 4096,
  /** Can dash. */
  dash: 8192,
  quick: 16384,
  cargo: 32768,
} as const;

type FieldType = 'u8' | 'i8' | 'u16' | 'f32';
/** The fields in the order of the message: [field, type, factor before rounding]. */
const SELF_FIELDS: readonly (readonly [keyof SelfState, FieldType, number])[] = [
  ['ack', 'u16', 1],
  ['id', 'u16', 1],
  ['kind', 'u8', 1],
  ['mode', 'u8', 1],
  ['act', 'u8', 1],
  ['actAge', 'u8', 15],
  ['x', 'f32', 1],
  ['y', 'f32', 1],
  ['z', 'f32', 1],
  ['vx', 'f32', 1],
  ['vy', 'f32', 1],
  ['vz', 'f32', 1],
  ['nx', 'f32', 1],
  ['ny', 'f32', 1],
  ['nz', 'f32', 1],
  ['hx', 'f32', 1],
  ['hy', 'f32', 1],
  ['hz', 'f32', 1],
  ['air', 'f32', 1],
  ['swim', 'f32', 1],
  ['dash', 'f32', 1],
  ['rush', 'f32', 1],
  ['speed', 'u8', 160],
  ['windX', 'i8', 4],
  ['windZ', 'i8', 4],
  ['flags', 'u16', 1],
  ['energy', 'u8', 2.5],
  ['heat', 'u8', 4],
  ['hp', 'u8', 2.5],
  ['wear', 'u8', 250],
  ['nectar', 'u8', 250],
  ['pollen', 'u8', 250],
  ['pollenSp', 'u8', 1],
  ['water', 'u8', 250],
  ['resin', 'u8', 250],
  ['wax', 'u8', 250],
  ['jelly', 'u8', 250],
  ['wet', 'u8', 250],
  ['age', 'u16', 1000],
  ['hint', 'u8', 1],
  ['hintTarget', 'u16', 1],
  ['workProgress', 'u8', 250],
  ['zoneStart', 'u8', 250],
  ['zoneWidth', 'u8', 250],
  ['pace', 'u8', 200],
  ['mustRelease', 'u8', 1],
  ['meter', 'u8', 250],
  ['clingers', 'u8', 1],
  ['carrier', 'u16', 1],
  ['seat', 'u8', 1],
];
/** Smallest and largest value of the whole-number types. */
const LIMITS = { u8: [0, 255], i8: [-128, 127], u16: [0, 65535] } as const;

export function writeSelf(writer: Writer, state: SelfState) {
  for (const [field, type, factor] of SELF_FIELDS) {
    const value = state[field] * factor;
    if (type === 'f32') {
      writer.f32(value);
      continue;
    }
    const [min, max] = LIMITS[type];
    writer[type](Math.max(min, Math.min(max, Math.round(value))));
  }
}

export function readSelf(reader: Reader): SelfState {
  const state = {} as SelfState;
  for (const [field, type, factor] of SELF_FIELDS) state[field] = reader[type]() / factor;
  return state;
}
