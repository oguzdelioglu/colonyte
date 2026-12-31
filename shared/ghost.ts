// The flight of a race as a list of places, which the client flies again as a ghost.

/** Places per second. */
export const GHOST_RATE = 6;

/** Whole centimetres: the first place, then the way to each next one, in a flat list. */
export type PackedPath = number[];

export class PathRecorder {
  readonly packed: PackedPath = [];
  private readonly last = [0, 0, 0];

  add(x: number, y: number, z: number) {
    for (const [axis, value] of [x, y, z].entries()) {
      const step = Math.round(value - this.last[axis]!);
      this.packed.push(step);
      this.last[axis]! += step;
    }
  }
}

export function unpackPath(packed: PackedPath): Float32Array {
  const path = new Float32Array(packed.length - (packed.length % 3));
  for (let i = 0; i < path.length; i++) path[i] = packed[i]! + (i >= 3 ? path[i - 3]! : 0);
  return path;
}

export interface Flight {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

const AXES = [
  ['x', 'vx'],
  ['y', 'vy'],
  ['z', 'vz'],
] as const;

/** Place and speed after this many seconds, on a smooth curve through the places (Catmull-Rom). */
export function flightAt(path: Float32Array, seconds: number, out: Flight) {
  const last = path.length / 3 - 1;
  const position = Math.min(Math.max(seconds * GHOST_RATE, 0), last);
  const index = Math.min(Math.floor(position), Math.max(0, last - 1));
  const u = position - index;
  const place = (at: number, axis: number) => path[Math.min(Math.max(at, 0), last) * 3 + axis]!;
  for (const [axis, [name, speed]] of AXES.entries()) {
    const p0 = place(index - 1, axis);
    const p1 = place(index, axis);
    const p2 = place(index + 1, axis);
    const p3 = place(index + 2, axis);
    const a = 2 * p0 - 5 * p1 + 4 * p2 - p3;
    const b = 3 * p1 - p0 - 3 * p2 + p3;
    out[name] = p1 + 0.5 * u * (p2 - p0 + u * (a + u * b));
    out[speed] = 0.5 * GHOST_RATE * (p2 - p0 + u * (2 * a + 3 * u * b));
  }
}
