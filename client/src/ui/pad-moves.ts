// How the mark of a gamepad finds the next button, and how fast it moves on while a direction is held. Without the page,
// so that the rules can be tested.
import type { Point } from '../game/pads.ts';

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A stick has to be pushed this far before the mark moves. */
const MIN_PUSH = 0.5;
/** A button that is not straight ahead counts as farther away by this factor of its distance to the side. */
const SIDE_WEIGHT = 2.2;
/** Among equally near buttons the one whose middle is nearer wins. */
const MIDDLE_WEIGHT = 0.12;
/** Buttons may overlap by this share of the smaller one and still lie behind each other. */
const MAX_OVERLAP = 0.5;

/** A held direction moves the mark again after the first time, and then after every interval (s). */
const FIRST_WAIT = 0.38;
export const STEP_INTERVAL = 0.11;

/** The direction of a stick, or null while it is near its centre. */
export function stickDirection({ x, y }: Point): Direction | null {
  if (Math.max(Math.abs(x), Math.abs(y)) < MIN_PUSH) return null;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'down' : 'up';
}

/** A box as a range along the direction, and one across it. Forward is positive. */
function spans({ left, top, width, height }: Box, direction: Direction) {
  const isVertical = direction === 'up' || direction === 'down';
  const [start, size, side, sideSize] = isVertical ? [top, height, left, width] : [left, width, top, height];
  const isForward = direction === 'down' || direction === 'right';
  return {
    near: isForward ? start : -(start + size),
    far: isForward ? start + size : -start,
    size,
    side,
    sideEnd: side + sideSize,
    sideMiddle: side + sideSize / 2,
  };
}

const contains = (outer: Box, inner: Box) =>
  inner.left >= outer.left &&
  inner.top >= outer.top &&
  inner.left + inner.width <= outer.left + outer.width &&
  inner.top + inner.height <= outer.top + outer.height;

/** How far a box is in this direction, or Infinity when it is not there at all. */
function distanceTo(from: Box, to: Box, direction: Direction): number {
  const a = spans(from, direction);
  const b = spans(to, direction);
  // a small button that lies on a field is its neighbour on that side
  if (contains(from, to) || contains(to, from)) {
    const isAhead = b.near + b.far - a.near - a.far > Math.min(a.size, b.size);
    return isAhead ? 0 : Number.POSITIVE_INFINITY;
  }
  const gap = b.near - a.far;
  if (b.far <= a.far || b.near <= a.near || gap < -MAX_OVERLAP * Math.min(a.size, b.size))
    return Number.POSITIVE_INFINITY;
  const sideGap = Math.max(0, b.side - a.sideEnd, a.side - b.sideEnd);
  return Math.max(0, gap) + sideGap * SIDE_WEIGHT + Math.abs(a.sideMiddle - b.sideMiddle) * MIDDLE_WEIGHT;
}

/** The index of the nearest box in this direction, or -1. */
export function nearestInDirection(from: Box, others: readonly Box[], direction: Direction): number {
  const distances = others.map((other) => distanceTo(from, other, direction));
  const least = Math.min(...distances);
  return Number.isFinite(least) ? distances.indexOf(least) : -1;
}

/** The index of the box whose middle is nearest, or -1. */
export function nearestTo(from: Box, others: readonly Box[]): number {
  const distances = others.map((other) =>
    Math.hypot(
      other.left + other.width / 2 - from.left - from.width / 2,
      other.top + other.height / 2 - from.top - from.height / 2,
    ),
  );
  return distances.length ? distances.indexOf(Math.min(...distances)) : -1;
}

/** Turns a held direction into single steps, like a key that repeats. */
export class Repeater {
  private held: Direction | null = null;
  private wait = 0;

  /** Returns the direction whenever the mark has to move. */
  step(direction: Direction | null, dt: number, interval = STEP_INTERVAL): Direction | null {
    if (direction !== this.held) {
      this.held = direction;
      this.wait = FIRST_WAIT;
      return direction;
    }
    if (!direction) return null;
    this.wait -= dt;
    if (this.wait > 0) return null;
    this.wait = interval;
    return direction;
  }

  /** A direction that is held now was meant for something else. It counts again after it has been released. */
  ignore(direction: Direction | null) {
    this.held = direction;
    this.wait = Number.POSITIVE_INFINITY;
  }
}
