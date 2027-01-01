// Where the players of the last month came from: every platform with its players, the share that was new and the time they
// have played. A press shows only its players in the list of all players.
import type { AdminSource } from '../../../shared/admin.ts';
import { VISIT_DAYS } from '../../../shared/retention.ts';
import { amount } from '../i18n/index.ts';
import { createElement, setVisible } from '../ui/dom.ts';
import { sourceName, sourceTile } from './brands.ts';
import { createCard } from './card.ts';
import { pageName } from './person.ts';
import { duration, text } from './texts.ts';

export class SourceList {
  readonly root: HTMLElement;
  private readonly list = createElement('ul', 'sources');
  private readonly empty = createElement('p', 'empty', {}, text('source.empty'));
  private readonly onChoose: (source: string) => void;
  private shown = '';

  constructor(onChoose: (source: string) => void) {
    this.onChoose = onChoose;
    this.root = createCard('c-sources', text('source.title'), this.list, this.empty, note());
  }

  update(sources: AdminSource[], chosen: string) {
    const now = JSON.stringify([sources, chosen]);
    if (now === this.shown) return;
    this.shown = now;
    const most = Math.max(1, ...sources.map(({ players }) => players));
    this.list.replaceChildren(...sources.map((source) => this.createRow(source, most, source.source === chosen)));
    setVisible(this.empty, !sources.length);
  }

  private createRow({ source, players, visits, firsts, seconds, pages }: AdminSource, most: number, isChosen: boolean) {
    const facts = [
      firsts ? text('source.firsts', { n: firsts }) : '',
      text('detail.visitCount', { n: visits }),
      text('source.average', { time: duration(seconds / players) }),
    ];
    const about = createElement(
      'div',
      '',
      {},
      createElement('b', '', {}, sourceName(source)),
      createElement('small', '', {}, facts.filter(Boolean).join(' · ')),
      createElement('i', '', { style: `--v:${players / most}` }),
      ...pages
        // the start page of a known platform tells nothing new
        .filter(({ address }) => source === 'web' || pageName(address).includes('/'))
        .map(({ address, players: n }) => `${pageName(address)} (${amount(n)})`)
        .map((page) => createElement('small', 'page', {}, page)),
    );
    const button = createElement(
      'button',
      '',
      { type: 'button', 'aria-pressed': String(isChosen), onclick: () => this.onChoose(source) },
      sourceTile(source),
      about,
      createElement('span', 'n', {}, amount(players)),
    );
    return createElement('li', '', {}, button);
  }
}

const note = () => createElement('small', '', {}, text('source.note', { days: VISIT_DAYS }));
