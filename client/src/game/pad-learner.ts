// Learns the order of the buttons and sticks of a gamepad that the browser does not know: the player presses one part
// after the other, and the raw state tells which number has changed. Without the page, so that it can be tested.
import { type AxisSource, type ButtonSource, PAD_AXES, type PadAxis, type PadButton, type PadMap } from './pad-maps.ts';

export type PadPart = PadButton | PadAxis;
/** What the browser tells about a gamepad. */
export interface RawPad {
  buttons: readonly { pressed: boolean; value: number }[];
  axes: readonly number[];
}

/** In this order the parts are asked for. The first one exists on every gamepad. */
const STEPS: readonly PadPart[] = [
  'south',
  'east',
  'west',
  'north',
  'dpadUp',
  'dpadDown',
  'dpadLeft',
  'dpadRight',
  'l1',
  'r1',
  'l2',
  'r2',
  'view',
  'menu',
  'leftX',
  'leftY',
  'l3',
  'rightX',
  'rightY',
  'r3',
];

/** These are real buttons on every gamepad. What a cross or a stick does meanwhile does not count. */
const ROUND_BUTTONS: readonly PadPart[] = ['south', 'east', 'west', 'north'];

/** A button is pressed from the first value on, and everything is at rest below the second one. */
const PRESS_AT = 0.6;
const REST_BELOW = 0.25;
/** An axis has to move this far, and then to stand still for this time (s), because a cross passes other values. */
const MIN_WAY = 0.6;
const STILL_SECONDS = 0.07;
const STILL_WAY = 0.06;
/** At rest some crosses report a number beyond the end of the axis. Their eight directions lie 0.29 apart. */
const BEYOND_END = 1.05;
const CROSS_REACH = 0.3;
const MAX_REACH = 0.6;

const isAxis = (part: PadPart): part is PadAxis => (PAD_AXES as readonly string[]).includes(part);
const sourceName = (source: ButtonSource | AxisSource) => JSON.stringify(source);

export class PadLearner {
  readonly map: PadMap = { buttons: {}, axes: {} };
  private index = 0;
  /** Values of the axes while nothing is touched. */
  private rest: readonly number[] | null = null;
  /** The axis of the last part, which the player may still hold. It is released when it has gone this far from `at`. */
  private held: { axis: number; at: number; way: number } | null = null;
  private last: readonly number[] = [];
  private stillFor = 0;

  /** The part that is asked for, or null when everything is known. */
  get part(): PadPart | null {
    return STEPS[this.index] ?? null;
  }

  /** How many parts are done, and how many there are. */
  get progress(): { n: number; total: number } {
    return { n: this.index, total: STEPS.length };
  }

  /** While the second part is asked for, the first button stops everything. Later it only skips a part. */
  get canStop(): boolean {
    return this.index === 1;
  }

  /** Runs in every frame. Returns what has happened: a part was found, one does not exist, or the player wants to stop. */
  read(pad: RawPad, dt: number): 'found' | 'missing' | 'stop' | null {
    const { part } = this;
    if (!part) return null;
    this.watchStillness(pad, dt);
    if (!this.rest) {
      if (this.isAtRest(pad)) this.rest = [...pad.axes];
      return null;
    }
    const source = this.findButton(pad) ?? this.findAxis(pad, part);
    if (!source) return null;
    if (this.isFirst(source)) {
      if (this.canStop) return 'stop';
      this.goOn(pad, source);
      return 'missing';
    }
    if (!this.accept(part, source)) return null;
    this.goOn(pad, source);
    return 'found';
  }

  private goOn({ axes }: RawPad, source: ButtonSource | AxisSource) {
    this.held = null;
    if ('axis' in source) {
      const { axis } = source;
      const at = axes[axis]!;
      this.held = { axis, at, way: Math.abs(at - this.rest![axis]!) / 2 };
    }
    this.index++;
    this.rest = null;
  }

  private watchStillness({ axes }: RawPad, dt: number) {
    const isStill = axes.every((value, axis) => Math.abs(value - (this.last[axis] ?? 9)) < STILL_WAY);
    this.stillFor = isStill ? this.stillFor + dt : 0;
    if (!isStill) this.last = [...axes];
  }

  private isAtRest({ buttons, axes }: RawPad): boolean {
    const { held } = this;
    if (held && Math.abs(axes[held.axis]! - held.at) < held.way) return false;
    return this.stillFor > STILL_SECONDS && buttons.every(({ value, pressed }) => !pressed && value < REST_BELOW);
  }

  private findButton({ buttons }: RawPad): ButtonSource | null {
    const button = buttons.findIndex(({ value, pressed }) => value > PRESS_AT || (pressed && !value));
    return button < 0 ? null : { button };
  }

  /** The axis that has moved the farthest, as soon as it stands still. */
  private findAxis({ axes }: RawPad, part: PadPart): ButtonSource | AxisSource | null {
    if (ROUND_BUTTONS.includes(part) || this.stillFor < STILL_SECONDS) return null;
    const ways = axes.map((value, axis) => Math.abs(value - (this.rest![axis] ?? 0)));
    const way = Math.max(0, ...ways);
    if (way < MIN_WAY) return null;
    const axis = ways.indexOf(way);
    const [at, rest] = [axes[axis]!, this.rest![axis]!];
    if (isAxis(part)) return { axis, sign: at < rest ? -1 : 1 };
    const reach = Math.abs(rest) > BEYOND_END ? CROSS_REACH : Math.min(MAX_REACH, way / 2);
    return { axis, at, reach };
  }

  /** The first button is pressed once more. */
  private isFirst(source: ButtonSource | AxisSource): boolean {
    const first = this.map.buttons.south;
    return !!first && sourceName(source) === sourceName(first);
  }

  /** Returns false for a part that already has another work. */
  private accept(part: PadPart, source: ButtonSource | AxisSource): boolean {
    const { buttons, axes } = this.map;
    if (isAxis(part)) {
      if ('button' in source || Object.values(axes).some(({ axis }) => axis === source.axis)) return false;
      axes[part] = source as AxisSource;
      return true;
    }
    const isTaken = Object.values(buttons).some((other) => sourceName(other) === sourceName(source));
    if (isTaken) return false;
    buttons[part] = source as ButtonSource;
    return true;
  }
}
