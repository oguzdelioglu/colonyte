// Achievements, for the apps whose store has them. All of them come from the lineage, and the server keeps that: whoever has
// begun in a browser gets them as soon as an app opens the same account.
import type { LineageView } from '../../../shared/lineage.ts';
import { entryOf, MOMENT_NAMES, PAGE_NAMES, PAGES, type PageName } from '../../../shared/notebook.ts';
import type { Net } from '../net/net.ts';
import { shell } from '../platform/shell.ts';
import { seat } from './seat.ts';
import type { Session } from './session.ts';

/** Levels of the lineage that are an achievement. */
const LEVELS = [10, 30, 60, 100];
/** Several first times often come together: the lineage is asked for once for all of them. */
const COLLECT_MS = 2000;

/** The names of everything that a lineage has achieved. The stores know the achievements by these names. */
export function achievementsOf({ level, book }: Pick<LineageView, 'level' | 'book'>): string[] {
  const isFull = (page: PageName) => PAGES[page].every((subject) => entryOf(page, subject) in book);
  return [
    ...MOMENT_NAMES.filter((name) => entryOf('moment', name) in book).map((name) => `moment_${name}`),
    ...PAGE_NAMES.filter((page) => page !== 'moment' && isFull(page)).map((page) => `page_${page}`),
    ...LEVELS.filter((step) => level >= step).map((step) => `level_${step}`),
  ];
}

export function watchAchievements(net: Net, session: Session) {
  // the second player at a divided screen is not the one to whom the account of the store belongs
  if (!shell?.achieve || seat === 2) return;
  const told = new Set<string>();
  let timer = 0;
  const ask = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => session.manageLineage({ do: 'open' }), COLLECT_MS);
  };
  session.watchLineage((lineage) => {
    for (const name of achievementsOf(lineage)) {
      if (told.has(name)) continue;
      told.add(name);
      shell?.achieve?.(name);
    }
  });
  net.listen('welcome', ask);
  net.listen('note', ask);
  net.listen('kin', ask);
}
