// What happens, newest first: who comes, joins, dies and leaves.
import type { JournalEntry } from '../../../shared/admin.ts';
import { causeOfDeath } from '../i18n/index.ts';
import { createElement, type IconName, icon, setVisible } from '../ui/dom.ts';
import { sourceTile } from './brands.ts';
import { createCard } from './card.ts';
import { originText } from './person.ts';
import { clock, text } from './texts.ts';

const MAX_SHOWN = 120;
const ICONS: Record<JournalEntry['what'], IconName> = {
  visit: 'eye',
  join: 'wing',
  leave: 'exit',
  gone: 'exit',
  death: 'skull',
  refused: 'block',
  kick: 'exit',
  ban: 'block',
  unban: 'check',
  mute: 'block',
  unmute: 'check',
  login: 'key',
  erased: 'trash',
  messageReported: 'flag',
  nameReported: 'flag',
  familyFounded: 'seal',
  familyReported: 'flag',
  familyRenamed: 'seal',
  familyDissolved: 'seal',
};

function sentence({ what, name, note }: JournalEntry): string {
  const values = { name: name || text('journal.somebody'), cause: causeOfDeath(note), why: note };
  if (what === 'join' && note) return text(note === 'new' ? 'journal.joinNew' : 'journal.joinBack', values);
  return text(`journal.${what}`, values);
}

export class JournalList {
  readonly root: HTMLElement;
  private readonly list = createElement('ol', 'journal', { tabindex: 0, 'aria-label': text('journal.title') });
  private readonly onOpen: (key: string) => void;
  private readonly empty = createElement('p', 'empty', {}, text('journal.empty'));

  constructor(onOpen: (key: string) => void) {
    this.onOpen = onOpen;
    this.root = createCard('c-journal', text('journal.title'), this.list, this.empty);
  }

  /** Oldest first. */
  replace(entries: JournalEntry[]) {
    this.list.replaceChildren();
    for (const entry of entries.slice(-MAX_SHOWN)) this.add(entry, false);
  }

  add(entry: JournalEntry, isNew = true) {
    const { key, ip, source } = entry;
    const origin = [originText(entry), ip].filter(Boolean).join(' · ');
    const open = { type: 'button', onclick: () => this.onOpen(key) };
    const row = createElement(
      'li',
      isNew ? 'fresh' : '',
      { 'data-what': entry.what },
      icon(ICONS[entry.what]),
      createElement(
        'div',
        '',
        {},
        key ? createElement('button', 'link', open, sentence(entry)) : createElement('span', '', {}, sentence(entry)),
        createElement('small', 'from', {}, ip ? sourceTile(source) : null, createElement('span', '', {}, origin)),
      ),
      createElement('time', '', {}, clock(entry.at)),
    );
    this.list.prepend(row);
    while (this.list.children.length > MAX_SHOWN) this.list.lastElementChild!.remove();
    setVisible(this.empty, false);
  }
}
