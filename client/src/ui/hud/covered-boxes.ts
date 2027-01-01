// Knows which parts of the screen the interface or the camera of the phone covers, so that no marker is placed there.
import { createElement } from '../dom.ts';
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
  /** Fills the part of the screen that has no camera, round corners or home bar. It is invisible. */
  readonly safeArea = createElement('i', 'safe-area');
  /** Distance of the safe area from the left and right edge of the screen, the larger of both. */
  safeMargin = 0;
  private readonly findGroups: () => Element[][];
  private secondsLeft = 0;

  /** `findGroups` returns the elements of the interface; those of one group share a box. */
  constructor(findGroups: () => Element[][]) {
    this.findGroups = findGroups;
  }

  /** Returns whether the boxes were measured again. */
  update(dt: number): boolean {
    this.secondsLeft -= dt;
    if (this.secondsLeft >= 0) return false;
    this.secondsLeft = INTERVAL_SECONDS;
    this.boxes = this.findGroups()
      .map(boxAround)
      .filter((box) => box !== null);
    const { left, right } = this.safeArea.getBoundingClientRect();
    this.safeMargin = Math.max(left, innerWidth - right);
    return true;
  }
}
