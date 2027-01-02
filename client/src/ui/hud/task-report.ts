// Two players at one screen: tells the page around the halves what this one is doing, for the strip between them, see
// couch/band.ts.
import { clamp } from '../../engine/math.ts';
import { colorOf } from '../../game/party.ts';
import { couch, isHalf, type SeatTask, seat } from '../../game/seat.ts';
import { NO_LESSON } from '../../i18n/index.ts';
import type { HudContext } from './context.ts';
import type { TaskCard } from './task-card.ts';

/** Windows, the league and the large map reach under the strip. */
const COVERS = 'dialog[open], .panel-on, .map-open, .chat.open';

export class TaskReport {
  private readonly context: HudContext;
  private readonly card: TaskCard;
  private told = 'null';
  /** What was told before the task was done. */
  private last: SeatTask | null = null;

  constructor(context: HudContext, card: TaskCard) {
    this.context = context;
    this.card = card;
  }

  update() {
    if (!couch || !seat) return;
    const task = isHalf() && this.context.isShown ? this.describe() : null;
    const text = JSON.stringify(task);
    if (text === this.told) return;
    this.told = text;
    couch.tellTask(seat, task);
  }

  private describe(): SeatTask | null {
    const { party, guide } = this.context.game;
    const { duty } = guide;
    const own = party.members.find(({ n }) => n === party.me);
    if (!duty || !own) return null;
    const isCovered = !!document.querySelector(COVERS);
    const { isDone, title, count } = this.card;
    if (isDone && this.last) return { ...this.last, isCovered, isDone, progress: 1, count: '' };
    const shareOf = (n: number) => duty.team?.find(([member]) => member === n)?.[1] ?? 0;
    const others = party.members.filter((member) => member !== own);
    const isCommon = (!!duty.team && duty.with === undefined) || duty.mate !== undefined;
    /** Ordinary work that is not shared belongs to one of them, also when the other one has the same by chance. */
    const owner = isCommon || duty.step !== NO_LESSON ? '' : own.n;
    this.last = {
      key: [duty.k, duty.step, duty.zone ?? '', owner].join('|'),
      isCommon,
      title,
      count,
      progress: clamp(duty.n / Math.max(1e-6, duty.goal)),
      isDone: false,
      isCovered,
      players: [own, ...others].map(({ n, name }) => ({ name, color: colorOf(n), share: shareOf(n) })),
    };
    return this.last;
  }
}
