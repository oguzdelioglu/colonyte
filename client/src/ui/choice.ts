// Cards to choose from: the next task after one is done, a new ability after a new level. The game goes on meanwhile.
// Keys 1 to 3 or a touch choose. An offer of tasks closes when its time is up, a choice of abilities waits.
import { jobName, NO_LESSON, onLanguageChange, t, taskText } from '../i18n/index.ts';
import { CELL, createElement, type IconName, setText, setVisible, svg, usesTouch } from './dom.ts';
import { DUTY_ICON } from './hud/symbols.ts';
import { PERK_LOOKS } from './perks.ts';
import { pips } from './risk.ts';

export { PERK_LOOKS, perkRow } from './perks.ts';
export { pips } from './risk.ts';

/** A task on offer, as the server sends it. */
export interface Offer {
  /** Name of the task. */
  k: string;
  goal: number;
  job: string;
  zone?: number;
  risk?: 1 | 2 | 3;
  /** Skill points. */
  xp: number;
  /** Energy. */
  e: number;
}

type Mode = '' | 'offer' | 'perk';
interface CardContent {
  icon: IconName;
  title: string;
  note: string;
  /** Markup at the end of the card. */
  tail: string;
  isCurrent: boolean;
}
const DEFAULT_OFFER_SECONDS = 16;

export class Choice {
  root = createElement('section', 'choice', { 'aria-live': 'polite' });
  private readonly heading = createElement('h3');
  private readonly note = createElement('small');
  /** Time left for an offer. */
  private readonly timeBar = createElement('div', 'bar', {}, createElement('i'));
  private readonly cards = createElement('div', 'cl');
  private offers: Offer[] = [];
  /** Index of the task the player already has, or -1. */
  private currentOffer = -1;
  private secondsLeft = 0;
  private totalSeconds = DEFAULT_OFFER_SECONDS;
  private perks: string[] = [];
  /** How many abilities the player may still choose. */
  private perksToChoose = 0;
  private mode: Mode = '';
  onTake: (i: number) => void = () => {};
  onPick: (k: string) => void = () => {};
  /** The choice of a task has closed. same: the player stays with the current one. */
  onShut: (same: boolean) => void = () => {};
  onOpen: (kind: 'offer' | 'perk') => void = () => {};

  constructor() {
    this.root.append(createElement('div', 'ch', {}, this.heading, this.note), this.timeBar, this.cards);
    setVisible(this.root, false);
    onLanguageChange(() => this.draw());
  }

  /** What is being chosen, or ''. */
  get open() {
    return this.mode;
  }

  offer(offers: Offer[], current: number, seconds: number) {
    this.offers = offers;
    this.currentOffer = current;
    this.secondsLeft = seconds;
    this.totalSeconds = seconds;
    this.openNext(true);
  }

  perk(perks: string[], count: number) {
    this.perks = perks;
    this.perksToChoose = count;
    this.openNext();
  }

  /** The server has registered the choice of an ability. */
  picked() {
    this.perks = [];
    this.perksToChoose = 0;
    this.openNext();
  }

  clear() {
    this.offers = [];
    this.perks = [];
    this.secondsLeft = 0;
    this.mode = '';
    setVisible(this.root, false);
  }

  /** The task changed or ended by itself: the old offer goes away. */
  drop() {
    if (!this.offers.length) return;
    this.offers = [];
    this.openNext();
  }

  /** Chooses a card by its position, with a key or a touch. */
  take(index: number): boolean {
    if (this.mode === 'offer') return this.takeOffer(index);
    if (this.mode === 'perk') return this.takePerk(index);
    return false;
  }

  update(dt: number) {
    if (this.mode !== 'offer') return;
    this.secondsLeft -= dt;
    this.timeBar.style.setProperty('--v', Math.max(0, this.secondsLeft / this.totalSeconds).toFixed(3));
    if (this.secondsLeft <= 0) {
      this.offers = [];
      this.openNext();
      this.onShut(true);
    }
  }

  private takeOffer(index: number): boolean {
    if (index >= this.offers.length) return false;
    const isSame = index === this.currentOffer;
    this.offers = [];
    if (!isSame) this.onTake(index);
    this.openNext();
    this.onShut(isSame);
    return true;
  }

  private takePerk(index: number): boolean {
    const perk = this.perks[index];
    if (!perk) return false;
    this.perks = [];
    this.onPick(perk);
    this.openNext();
    return true;
  }

  private nextMode(): Mode {
    if (this.offers.length) return 'offer';
    return this.perks.length ? 'perk' : '';
  }

  /** Shows what is waiting: tasks first, then abilities. */
  private openNext(isNew = false) {
    const next = this.nextMode();
    const previous = this.mode;
    if (next === previous && !isNew && next !== 'perk') return;
    this.mode = next;
    this.draw();
    if (next && (next !== previous || isNew)) this.onOpen(next);
  }

  private draw() {
    setVisible(this.root, !!this.mode);
    this.root.className = `choice ${this.mode}`;
    setVisible(this.timeBar, this.mode === 'offer');
    if (this.mode === 'offer') this.drawOffers();
    else if (this.mode === 'perk') this.drawPerks();
    else this.cards.replaceChildren();
  }

  private drawOffers() {
    setText(this.heading, t('play.chooseTask'));
    setText(this.note, '');
    this.cards.replaceChildren(
      ...this.offers.map((offer, index) => {
        const isCurrent = index === this.currentOffer;
        const notes = [
          isCurrent ? t('play.chooseTaskCurrent') : '',
          t('play.rewardEnergy', { n: offer.e }),
          offer.xp ? `+${offer.xp} ${jobName(offer.job)}` : '',
        ];
        return this.createCard(index, {
          icon: DUTY_ICON[offer.k] ?? 'come',
          title: taskText(offer.k, NO_LESSON, offer.zone).title,
          note: notes.filter(Boolean).join(' · '),
          tail: pips(offer.risk ?? 1),
          isCurrent,
        });
      }),
    );
  }

  private drawPerks() {
    setText(this.heading, t('play.chooseAbility'));
    setText(this.note, this.perksToChoose > 1 ? t('play.choicesLeft', { n: this.perksToChoose }) : '');
    this.cards.replaceChildren(
      ...this.perks.map((key, index) => {
        const perk = PERK_LOOKS[key] ?? PERK_LOOKS.wings!;
        return this.createCard(index, {
          icon: perk.icon,
          title: t(perk.name),
          note: t(perk.note),
          tail: '',
          isCurrent: false,
        });
      }),
    );
  }

  private createCard(index: number, content: CardContent) {
    const symbol = createElement('div', 'di');
    symbol.innerHTML = `${CELL}${svg(content.icon)}`;
    const tail = createElement('div', 'ce');
    tail.innerHTML = content.tail;
    return createElement(
      'button',
      `cc${content.isCurrent ? ' on' : ''}`,
      { type: 'button', tabindex: -1, onclick: () => this.take(index) },
      symbol,
      createElement(
        'div',
        'cb',
        {},
        createElement('b', '', {}, content.title),
        createElement('span', '', {}, content.note),
      ),
      tail,
      usesTouch() ? null : createElement('kbd', '', {}, String(index + 1)),
    );
  }
}
