// The adventures in the window "Together": what each of them is about, where the two are in it, and what both get for it.
import { ADVENTURE_NAMES, type Adventure, CHAPTERS, flowerOf } from '../../../../../shared/adventures.ts';
import { chapterText, dayName, storyText, t } from '../../../i18n/index.ts';
import { createElement, HEXAGON_PATH, hexSvg } from '../../dom.ts';
import { storyIcon } from '../../hud/symbols.ts';
import { createLookSample } from '../../lineage/dress.ts';
import { lookName } from '../../lineage/names.ts';
import { createHexagon } from '../tiles.ts';
import { type Company, createReason, type State, UNKNOWN } from './cards.ts';

const CELL = hexSvg(`<path d="${HEXAGON_PATH}"/>`);

/** Where the two are in a story. */
interface Progress {
  /** the chapter that comes next, counted from 0 */
  next: number;
  /** what that one is waiting for */
  state: State;
  /** the day on which they have finished the story for the first time, counted from 1970; 0: not yet */
  day: number;
}
const NOT_BEGUN: Progress = { next: 0, state: UNKNOWN, day: 0 };

/** A cell for each chapter. Those behind the two are full of honey, and the next one is lit. */
function createCell(chapter: number, next: number): HTMLElement {
  const cell = createElement('i', chapter < next ? 'full' : '');
  cell.classList.toggle('next', chapter === next);
  cell.innerHTML = CELL;
  return cell;
}

function createPath(adventure: Adventure, { next, day }: Progress): HTMLElement {
  const isOver = day > 0 && !next;
  const text = isOver
    ? t('adventures.finished', { date: dayName(day) })
    : t('adventures.next', { n: next + 1, title: chapterText([adventure, next]).title });
  const cells = Array.from({ length: CHAPTERS }, (_, chapter) => createCell(chapter, isOver ? CHAPTERS : next));
  return createElement('span', 'tg-path', {}, createElement('span', '', { 'aria-hidden': 'true' }, ...cells), text);
}

/** The flower that both wear in the end, and what a press does. */
function createPrize(adventure: Adventure, { next, day }: Progress, isOpen: boolean): HTMLElement {
  const choice = flowerOf(adventure);
  const flower = t(lookName('flower', choice));
  const again = day ? 'adventures.again' : 'adventures.begin';
  return createElement(
    'span',
    'tg-prize',
    {},
    createLookSample('flower', choice),
    createElement('small', '', {}, day ? flower : t('adventures.prize', { flower })),
    isOpen ? createElement('span', 'tg-go', {}, t(next ? 'adventures.goOn' : again)) : null,
  );
}

function createCard(adventure: Adventure, progress: Progress, { answer, begin }: Company) {
  const { title, about } = storyText(adventure);
  const reason = createReason(progress.state);
  const isOpen = progress.state === '' && !answer?.w;
  return createElement(
    'button',
    `tg-card tg-story${reason ? ' waits' : ''}`,
    { type: 'button', 'data-key': adventure, disabled: !isOpen, onclick: () => begin({ tale: adventure }) },
    createHexagon(storyIcon(adventure)),
    createElement('b', '', {}, title),
    createElement('span', 'tg-text', {}, about),
    createPath(adventure, progress),
    reason,
    createPrize(adventure, progress, isOpen),
  );
}

export function createAdventures(company: Company): HTMLElement {
  const known = new Map(company.answer?.a?.map(([name, next, state, day]) => [name, { next, state, day }]));
  const cards = ADVENTURE_NAMES.map((name) => createCard(name, known.get(name) ?? NOT_BEGUN, company));
  return createElement('div', 'tg-cards', {}, ...cards);
}
