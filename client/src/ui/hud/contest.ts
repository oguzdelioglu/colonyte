// How a contest of two stands, and how it has ended: for the task card, for the strip between the halves of a shared screen
// and for the announcement.
import { type Contest, isContest } from '../../../../shared/joint.ts';
import { type MessageKey, NO_LESSON, t, taskText } from '../../i18n/index.ts';
import type { Duty } from '../../net/messages.ts';
import type { Announcement } from '../fest.ts';
import { DUTY_ICON } from './symbols.ts';
import type { DoneMessage } from './task-card.ts';

/** What is counted. */
const SCORE_TEXTS: Record<Contest, MessageKey> = {
  ringrace: 'joint.rings',
  pollenrace: 'joint.grains',
  tag: 'joint.seconds',
};
/** How long the result stays, in seconds. */
const RESULT_SECONDS = 4.5;

/** Before both are at the start and it has been counted down, nobody has anything. */
const isRunning = ({ part }: Duty) => part !== 'start' && part !== 'await' && part !== 'ready';
/** Nothing that can wait distracts the two then. */
export const isInContest = (duty: Duty | null): boolean => !!duty && isContest(duty.k) && isRunning(duty);

/** "Together with Elif", or "Against Elif". */
export const companyOf = (task: Duty['k'], name: string) =>
  t(isContest(task) ? 'joint.against' : 'bond.with', { name });

/** What the player has, and what the other one has. */
export const scoreOf = ({ n = 0, rival = 0 }: Pick<DoneMessage, 'n' | 'rival'>) =>
  `${Math.floor(n)} : ${Math.floor(rival)}`;
/** The same for the task card. '' as long as it has not begun. */
export const scoreText = (duty: Duty): string => (isRunning(duty) ? scoreOf(duty) : '');

/**
 * How much of one bar each of the two fills from their own side. In a flight through rings the one who is first in the middle
 * has won. Against the clock the bar is full when the time is up, and whoever has more of it has won.
 */
export function contestShares(duty: Duty, secondsLeft: number): [own: number, other: number] {
  const { k, n, rival = 0, goal, ttl } = duty;
  if (k === 'ringrace') return [n / goal / 2, rival / goal / 2];
  const both = n + rival;
  if (!both || ttl === undefined) return [0, 0];
  const passed = Math.min(1, Math.max(0, 1 - secondsLeft / goal));
  return [(n / both) * passed, (rival / both) * passed];
}

/** Whether the message is the end of a contest. */
export const isResult = ({ k, wins }: DoneMessage) => !!wins && isContest(k);

/** Who has won, in one line. `own`: the name of the player, for a strip that both can read; otherwise the page speaks to them. */
export function resultText({ n = 0, rival = 0, by = '' }: DoneMessage, own?: string): string {
  if (n === rival) return t('joint.draw');
  if (n < rival) return t('joint.lost', { name: by });
  return own === undefined ? t('joint.won') : t('joint.lost', { name: own });
}

/** Who has won and how it stands between the two. `rewards`: what the player gets, as finished markup. */
export function resultBanner(message: DoneMessage, rewards: string): Announcement {
  const { k, n = 0, rival = 0, wins = [0, 0] } = message;
  const score = t(SCORE_TEXTS[k as Contest], { n, rival });
  const tally = t('joint.tally', { n: wins[0], rival: wins[1] });
  return {
    kind: n > rival ? 'won' : 'over',
    small: taskText(k, NO_LESSON).title,
    title: resultText(message),
    sub: `<strong>${score}<i>·</i>${tally}</strong>${rewards}`,
    icon: DUTY_ICON[k] ?? 'flag',
    seconds: RESULT_SECONDS,
    isFirst: true,
  };
}
