// Knows which parts of the screen the interface covers, so that no marker is placed under it.
import type { Box } from '../place.ts';

/** Measuring makes the browser lay out the page, so it is done only this often. */
const INTERVAL_SECONDS = 0.3;
/** Smaller elements are hidden or empty. */
const MIN_SIZE = 8;

/** The box around a group of elements, or null when none of them is visible. */
function boxAround(elements: Element[]): Box | null {
  const box: Box = [1e9, 1e9, -1, -1];
  for (const element of elements) {
    const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
    if (width <= MIN_SIZE || height <= MIN_SIZE) continue;
    box[0] = Math.min(box[0], left);
    box[1] = Math.min(box[1], top);
    box[2] = Math.max(box[2], right);
    box[3] = Math.max(box[3], bottom);
  }
  return box[2] > 0 ? box : null;
}

export class CoveredBoxes {
  boxes: Box[] = [];
  private readonly findGroups: () => Element[][];
  private secondsLeft = 0;

  /** `findGroups` returns the elements of the interface; those of one group share a box. */
  constructor(findGroups: () => Element[][]) {
    this.findGroups = findGroups;
  }

  update(dt: number) {
    this.secondsLeft -= dt;
    if (this.secondsLeft >= 0) return;
    this.secondsLeft = INTERVAL_SECONDS;
    this.boxes = this.findGroups()
      .map(boxAround)
      .filter((box) => box !== null);
  }
}
