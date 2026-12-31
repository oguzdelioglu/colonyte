// Browsers sometimes invent a large mouse movement while the pointer is locked, often against the real direction: they
// put the hidden pointer back to the middle of the window and report that as a movement. Such a jump stands alone. A real
// flick goes on in the same direction, so a suspicious movement waits for the next one to confirm it.

export interface MouseMove {
  x: number;
  y: number;
}

/** Shorter movements are never suspicious (pixels). */
const HARMLESS_PIXELS = 60;
/** Against the direction of the last movements less is enough to be suspicious (pixels). */
const HARMLESS_REVERSED_PIXELS = 25;
/** The next movement confirms a suspicious one when it is at least this large in comparison. */
const CONFIRMING_SHARE = 0.2;
/** A confirmation that comes later than this belongs to another movement (ms). */
const MAX_WAIT_MS = 60;
/** The movements before a longer pause say nothing about the next one (ms). */
const MEMORY_MS = 200;
const ADAPTION = 0.35;

const lengthOf = ({ x, y }: MouseMove) => Math.hypot(x, y);

export class MouseFilter {
  /** Smoothed size and direction of the last movements. */
  private usualSize = 0;
  private direction: MouseMove = { x: 0, y: 0 };
  private lastAt = -MEMORY_MS;
  private waiting: (MouseMove & { at: number }) | null = null;

  reset() {
    this.usualSize = 0;
    this.direction = { x: 0, y: 0 };
    this.waiting = null;
  }

  /** The movement that the view may follow now, or null. */
  read(move: MouseMove, now: number): MouseMove | null {
    if (now - this.lastAt > MEMORY_MS) this.reset();
    this.lastAt = now;
    const { waiting } = this;
    this.waiting = null;
    if (waiting && now - waiting.at < MAX_WAIT_MS && confirms(move, waiting)) {
      const sum = { x: waiting.x + move.x, y: waiting.y + move.y };
      this.remember(move);
      return sum;
    }
    if (this.isSuspicious(move)) {
      this.waiting = { ...move, at: now };
      return null;
    }
    this.remember(move);
    return move;
  }

  private isSuspicious(move: MouseMove): boolean {
    const size = lengthOf(move);
    const isReversed = move.x * this.direction.x + move.y * this.direction.y < 0;
    if (isReversed) return size > HARMLESS_REVERSED_PIXELS && size > this.usualSize * 1.5;
    return size > HARMLESS_PIXELS && size > this.usualSize * 4 + 30;
  }

  private remember(move: MouseMove) {
    this.usualSize += (lengthOf(move) - this.usualSize) * ADAPTION;
    this.direction.x += (move.x - this.direction.x) * ADAPTION;
    this.direction.y += (move.y - this.direction.y) * ADAPTION;
  }
}

/** Whether a movement goes on in the direction of another one. */
function confirms(move: MouseMove, waiting: MouseMove): boolean {
  const along = move.x * waiting.x + move.y * waiting.y;
  const size = lengthOf(waiting);
  return along > CONFIRMING_SHARE * size * size;
}
