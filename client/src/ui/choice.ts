// Cards to choose from: the next task after one is done, a new ability after a new level. The game goes on meanwhile.
// Keys 1 to 3, the cross of a gamepad or a touch choose. An offer of tasks closes when its time is up, a choice of
// abilities waits. On touch screens the cards cover much of the picture, and on a gamepad they take three buttons: they
// fold up after a while and in danger, and a touch or a press opens them again. On small screens they are a small button
// from the beginning, and open as a window over the game.
import { completedBy } from '../../../shared/synergy.ts';
import { jobName, NO_LESSON, onLanguageChange, t, taskText } from '../i18n/index.ts';
import {
  CELL,
  createElement,
  type IconName,
  icon,
  keycap,
  setText,
  setVisible,
  svg,
  usesKeys,
  usesPhone,
} from './dom.ts';
import { DUTY_ICON } from './hud/symbols.ts';
import { PERK_LOOKS, SYNERGY_LOOKS } from './perks.ts';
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
  /** What it opens together with an ability the player already has. */
  pair?: string;
  /** Markup at the end of the card. */
  tail: string;
  isCurrent: boolean;
}
const DEFAULT_OFFER_SECONDS = 16;
/** Names of the key caps of the cards. */
const CARD_CAPS = ['choice1', 'choice2', 'choice3'] as const;
/** Abilities fold up after this time. */
const SECONDS_UNTIL_FOLD = 9;
/** Cards that have only just appeared are not chosen with a gamepad: the press was meant for something else. */
const SECONDS_UNTIL_PRESS = 0.35;
/** The card in the middle. Its button also opens folded cards. */
const MIDDLE = 1;

/** The key of a card, or the one that opens the folded cards. */
function createCap(name: string | undefined) {
  const cap = createElement('span', 'ck');
  cap.innerHTML = name ? keycap(name) : '';
  return cap;
}

export class Choice {
  root = createElement('section', 'choice', { 'aria-live': 'polite' });
  private readonly heading = createElement('h3');
  private readonly note = createElement('small');
  /** The button that opens the folded cards. */
  private readonly unfoldCap = createElement('span', 'ck on-pad');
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
  /** Only the heading is visible. */
  private isFolded = false;
  private openSeconds = 0;
  /** On phones: the player has just chosen one of several abilities, so the next cards open by themselves. */
  private goesOn = false;
  /** The abilities the player already has. */
  ownPerks: () => string[] = () => [];
  isHornet: () => boolean = () => false;
  onTake: (i: number) => void = () => {};
  onPick: (k: string) => void = () => {};
  /** The choice of a task has closed. same: the player stays with the current one. */
  onShut: (same: boolean) => void = () => {};
  onOpen: (kind: 'offer' | 'perk') => void = () => {};

  constructor() {
    const head = createElement(
      'button',
      'ch',
      { type: 'button', tabindex: -1, onclick: () => this.setFolded(!this.isFolded) },
      this.heading,
      this.note,
      icon('fold'),
      this.unfoldCap,
    );
    this.root.append(head, this.timeBar, this.cards);
    this.root.addEventListener('click', (event) => {
      // on phones the area around the cards belongs to the window
      if (event.target === this.root) this.fold();
    });
    setVisible(this.root, false);
    onLanguageChange(() => this.draw());
  }

  /** What is being chosen, or ''. */
  get open() {
    return this.mode;
  }

  /** Whether the cards themselves are on the screen. */
  get isSpread(): boolean {
    return !!this.mode && !this.isFolded;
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

  /** A direction of the gamepad chooses a card, or opens the folded ones. Returns whether it was for the cards. */
  steer(index: number): boolean {
    const count = this.mode === 'offer' ? this.offers.length : this.perks.length;
    if (!this.mode || index >= count) return false;
    if (this.isFolded) {
      if (index !== MIDDLE) return false;
      this.setFolded(false);
      return true;
    }
    if (this.openSeconds > SECONDS_UNTIL_PRESS) this.take(index);
    return true;
  }

  /** Makes room in a moment of danger. With a keyboard the cards are in nobody's way. */
  fold() {
    if (this.mode && !usesKeys()) this.setFolded(true);
  }

  private setFolded(isFolded: boolean) {
    if (!isFolded) this.openSeconds = 0;
    if (isFolded === this.isFolded) return;
    this.isFolded = isFolded;
    this.root.classList.toggle('folded', isFolded);
    this.drawHeading();
  }

  update(dt: number) {
    this.openSeconds += dt;
    // a phone shows the cards only when the player wants to see them
    if (this.mode === 'perk' && !usesPhone() && this.openSeconds > SECONDS_UNTIL_FOLD) this.fold();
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
    this.goesOn = this.perksToChoose > 1;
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
    if (next) {
      this.setFolded(usesPhone() && !(this.goesOn && next === 'perk'));
      this.goesOn = false;
    }
    this.draw();
    if (next && (next !== previous || isNew)) this.onOpen(next);
  }

  private draw() {
    setVisible(this.root, !!this.mode);
    this.unfoldCap.innerHTML = keycap(CARD_CAPS[MIDDLE]);
    this.root.className = `choice ${this.mode}${this.isFolded ? ' folded' : ''}`;
    setVisible(this.timeBar, this.mode === 'offer');
    this.drawHeading();
    if (this.mode === 'offer') this.drawOffers();
    else if (this.mode === 'perk') this.drawPerks();
    else this.cards.replaceChildren();
  }

  /** The button of a phone says what a touch does, and how many cards wait. */
  private drawHeading() {
    const isButton = usesPhone() && this.isFolded;
    if (this.mode === 'offer') {
      setText(this.heading, t(isButton ? 'play.pickTask' : 'play.chooseTask'));
      setText(this.note, isButton ? String(this.offers.length) : '');
    } else if (this.mode === 'perk') {
      setText(this.heading, t(isButton ? 'play.pickAbility' : 'play.chooseAbility'));
      const choices = this.perksToChoose;
      if (isButton) setText(this.note, choices > 1 ? String(choices) : '');
      else setText(this.note, choices > 1 ? t('play.choicesLeft', { n: choices }) : '');
    }
  }

  private drawOffers() {
    this.cards.replaceChildren(
      ...this.offers.map((offer, index) => {
        const isCurrent = index === this.currentOffer;
        const notes = [
          isCurrent ? t('play.chooseTaskCurrent') : '',
          t('play.rewardEnergy', { n: offer.e }),
          offer.xp ? `+${offer.xp} ${jobName(offer.job, this.isHornet())}` : '',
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
    this.cards.replaceChildren(
      ...this.perks.map((key, index) => {
        const perk = PERK_LOOKS[key] ?? PERK_LOOKS.wings!;
        const pairs = completedBy(this.ownPerks(), key).map((name) => SYNERGY_LOOKS[name]);
        return this.createCard(index, {
          icon: perk.icon,
          title: t(perk.name),
          note: t(perk.note),
          pair: pairs.map(({ name, note }) => `${t(name)}: ${t(note)}`).join(' · '),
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
        content.pair ? createElement('span', 'duo', {}, icon('link'), content.pair) : null,
      ),
      tail,
      createCap(CARD_CAPS[index]),
    );
  }
}
