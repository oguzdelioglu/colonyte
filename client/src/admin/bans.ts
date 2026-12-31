// The bans in force.
import type { Ban } from '../../../shared/admin.ts';
import { dateAndTime } from '../i18n/index.ts';
import { createElement } from '../ui/dom.ts';
import { createCard, createSureButton } from './card.ts';
import { text } from './texts.ts';

export class BanList {
  readonly root: HTMLElement;
  private readonly list = createElement('ul', 'entries');
  private readonly onLift: (id: number) => void;

  constructor(onLift: (id: number) => void) {
    this.onLift = onLift;
    this.root = createCard('c-bans', text('bans.title'), this.list);
  }

  update(bans: Ban[]) {
    const rows = bans.map((ban) => {
      const end = ban.until ? text('bans.until', { time: dateAndTime(new Date(ban.until)) }) : text('bans.forGood');
      const what = [ban.hasPlayer && text('bans.player'), ban.hasNetwork && text('bans.network')].filter(Boolean);
      return createElement(
        'li',
        '',
        {},
        createElement(
          'div',
          '',
          {},
          createElement('b', '', {}, ban.name || text('bans.nobody')),
          createElement('small', '', {}, `${what.join(' + ')} · ${end}`),
          ban.reason ? createElement('small', '', {}, ban.reason) : null,
        ),
        createSureButton(text('bans.lift'), text('bans.liftSure'), () => this.onLift(ban.id)),
      );
    });
    this.list.replaceChildren(...(rows.length ? rows : [createElement('li', 'empty', {}, text('bans.empty'))]));
  }
}
