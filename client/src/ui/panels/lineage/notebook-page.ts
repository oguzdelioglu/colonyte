// The notebook: everything there is to find, page by page. What is still missing stays readable, so that it can be a goal.
import type { LineageView } from '../../../../../shared/lineage.ts';
import {
  bookPoints,
  ENTRIES,
  entryOf,
  entryPoints,
  type MomentName,
  PAGE_NAMES,
  PAGES,
  type PageName,
} from '../../../../../shared/notebook.ts';
import { longDate, t } from '../../../i18n/index.ts';
import { createElement, icon } from '../../dom.ts';
import { lookOf, MOMENT_LOOKS } from '../../lineage/entries.ts';
import { PAGE_LOOKS } from '../../lineage/names.ts';
import { paragraph } from '../sheet.ts';

const DAY_MS = 86_400_000;

type Book = LineageView['book'];

/** When the entry was made, and what it has brought. */
function describeFind(entry: string, day: number | undefined): string | undefined {
  if (day === undefined) return undefined;
  return t('notebook.found', { date: longDate(new Date(day * DAY_MS)), points: entryPoints(entry) });
}

function createEntry(page: PageName, subject: number | string, book: Book): HTMLElement {
  const entry = entryOf(page, subject);
  const look = lookOf(page, subject);
  const day = book[entry];
  const attributes = { title: describeFind(entry, day), 'data-entry': entry };
  const found = day === undefined ? '' : ' found';
  if (page !== 'moment')
    return createElement(
      'li',
      `kin-entry${found}`,
      attributes,
      icon(look.icon),
      createElement('span', '', {}, look.name),
    );
  return createElement(
    'li',
    `kin-moment${found}`,
    attributes,
    icon(look.icon),
    createElement(
      'span',
      '',
      {},
      createElement('b', '', {}, look.name),
      createElement('small', '', {}, t(MOMENT_LOOKS[subject as MomentName].note)),
    ),
    createElement('em', '', {}, `+${entryPoints(entry)}`),
  );
}

function createSection(page: PageName, book: Book): HTMLElement {
  const subjects = PAGES[page];
  const found = subjects.filter((subject) => book[entryOf(page, subject)] !== undefined).length;
  const count = t('notebook.count', { n: found, total: subjects.length });
  // the moments have their points beside them
  const points =
    page === 'moment' ? '' : ` · ${t('notebook.each', { points: entryPoints(entryOf(page, subjects[0]!)) })}`;
  return createElement(
    'section',
    `kin-page${found === subjects.length ? ' complete' : ''}`,
    { 'data-page': page },
    createElement('h3', '', {}, t(PAGE_LOOKS[page].name), createElement('small', '', {}, count + points)),
    createElement('ul', '', {}, ...subjects.map((subject) => createEntry(page, subject, book))),
  );
}

export function createNotebookPage({ book }: LineageView): HTMLElement[] {
  const found = Object.keys(book).filter((entry) => entryPoints(entry) > 0).length;
  const total = createElement(
    'p',
    'kin-total',
    {},
    createElement('b', '', {}, t('notebook.count', { n: found, total: ENTRIES })),
    createElement('span', '', {}, t('league.points', { n: bookPoints(book) })),
  );
  return [paragraph('notebook.intro'), total, ...PAGE_NAMES.map((page) => createSection(page, book))];
}
