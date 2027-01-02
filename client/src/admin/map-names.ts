// Where the names stand on the live map. Players are often close together, for example in the hive: then one name stands
// above the other, so that all of them can be read.

/** Somebody on the map: the middle of the dot, and how wide the name is, in pixels. */
export interface MapName {
  x: number;
  y: number;
  width: number;
}
interface Box {
  left: number;
  right: number;
  y: number;
}

export const NAME_HEIGHT = 15;
/** From the middle of the dot to the middle of the nearest name. */
const DISTANCE = 15;
/** So many names fit above a dot, and as many below it. */
const MOST_LINES = 8;
const MARGIN = 3;
/** Names may touch. */
const TOLERANCE = 0.5;

const overlap = (one: Box, other: Box) =>
  one.left < other.right && other.left < one.right && Math.abs(one.y - other.y) < NAME_HEIGHT - TOLERANCE;

/** The middle of every name on a map with this side. */
export function placeNames(names: readonly MapName[], side: number): { x: number; y: number }[] {
  const placed: Box[] = [];
  return names.map(({ x, y, width }) => {
    const half = width / 2;
    const middle = Math.max(half + MARGIN, Math.min(side - half - MARGIN, x));
    const boxes = Array.from({ length: MOST_LINES * 2 }, (_, index): Box => {
      // above the dot, below it, one line higher, one line lower …
      const far = DISTANCE + Math.floor(index / 2) * NAME_HEIGHT;
      return { left: middle - half - MARGIN, right: middle + half + MARGIN, y: y + (index % 2 ? far : -far) };
    }).filter((box) => box.y > NAME_HEIGHT / 2 && box.y < side - NAME_HEIGHT / 2);
    const box = boxes.find((candidate) => !placed.some((other) => overlap(candidate, other))) ?? boxes[0]!;
    placed.push(box);
    return { x: middle, y: box.y };
  });
}
