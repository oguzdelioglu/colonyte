// The screen after a life: the life card to share or save, and the choice of what the next life inherits.
import { TRAITS } from '../../../shared/constants.ts';
import type { Card, Session } from '../game/session.ts';
import { causeOfDeath, t } from '../i18n/index.ts';
import type { Backdrop } from './backdrop.ts';
import { createElement, icon, usesTouch } from './dom.ts';
import { CARD_HEIGHT, CARD_WIDTH, drawCard } from './life-card.ts';
import { PERK_LOOKS } from './perks.ts';

export { drawCard } from './life-card.ts';

const BEE = 0;
const HORNET = 1;
/** The browser needs the address of the file for a moment after the click. */
const DOWNLOAD_MS = 4000;
/** Longer lists of abilities stand in two columns. */
const MAX_IN_ONE_COLUMN = 5;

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

export class EndScreen {
  private root: HTMLElement | null = null;
  private readonly backdrop: Backdrop;
  private readonly session: Session;
  /** Ability the next life inherits. */
  private inherited = '';
  onUi: () => void = () => {};

  constructor(back: Backdrop, session: Session) {
    this.backdrop = back;
    this.session = session;
  }

  get open() {
    return this.root !== null;
  }

  /** missed: the bee died while the player was away. The next life has begun already, so only the card is shown. */
  async show(life: Card, missed = false, done: () => void = () => {}) {
    await document.fonts.load('700 40px Rubik').catch(() => {});
    this.hide();
    const picture = drawCard(this.backdrop.photo(life.kind, CARD_WIDTH, CARD_HEIGHT), life);
    picture.className = 'photo';
    picture.setAttribute('role', 'img');
    picture.setAttribute('aria-label', `${life.name}: ${causeOfDeath(life.cause)}`);
    const pictureButtons = this.createPictureButtons(picture, life);
    const side = missed
      ? this.createMissedSide(life, pictureButtons, done)
      : this.createRebirthSide(life, pictureButtons);
    this.root = createElement(
      'div',
      'finale',
      { role: 'dialog', 'aria-label': t('lifeCard.title') },
      picture,
      createElement('div', 'side2', {}, ...side),
    );
    document.body.append(this.root);
  }

  hide() {
    this.root?.remove();
    this.root = null;
  }

  private createPictureButtons(picture: HTMLCanvasElement, life: Card): HTMLElement {
    const canShare = usesTouch() && typeof navigator.share === 'function';
    const share = () => this.share(picture, life);
    const save = () => this.save(picture, life);
    return createElement(
      'div',
      'row',
      {},
      canShare
        ? createElement('button', 'btn', { type: 'button', onclick: share }, icon('share'), t('pause.share'))
        : null,
      createElement('button', 'btn', { type: 'button', onclick: save }, icon('save'), t('lifeCard.saveImage')),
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

  private createMissedSide(life: Card, pictureButtons: HTMLElement, done: () => void): HTMLElement[] {
    const goOn = () => {
      this.onUi();
      this.hide();
      done();
    };
    return [
      createElement('h2', '', {}, t('notices.diedAway')),
      createElement('p', '', {}, causeOfDeath(life.cause)),
      pictureButtons,
      createElement('button', 'btn go', { type: 'button', onclick: goOn }, t('lifeCard.continue')),
    ];
  }

  private createRebirthSide(life: Card, pictureButtons: HTMLElement): HTMLElement[] {
    const isHornet = life.kind === HORNET;
    const own = ownPerks(life);
    const beBornAs = (kind: number) => {
      this.onUi();
      this.session.reborn(this.inherited, kind);
    };
    return [
      createElement('h2', '', {}, t('lifeCard.inherit')),
      createElement('p', '', {}, t(own.length ? 'lifeCard.inheritAbility' : 'lifeCard.inheritTrait')),
      this.createInheritance(own),
      createElement(
        'button',
        'btn go',
        { type: 'button', onclick: () => beBornAs(life.kind) },
        t(isHornet ? 'menu.playHornet' : 'lifeCard.bornAgain'),
      ),
      pictureButtons,
      createElement(
        'button',
        'link',
        { type: 'button', onclick: () => beBornAs(isHornet ? BEE : HORNET) },
        t(isHornet ? 'menu.bee' : 'lifeCard.asHornet'),
      ),
    ];
  }

  /** The abilities to choose from: first those of this life, then the ones every bee can have. */
  private createInheritance(own: string[]): HTMLElement {
    const choices = [...own, ...TRAITS.filter((trait) => !own.includes(trait))];
    this.inherited = choices[0]!;
    const buttons = choices.map((key, index) => {
      const perk = PERK_LOOKS[key]!;
      const choose = () => {
        this.onUi();
        this.inherited = key;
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
    return createElement(
      'div',
      `traits${choices.length > MAX_IN_ONE_COLUMN ? ' many' : ''}`,
      { role: 'radiogroup', 'aria-label': t('lifeCard.inherit') },
      ...buttons,
    );
  }
}
