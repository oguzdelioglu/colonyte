// The tour of the screen for new players: a light moves from one part of the display to the next, and a bubble beside
// it says what the part is for. The game goes on behind it, while the player's bee waits.
import { onDevice } from '../game/device.ts';
import { type MessageKey, t } from '../i18n/index.ts';
import { createElement, rich, setMarkup, setText, setVisible, usesKeys, usesPad, usesTouch } from './dom.ts';
import { focusOn, openDialog } from './focus.ts';
import { isChild, mayChat } from './people.ts';
import { settings } from './store.ts';

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
interface Stop {
  title: MessageKey;
  text: MessageKey;
  /** With a gamepad it says something else. */
  padText?: MessageKey;
  /** The parts that are lit together. Hidden ones do not count. Without any the bubble is in the middle. */
  parts?: string;
  /** An area of the screen instead of a part, with a finger that shows the movement. */
  finger?: 'move' | 'look';
  /** Whether this player can use it. */
  isFor?: () => boolean;
}

const HORNET = 1;
const GREETING = -1;

const TOUCH_STOPS: Stop[] = [
  { title: 'tour.taskTitle', text: 'tour.taskTouch', parts: '.duty' },
  { title: 'tour.bodyTitle', text: 'tour.body', parts: '.cells .gz, .life' },
  { title: 'tour.moveTitle', text: 'tour.moveTouch', finger: 'move' },
  { title: 'tour.lookTitle', text: 'tour.lookTouch', finger: 'look' },
  { title: 'tour.workTitle', text: 'tour.workTouch', parts: '.tb[data-name=use]' },
  { title: 'tour.flyTitle', text: 'tour.flyTouch', parts: '.tb[data-name=up], .tb[data-name=sprint]' },
  { title: 'tour.sensesTitle', text: 'tour.sensesTouch', parts: '.tb.thumb' },
  { title: 'tour.mapTitle', text: 'tour.mapTouch', parts: '.minimap' },
  { title: 'tour.leagueTitle', text: 'tour.leagueTouch', parts: '.tb.sm:not(.talk)', isFor: () => !isChild() },
  { title: 'tour.chatTitle', text: 'tour.chatTouch', parts: '.tb.talk', isFor: mayChat },
];
const COMPUTER_STOPS: Stop[] = [
  { title: 'tour.taskTitle', text: 'tour.task', parts: '.duty' },
  { title: 'tour.bodyTitle', text: 'tour.body', parts: '.cells .gz, .life' },
  { title: 'tour.moveTitle', text: 'tour.move' },
  { title: 'tour.workTitle', text: 'tour.work', parts: '.prompt' },
  { title: 'tour.mapTitle', text: 'tour.map', parts: '.minimap' },
  { title: 'tour.leagueTitle', text: 'tour.league', parts: '.colony', isFor: () => !isChild() },
  { title: 'tour.chatTitle', text: 'tour.chat', padText: 'tour.chatPad', isFor: mayChat },
  { title: 'tour.sensesTitle', text: 'tour.senses' },
];

/** Room between a part and its light, and between the light and the bubble, in pixels. */
const LIGHT_MARGIN = 7;
const BUBBLE_GAP = 14;
/** The press that opened the tour must not turn the first page as well. */
const FIRST_PRESS_MS = 350;

const stopsOfDevice = () => (usesTouch() ? TOUCH_STOPS : COMPUTER_STOPS);
const isShown = ({ width, height }: Box) => width > 0 && height > 0;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

export class Tour {
  onTurn: () => void = () => {};
  private dialog: HTMLDialogElement | null = null;
  private readonly light = createElement('div', 'tour-light', {}, createElement('i'));
  private bubble!: HTMLElement;
  /** Number of this stop, and how many there are. */
  private readonly count = createElement('span', 'at');
  private stops: Stop[] = [];
  /** GREETING, or the number of the stop. */
  private index = GREETING;
  private first = GREETING;
  private kind = 0;
  private frame = 0;
  private openedAt = 0;
  private onEnd: () => void = () => {};

  constructor() {
    onDevice(() => this.changeDevice());
  }

  get isOpen() {
    return this.dialog !== null;
  }

  /**
   * `kind`: 0 for a bee, 1 for a hornet. `isNewPlayer`: a greeting comes first.
   * `onEnd` runs when the player has finished or skipped the tour.
   */
  open(kind: number, isNewPlayer: boolean, onEnd: () => void) {
    this.close();
    this.kind = kind;
    this.onEnd = onEnd;
    this.first = isNewPlayer ? GREETING : 0;
    this.index = this.first;
    this.stops = stopsOfDevice();
    this.openedAt = performance.now();
    this.bubble = createElement('div', 'tour-bubble', { 'aria-live': 'polite' });
    const dialog = createElement('dialog', 'tour', { 'aria-label': t('tour.name') }, this.light, this.bubble);
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.finish();
    });
    dialog.addEventListener('click', (event) => {
      if ((event.target as Element).closest('button')) return;
      if (performance.now() - this.openedAt > FIRST_PRESS_MS) this.turn(1);
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight') this.turn(1);
      else if (event.key === 'ArrowLeft') this.turn(-1);
      else return;
      event.preventDefault();
    });
    this.dialog = dialog;
    document.body.append(dialog);
    openDialog(dialog);
    this.build();
    this.follow();
  }

  /** Closes the tour without telling anybody, because something else has begun. */
  close() {
    const { dialog } = this;
    if (!dialog) return;
    this.dialog = null;
    cancelAnimationFrame(this.frame);
    dialog.close();
    dialog.remove();
  }

  private finish() {
    this.close();
    this.onEnd();
  }

  /** The player goes on with another device: a touch screen has other parts to explain. */
  private changeDevice() {
    if (!this.isOpen) return;
    const stops = stopsOfDevice();
    if (stops !== this.stops) {
      this.stops = stops;
      this.index = Math.min(this.index, 0);
    }
    this.build();
  }

  private turn(step: number) {
    let next = this.index + step;
    // a part that is not on the screen, for example a map that is switched off in the settings
    while (this.stops[next] && !this.canShow(this.stops[next]!)) next += step;
    if (next < this.first) return;
    this.onTurn();
    if (next >= this.stops.length) {
      this.finish();
      return;
    }
    this.index = next;
    this.build();
  }

  private canShow({ parts, isFor }: Stop) {
    return (isFor?.() ?? true) && (!parts || this.boxesOf(parts).length > 0);
  }

  private boxesOf(parts: string): Box[] {
    return [...document.querySelectorAll(parts)].map((part) => part.getBoundingClientRect()).filter(isShown);
  }

  // ---- bubble ----

  private button(label: MessageKey, className: string, step: number) {
    const onclick = () => (step ? this.turn(step) : this.finish());
    return createElement('button', className, { type: 'button', onclick }, t(label));
  }

  private build() {
    const stop = this.stops[this.index];
    this.bubble.classList.toggle('greeting', !stop);
    this.bubble.replaceChildren(...(stop ? this.page(stop) : this.greeting()));
    this.light.dataset.finger = stop?.finger ?? '';
    if (usesKeys()) focusOn(this.bubble.querySelector<HTMLElement>('.go'));
    this.place();
    // starts the animation of the bubble again
    this.bubble.getAnimations().forEach((animation) => {
      animation.currentTime = 0;
      animation.play();
    });
  }

  private greeting() {
    const isHornet = this.kind === HORNET;
    return [
      createElement('h2', '', {}, t(isHornet ? 'tour.welcomeHornet' : 'tour.welcomeBee')),
      createElement('p', '', {}, t('tour.welcomeNote')),
      createElement('footer', '', {}, this.button('tour.skip', 'link', 0), this.button('tour.start', 'btn go', 1)),
    ];
  }

  private page({ title, text, padText }: Stop) {
    const words = createElement('p');
    setMarkup(words, rich(t((usesPad() && padText) || text)));
    const isLast = this.countStops();
    const skip = this.button('tour.skip', 'link', 0);
    setVisible(skip, !isLast);
    const back = this.button('tour.back', 'btn quiet', -1);
    back.dataset.back = '';
    setVisible(back, this.index > this.first);
    return [
      createElement('h2', '', {}, t(title), this.count),
      words,
      createElement('footer', '', {}, skip, back, this.button(isLast ? 'tour.play' : 'tour.next', 'btn go', 1)),
    ];
  }

  /** Returns whether this is the last stop. */
  private countStops(): boolean {
    const seen = this.stops.filter((stop) => this.canShow(stop));
    const position = seen.indexOf(this.stops[this.index]!) + 1;
    setText(this.count, `${position}/${seen.length}`);
    return position === seen.length;
  }

  // ---- place ----

  /** The display can move at any time: the screen is turned, or a card opens. Inside the hive the map comes for the tour. */
  private follow() {
    this.place();
    if (this.index > GREETING) this.countStops();
    this.frame = requestAnimationFrame(() => this.follow());
  }

  private place() {
    const box = this.lightBox();
    const hasLight = box !== null;
    this.light.classList.toggle('none', !hasLight);
    const { left, top, width, height } = box ?? { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
    this.move(this.light, { left, top, width, height });
    const [x, y] = this.bubblePlace(box);
    this.bubble.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  }

  private move({ style }: HTMLElement, box: Box) {
    for (const side of ['left', 'top', 'width', 'height'] as const) {
      const value = `${box[side].toFixed(1)}px`;
      if (style[side] !== value) style[side] = value;
    }
  }

  private lightBox(): Box | null {
    const stop = this.stops[this.index];
    if (stop?.finger) return this.fingerBox(stop.finger);
    const boxes = stop?.parts ? this.boxesOf(stop.parts) : [];
    if (!boxes.length) return null;
    const left = Math.max(2, Math.min(...boxes.map((box) => box.left)) - LIGHT_MARGIN);
    const top = Math.max(2, Math.min(...boxes.map((box) => box.top)) - LIGHT_MARGIN);
    const right = Math.min(innerWidth - 2, Math.max(...boxes.map((box) => box.left + box.width)) + LIGHT_MARGIN);
    const bottom = Math.min(innerHeight - 2, Math.max(...boxes.map((box) => box.top + box.height)) + LIGHT_MARGIN);
    return { left, top, width: right - left, height: bottom - top };
  }

  /** The half of the screen that belongs to a thumb. */
  private fingerBox(finger: 'move' | 'look'): Box {
    const isLeft = (finger === 'move') !== settings.lefty;
    const width = innerWidth / 2 - 14;
    const top = innerHeight * (innerHeight > innerWidth ? 0.52 : 0.4);
    return { left: isLeft ? 8 : innerWidth / 2 + 6, top, width, height: innerHeight - top - 10 };
  }

  /** The first side of the light with enough room: below, above, right, left. */
  private bubblePlace(box: Box | null): [x: number, y: number] {
    const style = getComputedStyle(this.dialog!);
    const [top, right, bottom, left] = [
      style.paddingTop,
      style.paddingRight,
      style.paddingBottom,
      style.paddingLeft,
    ].map(Number.parseFloat) as [number, number, number, number];
    const { offsetWidth: width, offsetHeight: height } = this.bubble;
    const maxX = Math.max(left, innerWidth - right - width);
    const maxY = Math.max(top, innerHeight - bottom - height);
    const middle: [number, number] = [(innerWidth - width) / 2, (innerHeight - height) / 2];
    if (!box) return middle;
    const x = clamp(box.left + (box.width - width) / 2, left, maxX);
    const y = clamp(box.top + (box.height - height) / 2, top, maxY);
    const below = box.top + box.height + BUBBLE_GAP;
    const above = box.top - BUBBLE_GAP - height;
    const after = box.left + box.width + BUBBLE_GAP;
    const before = box.left - BUBBLE_GAP - width;
    if (below <= maxY) return [x, below];
    if (above >= top) return [x, above];
    if (after <= maxX) return [after, y];
    if (before >= left) return [before, y];
    return middle;
  }
}
