// Two players at one screen: tells the page around the halves what this one is doing, for the strip between them, see
// couch/band.ts.
import { isContest } from '../../../../shared/joint.ts';
import { clamp } from '../../engine/math.ts';
import { colorOf } from '../../game/party.ts';
import { couch, isHalf, type SeatTask, seat } from '../../game/seat.ts';
import { NO_LESSON } from '../../i18n/index.ts';
import type { Duty } from '../../net/messages.ts';
import { contestShares, isResult, resultText, scoreOf } from './contest.ts';
import type { HudContext } from './context.ts';
import type { TaskCard } from './task-card.ts';

/** Windows, the league and the large map reach under the strip. */
const COVERS = 'dialog[open], .panel-on, .map-open, .chat.open';
/** The shares change all the time, and every change is a message: whole percents are enough. */
const round = (share: number) => Math.round(share * 100) / 100;

export class TaskReport {
  private readonly context: HudContext;
  private readonly card: TaskCard;
  private told = 'null';
  /** What was told before the task was done, and about which one. */
  private last: SeatTask | null = null;
  private duty: Duty | null = null;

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
    if (isDone && this.last) return { ...this.describeEnd(this.last, own.name), isCovered, isDone };
    const contest = isContest(duty.k) ? contestShares(duty, this.card.secondsLeft).map(round) : null;
    const others = party.members.filter((member) => member !== own);
    const shareOf = ({ n, id }: (typeof party.members)[number]) => {
      if (!contest) return duty.team?.find(([member]) => member === n)?.[1] ?? 0;
      if (n === party.me) return contest[0]!;
      return id === duty.mate ? contest[1]! : 0;
    };
    const isCommon = (!!duty.team && duty.with === undefined) || duty.mate !== undefined;
    /** Ordinary work that is not shared belongs to one of them, also when the other one has the same by chance. */
    const owner = isCommon || duty.step !== NO_LESSON ? '' : own.n;
    this.duty = duty;
    this.last = {
      key: [duty.k, duty.step, duty.zone ?? '', owner].join('|'),
      isCommon,
      title,
      count,
      progress: contest ? contest[0]! + contest[1]! : clamp(duty.n / Math.max(1e-6, duty.goal)),
      isDone: false,
      isCovered,
      players: [own, ...others].map((member) => ({
        name: member.name,
        color: colorOf(member.n),
        share: shareOf(member),
      })),
    };
    return this.last;
  }

  /** A contest says who has won, and how much each of the two has reached. Everything else is simply full. */
  private describeEnd(task: SeatTask, name: string): SeatTask {
    const { last } = this.card;
    if (!last || !this.duty || !isResult(last)) return { ...task, progress: 1, count: '' };
    const { n = 0, rival = 0 } = last;
    const shares = contestShares({ ...this.duty, n, rival }, 0).map(round);
    return {
      ...task,
      title: resultText(last, name),
      count: scoreOf(last),
      progress: shares[0]! + shares[1]!,
      players: task.players.map((player, index) => ({ ...player, share: shares[index] ?? 0 })),
    };
  }
}
