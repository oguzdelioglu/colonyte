// The chronicle of the family, day by day: who came and went, who has played, and what was reached.
import type { FamilyView } from '../../../../../shared/family.ts';
import { longDate } from '../../../i18n/index.ts';
import { createElement, icon } from '../../dom.ts';
import { describeLine } from '../../family/news.ts';

export function createChroniclePage({ chronicle }: FamilyView): HTMLElement[] {
  const days = new Map<string, HTMLElement[]>();
  for (const line of chronicle) {
    const described = describeLine(line);
    if (!described) continue;
    const day = longDate(new Date(line.at * 1000));
    const row = createElement(
      'li',
      `k-${line.k}`,
      {},
      icon(described.icon),
      createElement('span', '', {}, described.text),
    );
    const rows = days.get(day);
    if (rows) rows.push(row);
    else days.set(day, [row]);
  }
  return [...days].map(([day, rows]) =>
    createElement('section', 'fam-day', {}, createElement('h3', '', {}, day), createElement('ul', '', {}, ...rows)),
  );
}
