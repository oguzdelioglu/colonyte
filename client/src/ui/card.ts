// The screen after a life: the life card to share or save, and the choice of what the next life inherits.
import { TRAITS } from '../../../shared/constants.ts';
import { isUsefulFor } from '../../../shared/perks.ts';
import type { RecordLine, RecordName } from '../../../shared/records.ts';
import type { Card, Session } from '../game/session.ts';
import { causeOfDeath, type MessageKey, shortAmount, t } from '../i18n/index.ts';
import type { Backdrop } from './backdrop.ts';
import { createElement, type IconName, icon, keycap, usesCompact, usesTouch } from './dom.ts';
import { CARD_HEIGHT, CARD_WIDTH, drawCard } from './life-card.ts';
import { deviceSheet } from './panels/device-sheets.ts';
import { PERK_LOOKS } from './perks.ts';

export { drawCard } from './life-card.ts';

const BEE = 0;
const HORNET = 1;
/** The browser needs the address of the file for a moment after the click. */
const DOWNLOAD_MS = 4000;
/** Longer lists of abilities stand in two columns. */
const MAX_IN_ONE_COLUMN = 5;
/** The key for the next life. It works after a moment, because the player may still be pressing keys of the game. */
const REBIRTH_KEY = 'Enter';
const KEY_DELAY_MS = 900;

const RECORD_TEXTS: Record<RecordName, MessageKey> = {
  age: 'records.age',
  duty: 'records.duty',
  flowers: 'records.flowers',
  feed: 'records.feed',
  prey: 'records.prey',
  hunt: 'records.hunt',
};

/** One result against the record: beaten, reached or missed by so much. */
function createRecordLine({ k, v, best }: RecordLine): HTMLElement {
  const result = (n: number) => t(RECORD_TEXTS[k], { n: shortAmount(n, 1) });
  const line = (className: string, symbol: IconName, text: string, note = '') =>
    createElement('li', className, {}, icon(symbol), createElement('b', '', {}, text), note ? ` ${note}` : null);
  if (!best) return line('new', 'star', t('records.first', { result: result(v) }));
  const before = t('records.before', { best: shortAmount(best, 1) });
  if (v > best) return line('new', 'star', t('records.broken', { result: result(v) }), before);
  if (v === best) return line('new', 'star', t('records.equal', { result: result(v) }));
  return line(
    '',
    'flag',
    t('records.missed', { difference: result(best - v) }),
    t('records.best', { best: shortAmount(best, 1) }),
  );
}

const fileName = (name: string) => `colonyte-${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}.png`;

const toPng = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'));

async function download(canvas: HTMLCanvasElement, name: string) {
  const url = URL.createObjectURL(await toPng(canvas));
  createElement('a', '', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_MS);
}

/** The abilities this bee has chosen, which exist in the interface. */
const ownPerks = (life: Card) => [...new Set(life.perks ?? [])].filter((perk) => PERK_LOOKS[perk]);

export interface CardOptions {
  /** The life has ended while the player was away. */
  isMissed?: boolean;
  /** Offers a code that keeps the account. */
  offersCode?: boolean;
}

export class EndScreen {
  private root: HTMLElement | null = null;
  private readonly backdrop: Backdrop;
  private readonly session: Session;
  /** Ability the next life inherits. */
  private inherited = '';
  onUi: () => void = () => {};
  /** Begins the next life with a key; null while there is no choice of it. */
  private goOn: (() => void) | null = null;
  private keysFrom = 0;

  constructor(back: Backdrop, session: Session) {
    this.backdrop = back;
    this.session = session;
    document.addEventListener('keydown', (event) => this.pressKey(event));
  }

  private pressKey(event: KeyboardEvent) {
    if (event.key !== REBIRTH_KEY || event.repeat || !this.root || !this.goOn) return;
    if (performance.now() < this.keysFrom) return;
    // the other buttons keep the key for themselves
    const focused = document.activeElement?.closest('button');
    if (focused && this.root.contains(focused) && !focused.matches('.trait, .go')) return;
    event.preventDefault();
    this.goOn();
  }

  get open() {
    return this.root !== null;
  }

  async show(life: Card, options: CardOptions = {}) {
    await document.fonts.load('700 40px Rubik').catch(() => {});
    this.hide();
    const picture = drawCard(this.backdrop.photo(life.kind, CARD_WIDTH, CARD_HEIGHT), life);
    picture.className = 'photo';
    picture.setAttribute('role', 'img');
    picture.setAttribute('aria-label', `${life.name}: ${causeOfDeath(life.cause)}`);
    const side = this.createRebirthSide(life, options);
    const pictureButtons = this.createPictureButtons(picture, life);
    // On small screens the buttons lie on the picture, so that the way to the next life needs no scrolling.
    const isOnPicture = usesCompact();
    this.root = createElement(
      'div',
      'finale',
      { role: 'dialog', 'aria-label': t('lifeCard.title') },
      createElement('div', 'shot', {}, picture, isOnPicture ? pictureButtons : null),
      createElement('div', 'side2', {}, ...side, isOnPicture ? null : pictureButtons),
    );
    document.body.append(this.root);
    this.keysFrom = performance.now() + KEY_DELAY_MS;
  }

  hide() {
    this.root?.remove();
    this.root = null;
    this.goOn = null;
  }

  private createPictureButtons(picture: HTMLCanvasElement, life: Card): HTMLElement {
    const canShare = usesTouch() && typeof navigator.share === 'function';
    const share = () => this.share(picture, life);
    const save = () => this.save(picture, life);
    return createElement(
      'div',
      'row',
      {},
      canShare ? this.createPictureButton('btn', 'share', 'pause.share', share) : null,
      this.createPictureButton(canShare ? 'btn brief' : 'btn', 'save', 'lifeCard.saveImage', save),
    );
  }

  private createPictureButton(className: string, symbol: IconName, label: MessageKey, onclick: () => void) {
    return createElement(
      'button',
      className,
      { type: 'button', 'aria-label': t(label), onclick },
      icon(symbol),
      createElement('span', '', {}, t(label)),
    );
  }

  private async save(picture: HTMLCanvasElement, life: Card) {
    this.onUi();
    await download(picture, fileName(life.name));
  }

  private async share(picture: HTMLCanvasElement, life: Card) {
    this.onUi();
    const file = new File([await toPng(picture)], fileName(life.name), { type: 'image/png' });
    const days = Math.max(1, Math.floor(life.age));
    const data = {
      files: [file],
      text: `${t('lifeCard.shareText', { name: life.name, n: days })} ${this.session.invite}`,
    };
    if (!navigator.canShare?.(data)) {
      void this.save(picture, life);
      return;
    }
    try {
      await navigator.share(data);
    } catch {
      // The player closed the menu.
    }
  }

  private createRebirthSide(life: Card, { isMissed, offersCode }: CardOptions): HTMLElement[] {
    const isHornet = life.kind === HORNET;
    const own = ownPerks(life);
    const beBornAs = (kind: number) => {
      this.onUi();
      this.session.reborn(this.inherited, kind);
    };
    this.goOn = () => beBornAs(life.kind);
    const rebirth = createElement(
      'button',
      'btn go',
      { type: 'button', onclick: () => beBornAs(life.kind) },
      t(isHornet ? 'menu.playHornet' : 'lifeCard.bornAgain'),
    );
    rebirth.insertAdjacentHTML('beforeend', keycap('continue'));
    const records = life.rec ?? [];
    const news = isMissed && t(isHornet ? 'lifeCard.hornetDiedAway' : 'lifeCard.diedAway');
    return [
      ...(news ? [createElement('p', 'news', {}, icon('moon'), news)] : []),
      ...(records.length ? [createElement('ul', 'records', {}, ...records.map(createRecordLine))] : []),
      createElement('h2', '', {}, t('lifeCard.inherit')),
      createElement('p', 'hint', {}, t(own.length ? 'lifeCard.inheritAbility' : 'lifeCard.inheritTrait')),
      ...this.createInheritance(own, life.kind),
      createElement(
        'div',
        'end',
        {},
        rebirth,
        createElement(
          'div',
          'links',
          {},
          createElement(
            'button',
            'link',
            { type: 'button', onclick: () => beBornAs(isHornet ? BEE : HORNET) },
            t(isHornet ? 'menu.bee' : 'lifeCard.asHornet'),
          ),
          offersCode ? this.createCodeOffer() : null,
        ),
      ),
    ];
  }

  private createCodeOffer(): HTMLElement {
    const onclick = () => {
      this.onUi();
      deviceSheet(this.session, () => this.onUi());
    };
    return createElement('button', 'link keep', { type: 'button', onclick }, icon('key'), t('account.offer'));
  }

  /**
   * The abilities to choose from: first those of this life, then the ones every bee can have. Small screens show only
   * their names, and what the chosen one does in a line below.
   */
  private createInheritance(own: string[], kind: number): HTMLElement[] {
    const choices = [...own, ...TRAITS.filter((trait) => !own.includes(trait) && isUsefulFor(trait, kind))];
    this.inherited = choices[0]!;
    const note = createElement('p', 'chosen', { 'aria-hidden': 'true' }, t(PERK_LOOKS[choices[0]!]!.note));
    const buttons = choices.map((key, index) => {
      const perk = PERK_LOOKS[key]!;
      const choose = () => {
        this.onUi();
        this.inherited = key;
        note.textContent = t(perk.note);
        for (const button of buttons) button.setAttribute('aria-checked', String(button === buttons[index]));
      };
      return createElement(
        'button',
        `trait${own.includes(key) ? ' own' : ''}`,
        { type: 'button', role: 'radio', 'aria-checked': String(index === 0), onclick: choose },
        icon(perk.icon),
        createElement('b', '', {}, t(perk.name)),
        createElement('span', '', {}, t(perk.note)),
      );
    });
    const group = createElement(
      'div',
      `traits${choices.length > MAX_IN_ONE_COLUMN ? ' many' : ''}`,
      { role: 'radiogroup', 'aria-label': t('lifeCard.inherit') },
      ...buttons,
    );
    return [group, note];
  }
}
