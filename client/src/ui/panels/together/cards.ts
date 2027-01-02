// The cards in the window "Together": one for every activity and every contest, with what it is waiting for and what the
// two have reached in it.
import { isContest, type JointTask, type Obstacle, type Possibilities } from '../../../../../shared/joint.ts';
import type { Mate } from '../../../game/party.ts';
import type { Wish } from '../../../game/together.ts';
import { type MessageKey, NO_LESSON, raceTime, t, taskText } from '../../../i18n/index.ts';
import { createElement, type IconName, icon, rich } from '../../dom.ts';
import { DUTY_ICON } from '../../hud/symbols.ts';
import { createHexagon } from '../tiles.ts';

/** The player, the other one, and what the server says about the two. */
export interface Company {
  /** Without a mate the cards are only to look at. */
  mate: Mate | undefined;
  /** null: the server has not answered yet. */
  answer: Possibilities | null;
  begin: (wish: Wish) => void;
}

/** Waits for the answer of the server: nothing can be chosen yet, and nothing is said about it. */
export const UNKNOWN = '?';
/** What something is waiting for. '': it can begin. */
export type State = Obstacle | '' | typeof UNKNOWN;

type Reason = readonly [IconName, MessageKey];
const OBSTACLES: Record<Obstacle, Reason> = {
  rain: ['rain', 'together.rain'],
  dark: ['sun', 'together.dark'],
  light: ['moon', 'together.light'],
  cold: ['therm', 'together.cold'],
  warm: ['moon', 'together.warm'],
  flowers: ['flower', 'together.flowers'],
  animal: ['mantis', 'together.animal'],
  place: ['dance', 'together.place'],
};
/** A newer server may name something that this page does not know. */
const UNKNOWN_OBSTACLE: Reason = ['pause', 'together.notNow'];

/** The line with what is missing. Null: nothing, or nobody knows yet. */
export function createReason(state: State): HTMLElement | null {
  if (state === '' || state === UNKNOWN) return null;
  const [symbol, text] = OBSTACLES[state] ?? UNKNOWN_OBSTACLE;
  return createElement('em', '', {}, icon(symbol), t(text));
}

/** What the two have reached in it so far. */
function createBest(task: JointTask, mate: Mate | undefined): HTMLElement | null {
  const { relay = 0, wins } = mate?.bond ?? {};
  const score = isContest(task) ? wins?.[task] : undefined;
  let text = score ? t('together.score', { n: score[0], rival: score[1] }) : '';
  if (task === 'relay' && relay) text = t('bond.relayTime', { time: raceTime(relay) });
  return text ? createElement('em', 'best', {}, icon('flag'), text) : null;
}

function createCard(task: JointTask, state: State, { mate, answer, begin }: Company) {
  const { title, text } = taskText(task, NO_LESSON);
  const about = createElement('span', 'tg-text');
  about.innerHTML = rich(text);
  const reason = createReason(state);
  const attributes = {
    type: 'button',
    'data-key': task,
    disabled: state !== '' || !!answer?.w,
    onclick: () => begin({ k: task }),
  };
  return createElement(
    'button',
    `tg-card${reason ? ' waits' : ''}`,
    attributes,
    createHexagon(DUTY_ICON[task] ?? 'friend'),
    createElement('b', '', {}, title),
    about,
    reason ?? createBest(task, mate),
  );
}

/** What can begin right now comes first. */
export function createCards(tasks: readonly JointTask[], company: Company): HTMLElement {
  const states = new Map<JointTask, State>(company.answer?.l);
  const stateOf = (task: JointTask) => states.get(task) ?? UNKNOWN;
  const isWaiting = (task: JointTask) => Number(stateOf(task) !== '' && stateOf(task) !== UNKNOWN);
  const sorted = [...tasks].sort((one, other) => isWaiting(one) - isWaiting(other));
  return createElement('div', 'tg-cards', {}, ...sorted.map((task) => createCard(task, stateOf(task), company)));
}
