// The strip at the bottom between the two halves, for two players of one party. While they share a task, or learn the same
// side by side, it shows the task, and each of them fills the bar from their own side: where they meet it is done.
// Otherwise it shows what each of them is doing.
import type { SeatTask } from '../game/seat.ts';

const LETTERS = (name: string) => [...name][0]?.toLocaleUpperCase() ?? '?';

function createPart(className: string, ...children: (Node | string)[]): HTMLElement {
  const element = document.createElement('div');
  element.className = className;
  element.append(...children);
  return element;
}

/** One task: title, count and bar. */
class TaskLine {
  private readonly title = createPart('bd-title');
  private readonly count = createPart('bd-count');
  private readonly fromLeft = createPart('bd-fill');
  /** What nobody of the two has done: it was there before, or somebody else has helped. */
  private readonly rest = createPart('bd-fill');
  private readonly fromRight = createPart('bd-fill');
  readonly root = createPart(
    'bd-task',
    this.title,
    this.count,
    createPart('bd-bar', this.fromLeft, this.rest, createPart('bd-gap'), this.fromRight),
  );

  show({ title, count, progress, isDone }: SeatTask, left: number, right: number) {
    this.root.classList.toggle('done', isDone);
    this.title.textContent = title;
    this.count.textContent = count;
    const widths = [left, Math.max(0, progress - left - right), right];
    for (const [index, fill] of [this.fromLeft, this.rest, this.fromRight].entries())
      fill.style.setProperty('--w', String(widths[index]));
  }
}

/** The other player at the screen, as the page of the first one knows them. */
const partner = (task: SeatTask, other: SeatTask) =>
  task.players.slice(1).find(({ name, color }) => name === other.players[0]?.name && color === other.players[0].color);

export class Band {
  readonly root = createPart('band');
  private readonly badges = [createPart('bd-badge'), createPart('bd-badge')] as const;
  private readonly lines = [new TaskLine(), new TaskLine()] as const;
  /** Whether the two are in one party, so that there is something to show. */
  isNeeded = false;

  constructor() {
    const [left, right] = this.badges;
    this.root.setAttribute('aria-hidden', 'true');
    this.root.hidden = true;
    this.root.append(left, this.lines[0].root, this.lines[1].root, right);
  }

  /** The tasks of the two halves, from left to right. Null: nobody plays there. Returns whether that has changed. */
  show(left: SeatTask | null, right: SeatTask | null): boolean {
    const before = this.isNeeded;
    this.isNeeded = !!left && !!right && !!partner(left, right) && !!partner(right, left);
    this.root.hidden = !this.isNeeded;
    if (left && right && this.isNeeded) this.draw(left, right);
    return before !== this.isNeeded;
  }

  private draw(left: SeatTask, right: SeatTask) {
    const isTogether = left.key === right.key;
    this.root.classList.toggle('together', isTogether);
    this.root.classList.toggle('away', left.isCovered || right.isCovered);
    for (const [index, { players }] of [left, right].entries()) {
      const own = players[0]!;
      this.badges[index]!.textContent = LETTERS(own.name);
      this.root.style.setProperty(index ? '--right' : '--left', own.color);
    }
    if (isTogether && left.isCommon) this.lines[0].show(left, left.players[0]!.share, partner(left, right)!.share);
    else if (isTogether) {
      // one half of the bar for each of them
      const [own, other] = [left.progress / 2, right.progress / 2];
      this.lines[0].show({ ...left, progress: own + other, isDone: left.isDone && right.isDone }, own, other);
    } else {
      this.lines[0].show(left, left.progress, 0);
      this.lines[1].show(right, 0, right.progress);
    }
  }
}
