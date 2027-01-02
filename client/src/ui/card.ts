// The screen after a life: the life card to share or save, and the choice of what the next life inherits.
import { TRAITS } from '../../../shared/constants.ts';
import { freePoints, type Side, sideOf } from '../../../shared/lineage.ts';
import { isUsefulFor } from '../../../shared/perks.ts';
import type { RecordLine, RecordName } from '../../../shared/records.ts';
import type { Card, Session } from '../game/session.ts';
import { type MessageKey, shortAmount, t } from '../i18n/index.ts';
import type { Backdrop } from './backdrop.ts';
import { createCardPicture, savePicture, toFile } from './card-picture.ts';
import { createElement, type IconName, icon, keycap, usesCompact, usesTouch } from './dom.ts';
import { createLineageWay } from './lineage/way.ts';
import { deviceSheet } from './panels/device-sheets.ts';
import { loginSheet } from './panels/login-sheet.ts';
import { sheetOpen } from './panels/sheet.ts';
import { PERK_LOOKS } from './perks.ts';

export { drawCard } from './life-card.ts';

const BEE = 0;
const HORNET = 1;
/** Longer lists of abilities stand in two columns. */
const MAX_IN_ONE_COLUMN = 5;
/** The key for the next life. It works after a moment, because the player may still be pressing keys of the game. */
const REBIRTH_KEY = 'Enter';
const KEY_DELAY_MS = 900;
/** In lower windows the card is laid out as on a phone. */
const LOW_WINDOW = 720;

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
  /** The player wants to see the lineage, beginning with the tree of this side. */
  onLineage: (side: Side) => void = () => {};
  private stopWatching = () => {};
  /** Begins the next life with a key; null while there is no choice of it. */
  private goOn: (() => void) | null = null;
  private keysFrom = 0;

  constructor(back: Backdrop, session: Session) {
    this.backdrop = back;
    this.session = session;
    document.addEventListener('keydown', (event) => this.pressKey(event));
  }

  private pressKey(event: KeyboardEvent) {
    if (event.key !== REBIRTH_KEY || event.repeat || !this.root || !this.goOn || sheetOpen()) return;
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
    const picture = await createCardPicture(this.backdrop, life);
    this.hide();
    const side = this.createRebirthSide(life, options);
    const pictureButtons = this.createPictureButtons(picture, life);
    // Where there is little room the buttons lie on the picture, so that the way to the next life needs no scrolling.
    const isTight = usesCompact() || innerHeight <= LOW_WINDOW;
    this.root = createElement(
      'div',
      `finale${isTight ? ' tight' : ''}`,
      { role: 'dialog', 'aria-label': t('lifeCard.title') },
      createElement('div', 'shot', {}, picture, isTight ? pictureButtons : null),
      createElement('div', 'side2', {}, ...side, isTight ? null : pictureButtons),
    );
    document.body.append(this.root);
    this.keysFrom = performance.now() + KEY_DELAY_MS;
  }

  hide() {
    this.stopWatching();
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
    await savePicture(picture, life.name);
  }

  private async share(picture: HTMLCanvasElement, life: Card) {
    this.onUi();
    const file = await toFile(picture, life.name);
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
    // one that only a newer server keeps has no words here
    const records = (life.rec ?? []).filter(({ k }) => Object.hasOwn(RECORD_TEXTS, k));
    const news = isMissed && t(isHornet ? 'lifeCard.hornetDiedAway' : 'lifeCard.diedAway');
    return [
      ...(news ? [createElement('p', 'news', {}, icon('moon'), news)] : []),
      ...(records.length ? [createElement('ul', 'records', {}, ...records.map(createRecordLine))] : []),
      this.createLineage(life),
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

  /** What stays of this life. The server answers in a moment how far the lineage has come. */
  private createLineage(life: Card): HTMLElement {
    const { session } = this;
    const side = sideOf(life.kind);
    const way = createLineageWay(() => {
      this.onUi();
      this.onLineage(side);
    });
    const show = () => {
      const { points = 0, level = 0, trees } = session.lineage ?? {};
      const free = trees ? freePoints(trees[side], level, side) : 0;
      way.show({ points, free, note: t('lineage.lifePoints', { n: life.pts }) });
    };
    show();
    this.stopWatching = session.watchLineage(show);
    session.manageLineage({ do: 'open' });
    return way.root;
  }

  private createCodeOffer(): HTMLElement {
    const onclick = () => {
      this.onUi();
      const { session } = this;
      const onClose = () => this.onUi();
      if (session.loginWays.length) loginSheet(session, { saves: true, onClose });
      else deviceSheet(session, onClose);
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
