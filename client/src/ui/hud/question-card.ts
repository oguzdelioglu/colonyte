// The card of a question in place of the party: come into my party, be my friend, do we do this task together, do you want
// to belong to my family? It is answered with two keys, or by a touch.

import type { Question } from '../../game/friends.ts';
import { chapterHeading, chapterText, NO_LESSON, t, taskText } from '../../i18n/index.ts';
import type { MessageKey } from '../../i18n/types.ts';
import { createElement, icon, keycap, rich } from '../dom.ts';
import { sealColor } from '../family/looks.ts';
import { createSeal } from '../family/seal.ts';
import { companyOf } from './contest.ts';
import { DUTY_ICON, storyIcon } from './symbols.ts';

const ANSWERS: Record<Question['about'], { yes: MessageKey; no: MessageKey }> = {
  party: { yes: 'party.accept', no: 'party.decline' },
  friend: { yes: 'party.yes', no: 'party.decline' },
  task: { yes: 'bond.agree', no: 'bond.later' },
  family: { yes: 'party.yes', no: 'bond.later' },
};

/** What the card depends on. It is only built again when this changes. */
export const describeQuestion = ({ about, by, task, tale, family, isAnswered, isOtherReady }: Question) =>
  `?${[about, by, task, tale?.join(), family?.name, isAnswered, isOtherReady].join('|')}`;

/** Questions to two players at once, and those with a symbol of their own, have room for more than a sentence. */
export const isLargeQuestion = ({ about }: Question) => about === 'task' || about === 'family';

/** Colour of a large card: that of the family, if it has one. */
export const questionColor = ({ family }: Question): string | undefined => family && sealColor(family.color);

/** What is known of the answers when two are asked. */
function answerNote({ by, isAnswered, isOtherReady }: Question): string {
  if (isAnswered) return t('bond.waiting', { name: by });
  return isOtherReady ? t('bond.otherReady', { name: by }) : '';
}

/** Symbol, who asks, what it is about, and what the other one says. `about` is markup. */
function createLarge(symbol: HTMLElement, who: string, title: string, about: string, question: Question) {
  const note = answerNote(question);
  const text = createElement('span', 'about');
  text.innerHTML = about;
  return createElement(
    'div',
    'pq',
    { role: 'status' },
    symbol,
    createElement('small', '', {}, who),
    createElement('b', '', {}, title),
    text,
    note ? createElement('em', '', {}, note) : null,
  );
}

/** A family that asks the player, or two who could become one. */
function createFamilyQuestion(question: Question): HTMLElement {
  const { by, family, mate } = question;
  const symbol = family ? createSeal(family) : icon('seal');
  if (family && mate === undefined)
    return createLarge(symbol, t('family.invites', { name: by }), family.name, rich(t('family.offerNote')), question);
  const text = family
    ? t(family.isOwn ? 'family.offerOwn' : 'family.offerOther', { name: by, family: family.name })
    : t('family.offerNote');
  return createLarge(symbol, t('bond.with', { name: by }), t('family.offer'), rich(text), question);
}

function createContent(question: Question): HTMLElement {
  const { about, by, task, tale } = question;
  if (about === 'family') return createFamilyQuestion(question);
  if (tale) {
    const { title, text } = chapterText(tale);
    const markup = `<strong>${title}.</strong> ${text}`;
    return createLarge(icon(storyIcon(tale[0])), t('bond.with', { name: by }), chapterHeading(tale), markup, question);
  }
  if (task) {
    const { title, text } = taskText(task, NO_LESSON);
    return createLarge(icon(DUTY_ICON[task] ?? 'friend'), companyOf(task, by), title, rich(text), question);
  }
  const text = t(about === 'party' ? 'party.invites' : 'party.wantsFriendship', { name: by });
  return createElement('p', '', { role: 'status' }, icon('friend'), text);
}

function createAnswer(key: string, label: string, className: string, act: () => void): HTMLElement {
  const onclick = (event: Event) => {
    // a touch of the list would open the window
    event.stopPropagation();
    act();
  };
  const button = createElement('button', className, { type: 'button', tabindex: -1, onclick });
  if (key) button.innerHTML = keycap(key);
  button.append(label);
  return button;
}

/** now: the question that is open when a button is pressed. It may be another one by then. */
export function createQuestionCard(question: Question, now: () => Question | null, timeBar: HTMLElement) {
  const { about, block, isAnswered } = question;
  const { yes, no } = ANSWERS[about];
  const content = createContent(question);
  if (isAnswered) return [content, timeBar];
  const answers = createElement(
    'div',
    'pa',
    {},
    createAnswer('accept', t(yes), 'yes', () => now()?.accept()),
    createAnswer('decline', t(no), 'no', () => now()?.decline()),
    block ? createAnswer('', t('party.block'), 'never', () => now()?.block?.()) : null,
  );
  return [content, answers, timeBar];
}
