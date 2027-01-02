// The large numbers at the top, and how the server is doing.
import type { AdminState, HistorySample } from '../../../shared/admin.ts';
import { Kind } from '../../../shared/constants.ts';
import { MAILS_PER_DAY } from '../../../shared/login.ts';
import { amount, kilograms, t } from '../i18n/index.ts';
import { createElement, setText } from '../ui/dom.ts';
import { SEASONS } from '../ui/seasons.ts';
import { createCard } from './card.ts';
import type { Company } from './company.ts';
import { duration, text } from './texts.ts';

const TILES = ['players', 'together', 'reports', 'visitors', 'bots', 'peak', 'accounts'] as const;
type Tile = (typeof TILES)[number];

export class Tiles {
  readonly root = createElement('section', 'tiles');
  private readonly values = new Map<Tile, HTMLElement>();
  private readonly notes = new Map<Tile, HTMLElement>();
  private peak = 0;

  constructor() {
    for (const name of TILES) {
      const value = createElement('b', '', {}, '–');
      const note = createElement('small');
      this.values.set(name, value);
      this.notes.set(name, note);
      this.root.append(
        createElement('div', `tile t-${name}`, {}, createElement('span', '', {}, text(`top.${name}`)), value, note),
      );
    }
  }

  /** How many reports wait. */
  showReports(count: number) {
    this.show('reports', count, text(count ? 'top.reportsNote' : 'reports.empty'));
    this.root.querySelector('.t-reports')!.classList.toggle('waiting', count > 0);
  }

  showHistory(samples: HistorySample[]) {
    this.peak = samples.reduce((most, [, players]) => Math.max(most, players), 0);
  }

  /** Returns the number of players. */
  update({ people, bots, server }: AdminState, company: Company): number {
    const inGame = people.filter(({ state }) => state !== 'menu');
    const hornets = inGame.filter(({ kind }) => kind === Kind.hornet).length;
    this.peak = Math.max(this.peak, inGame.length);
    this.show('players', inGame.length, text('top.playersNote', { bees: inGame.length - hornets, hornets }));
    const { couples, parties } = company;
    const together = people.filter((person) => !company.fits(person, 'alone')).length;
    const note = `${text('top.couples', { n: couples })}, ${text('top.parties', { n: parties.length })}`;
    this.show('together', together, note);
    this.show('visitors', people.length - inGame.length, text('top.visitorsNote'));
    this.show('bots', bots.bees + bots.hornets, text('top.botsNote', { bees: bots.bees, hornets: bots.hornets }));
    this.show('peak', this.peak, text('top.peakNote'));
    const { signedIn } = server;
    this.show('accounts', server.accounts, text(signedIn ? 'top.signedIn' : 'top.accountsNote', { n: signedIn }));
    return inGame.length;
  }

  private show(name: Tile, value: number, note: string) {
    setText(this.values.get(name)!, amount(value));
    setText(this.notes.get(name)!, note);
  }
}

const FACTS = ['tick', 'memory', 'uptime', 'world', 'room', 'mails'] as const;

export class ServerFacts {
  readonly root: HTMLElement;
  private readonly values = new Map<string, HTMLElement>();

  constructor() {
    const list = createElement('dl', 'facts');
    for (const name of FACTS) {
      const value = createElement('dd');
      this.values.set(name, value);
      const label = createElement('dt', '', {}, text(`server.${name}`));
      if (name === 'tick') label.append(createElement('small', '', {}, text('server.tickNote')));
      list.append(createElement('div', '', {}, label, value));
    }
    this.root = createCard('c-server', text('server.title'), list);
  }

  update({ server }: AdminState) {
    const show = (name: (typeof FACTS)[number], value: string) => setText(this.values.get(name)!, value);
    show('tick', `${amount(server.tickAverage, 1)} / ${amount(server.tickSlow, 1)} ms`);
    show('memory', `${amount(server.memory)} MB`);
    show('uptime', duration(server.uptime));
    show(
      'world',
      `${t(SEASONS[Math.floor(server.season) % SEASONS.length]!)} · ${t('status.honey')} ${kilograms(server.honey)} kg`,
    );
    show('room', text('server.roomValue', { n: server.room }));
    const { mails } = server;
    show('mails', mails === null ? text('server.mailsOff') : `${amount(mails)} / ${amount(MAILS_PER_DAY)}`);
  }
}
