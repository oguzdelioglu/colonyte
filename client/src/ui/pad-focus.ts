// Windows and the start screen with a gamepad: a mark lies around one button and moves to the next one, one button of the
// pad chooses, another one goes back. The focus of the browser stays where it is, because it belongs to the keyboard.
//
// Parts of the page can help with attributes. data-pad="first": the mark begins here. data-pad="no": never goes here.
// data-back: the button for going back, where the window has one of its own.
import { deviceInUse } from '../game/device.ts';
import { PAUSE_BUTTON, type PadButton } from '../game/pad-maps.ts';
import { pads } from '../game/pads.ts';
import { type MessageKey, onLanguageChange, t } from '../i18n/index.ts';
import { createElement, setMarkup } from './dom.ts';
import { GlassKeyboard } from './glass-keyboard.ts';
import { backButton, padCap, selectButton } from './key-caps.ts';
import type { PadSymbol } from './pad-glyphs.ts';
import { type Box, type Direction, nearestInDirection, nearestTo, Repeater, stickDirection } from './pad-moves.ts';

const CANDIDATES = 'a[href], button, input, select, textarea';
/** Where the mark begins, the best place first. */
const FIRST = ['[data-pad=first]', '.go', '[role=tab][aria-selected=true]', '.btn'];
/** What can lie on the screen besides dialogs, the topmost first. */
const LAYERS = ['.finale', '.chat.open .ch-panel', '#menu:not(.out, [hidden])', '.net:not([hidden]):has(button)'];
/** Stands beside the start screen and belongs to it. */
const BESIDE_MENU = '.consent';

/** A window that has just opened takes no press: it was meant for what was there before. */
const GUARD_MS = 250;
/** Nobody begins the next life by accident. */
const LONG_GUARD_MS = 900;
/** Sliders move faster than the mark, in this many steps from end to end. */
const SLIDER_STEPS = 40;
const SLIDER_INTERVAL = 0.05;
/** Speed of the right stick, and the way of one step where there is nothing to mark (px). */
const SCROLL_SPEED = 1100;
const SCROLL_STEP = 90;
/** Room between a button and the mark (px). */
const MARGIN = 4;
const GLIDE_MS = 130;

const CROSS: readonly [PadButton, Direction][] = [
  ['dpadUp', 'up'],
  ['dpadDown', 'down'],
  ['dpadLeft', 'left'],
  ['dpadRight', 'right'],
];

interface Layer {
  root: HTMLElement;
  /** Everything that belongs to it. */
  parts: HTMLElement[];
  /** Where the mark is added: in front of everything, which inside of a dialog is the dialog itself. */
  parent: HTMLElement;
}

/** The window on top, or null while the player steers the bee. */
function findLayer(): Layer | null {
  const dialog = [...document.querySelectorAll<HTMLElement>('dialog[open]:not(.out)')].at(-1);
  if (dialog) return { root: dialog, parts: [dialog], parent: dialog };
  for (const selector of LAYERS) {
    const root = document.querySelector<HTMLElement>(selector);
    if (!root) continue;
    const beside = root.id === 'menu' ? [...document.querySelectorAll<HTMLElement>(BESIDE_MENU)] : [];
    return { root, parts: [root, ...beside], parent: document.body };
  }
  return null;
}

const boxOf = (element: Element): Box => element.getBoundingClientRect();
const isSlider = (element: Element | null): element is HTMLInputElement =>
  element instanceof HTMLInputElement && element.type === 'range';
const isTextField = (element: Element | null): element is HTMLInputElement =>
  element instanceof HTMLInputElement && element.type === 'text';

/** What a button is known by after its window has been built again. */
const nameOf = (element: HTMLElement) =>
  element.dataset.key ?? element.getAttribute('aria-label') ?? element.textContent ?? '';

function canBeMarked(element: HTMLElement): boolean {
  if (element.dataset.pad === 'no' || element.matches(':disabled, [readonly]')) return false;
  const { width, height } = boxOf(element);
  return width > 0 && height > 0 && getComputedStyle(element).visibility !== 'hidden';
}

/**
 * Where a button is looked for on the way up and down. One that is alone in its row stands for the whole row: otherwise
 * the small switches at the edge of a list would be missed.
 */
function rowBoxOf(element: HTMLElement, all: readonly HTMLElement[]): Box {
  const isAlone = (parent: Element) => all.filter((other) => parent.contains(other)).length === 1;
  let row: Element = element;
  while (row.parentElement && isAlone(row.parentElement)) row = row.parentElement;
  const { top, height } = boxOf(element);
  const { left, width } = boxOf(row);
  return { left, top, width, height };
}

/** The part of the window that scrolls with this element, or null. */
function scrollerOf(element: Element | null, root: HTMLElement): HTMLElement | null {
  for (let parent = element?.parentElement; parent; parent = parent.parentElement) {
    const scrolls = parent.scrollHeight > parent.clientHeight + 1;
    if (scrolls && /auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent;
    if (parent === root) return null;
  }
  return null;
}

/** Whether the middle of an element is on the screen, and not scrolled away. */
function isInView(element: HTMLElement, root: HTMLElement): boolean {
  const { top, height } = boxOf(element);
  const middle = top + height / 2;
  const scroller = scrollerOf(element, root);
  const frame = scroller ? boxOf(scroller) : { top: 0, height: innerHeight };
  return middle >= frame.top && middle <= frame.top + frame.height;
}

/** Closes a window. Returns false when it has to stay until the player has made a choice in it. */
function leave({ root }: Layer): boolean {
  const button = [...root.querySelectorAll<HTMLElement>('[data-back]')].find(canBeMarked);
  if (button) button.click();
  // windows close the way they do with Escape
  else if (root.matches('dialog')) root.dispatchEvent(new Event('cancel', { cancelable: true }));
  else return false;
  return true;
}

/** For the back button of a phone. Returns whether a window was open that could be closed. */
export function leaveTopWindow(): boolean {
  const layer = findLayer();
  return !!layer && leave(layer);
}

export class PadFocus {
  private readonly mark = createElement('div', 'pad-mark', { 'aria-hidden': 'true' });
  /** What the buttons do in this window. */
  private readonly help = createElement('div', 'pad-help', { 'aria-hidden': 'true' });
  private readonly keyboard = new GlassKeyboard();
  private readonly repeater = new Repeater();
  /** Called when the mark moves. */
  private readonly onMove: () => void;
  private layer: Layer | null = null;
  private openedAt = 0;
  private marked: HTMLElement | null = null;
  /** Name and place of the marked button, to find it again. */
  private last: { name: string; box: Box } | null = null;
  /** The buttons that were marked in the windows below, by the window. */
  private readonly trail = new Map<string, string>();
  private glideUntil = 0;
  /** A new window that the player has not moved in yet. */
  private isUntouched = false;

  constructor(onMove: () => void) {
    this.onMove = onMove;
    onLanguageChange(() => this.keyboard.close());
  }

  /** Whether a window is open, or the start screen. */
  get isActive(): boolean {
    return findLayer() !== null;
  }

  /** Runs in every frame. isInUse: the player holds the gamepad. */
  update(dt: number, isInUse: boolean) {
    if (!isInUse) {
      this.hide();
      return;
    }
    const layer = findLayer();
    if (layer?.root !== this.layer?.root) this.enter(layer);
    if (!layer) return;
    this.layer = layer;
    if (!this.marked?.isConnected || !canBeMarked(this.marked)) this.findAgain();
    if (this.isUntouched) this.lookForFirst(layer);
    // a window that waits for a press of its own gets all of them
    if (!pads.capture) {
      this.follow(dt);
      this.scroll(pads.look.y * SCROLL_SPEED * dt);
    }
    this.place();
  }

  press(button: PadButton) {
    const { layer } = this;
    // a window that has opened since the last frame: the press was not meant for it, and not for the one below either
    if (!layer || findLayer()?.root !== layer.root) return;
    if (this.keyboard.isOpen && this.keyboard.press(button)) return;
    if (button === selectButton()) this.select(layer);
    else if (button === backButton()) this.goBack(layer);
    else if (button === PAUSE_BUTTON) this.pressMenu(layer);
    else if (button === 'l1') this.turnTab(layer, -1);
    else if (button === 'r1') this.turnTab(layer, 1);
  }

  // ---- windows ----

  private enter(layer: Layer | null) {
    const before = this.layer;
    this.keyboard.close();
    if (before && layer) this.trail.set(this.keyOf(before), this.last?.name ?? '');
    else this.trail.clear();
    this.setMark(null, false);
    this.layer = layer;
    this.openedAt = performance.now();
    this.last = null;
    this.repeater.ignore(this.heldDirection());
    if (!layer) {
      this.mark.remove();
      this.help.remove();
      return;
    }
    layer.parent.append(this.mark, this.help);
    this.isUntouched = !this.trail.get(this.keyOf(layer));
    this.setMark(this.findFirst(layer), false);
  }

  /** The player has taken another device. */
  private hide() {
    if (!this.layer) return;
    const { field } = this.keyboard;
    this.keyboard.close();
    // whoever has begun to write goes on with the real keyboard
    if (field && deviceInUse() === 'keys') field.focus({ preventScroll: true });
    this.layer = null;
    this.setMark(null, false);
    this.mark.remove();
    this.help.remove();
    this.trail.clear();
  }

  private keyOf({ root }: Layer) {
    return root.id || root.className;
  }

  private get roots(): HTMLElement[] {
    if (this.keyboard.isOpen) return [this.keyboard.root];
    return this.layer?.parts ?? [];
  }

  private get candidates(): HTMLElement[] {
    return this.roots.flatMap((root) => [...root.querySelectorAll<HTMLElement>(CANDIDATES)]).filter(canBeMarked);
  }

  /** Back in a window the mark is where it was. In a new one it begins with the most likely button. */
  private findFirst(layer: Layer): HTMLElement | null {
    const { candidates } = this;
    const known = this.trail.get(this.keyOf(layer));
    const before = known ? candidates.find((element) => nameOf(element) === known) : undefined;
    const active = candidates.find((element) => element === document.activeElement);
    const first = FIRST.map((selector) => candidates.find((element) => element.matches(selector)));
    return before ?? active ?? first.find(Boolean) ?? candidates[0] ?? null;
  }

  /** A window that waits for an answer of the server gets its first button a moment later. */
  private lookForFirst({ root }: Layer) {
    const first = root.querySelector<HTMLElement>(FIRST[0]!);
    if (!first || !canBeMarked(first)) return;
    this.isUntouched = false;
    if (first !== this.marked) this.setMark(first, false);
  }

  /** The window has been built again: the same button, or whatever is in its place now. */
  private findAgain() {
    const { candidates, last } = this;
    if (!last) {
      this.setMark(this.layer && this.findFirst(this.layer), false);
      return;
    }
    const same = candidates.filter((element) => nameOf(element) === last.name);
    const choice = same.length ? same : candidates;
    this.setMark(choice[nearestTo(last.box, choice.map(boxOf))] ?? null, false);
  }

  // ---- movement ----

  private heldDirection(): Direction | null {
    return CROSS.find(([button]) => pads.isHeld(button))?.[1] ?? stickDirection(pads.move);
  }

  private follow(dt: number) {
    const held = this.heldDirection();
    const isSliding = isSlider(this.marked) && (held === 'left' || held === 'right');
    const direction = this.repeater.step(held, dt, isSliding ? SLIDER_INTERVAL : undefined);
    if (!direction) return;
    if (isSliding) this.slide(direction === 'right' ? 1 : -1);
    else this.move(direction);
  }

  private move(direction: Direction) {
    const { marked, layer } = this;
    if (!marked || !layer) return;
    this.isUntouched = false;
    const { candidates } = this;
    const others = candidates.filter((element) => element !== marked);
    const isVertical = direction === 'up' || direction === 'down';
    const findBox = (element: HTMLElement) => (isVertical ? rowBoxOf(element, candidates) : boxOf(element));
    const from = boxOf(marked);
    const pick = (elements: HTMLElement[]) => elements[nearestInDirection(from, elements.map(findBox), direction)];
    // first within the list that scrolls: what is below its edge comes before the buttons under it
    const scroller = scrollerOf(marked, layer.root);
    const neighbours = scroller ? others.filter((element) => scrollerOf(element, layer.root) === scroller) : [];
    const next = pick(neighbours) ?? pick(others.filter((element) => isInView(element, layer.root)));
    if (next) {
      this.setMark(next, true);
      this.onMove();
    } else if (direction === 'down') this.scroll(SCROLL_STEP);
    else if (direction === 'up') this.scroll(-SCROLL_STEP);
  }

  private setMark(element: HTMLElement | null, glides: boolean) {
    this.marked?.classList.remove('pad-on');
    this.marked = element;
    this.glideUntil = glides ? performance.now() + GLIDE_MS : 0;
    if (!element) return;
    element.classList.add('pad-on');
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const { clipPath, borderTopLeftRadius } = getComputedStyle(element);
    // buttons with pointed ends are cut out of a rectangle: a round mark follows them better than a square one
    this.mark.style.borderRadius = clipPath === 'none' ? `calc(${borderTopLeftRadius} + ${MARGIN}px)` : '999px';
  }

  /** The window moves, scrolls and grows: the mark stays at its button. */
  private place() {
    const { mark, marked, layer } = this;
    mark.hidden = !marked;
    if (!marked || !layer) return;
    const box = boxOf(marked);
    this.last = { name: nameOf(marked), box };
    mark.classList.toggle('glide', performance.now() < this.glideUntil);
    const { style } = mark;
    style.transform = `translate(${(box.left - MARGIN).toFixed(1)}px,${(box.top - MARGIN).toFixed(1)}px)`;
    style.width = `${(box.width + 2 * MARGIN).toFixed(1)}px`;
    style.height = `${(box.height + 2 * MARGIN).toFixed(1)}px`;
    setMarkup(this.help, this.keyboard.isOpen || pads.capture ? '' : this.helpText(layer));
  }

  private scroll(pixels: number) {
    const { layer } = this;
    if (!layer || Math.abs(pixels) < 0.5 || this.keyboard.isOpen) return;
    const frame = layer.root.querySelector('iframe');
    if (frame) {
      frame.contentWindow?.scrollBy({ top: pixels, behavior: 'instant' });
      return;
    }
    const scroller = scrollerOf(this.marked, layer.root) ?? this.findScroller(layer.root);
    if (scroller) scroller.scrollTop += pixels;
  }

  private findScroller(root: HTMLElement): HTMLElement | null {
    const inside = [...root.querySelectorAll<HTMLElement>('*')].find((element) => scrollerOf(element, root));
    return inside ? scrollerOf(inside, root) : null;
  }

  // ---- buttons ----

  private select({ root, parent }: Layer) {
    const { marked } = this;
    const guard = root.matches('.finale') ? LONG_GUARD_MS : GUARD_MS;
    if (!marked || performance.now() - this.openedAt < guard || isSlider(marked)) return;
    if (!isTextField(marked)) {
      marked.click();
      return;
    }
    this.keyboard.open(marked, parent, (isDone) => this.leaveKeyboard(marked, isDone));
    this.setMark(this.keyboard.middle, false);
  }

  /** After a finished text comes the button that uses it. */
  private leaveKeyboard(field: HTMLElement, isDone: boolean) {
    const form = field.closest('form');
    this.setMark((isDone && form?.querySelector<HTMLElement>('.go')) || field, false);
  }

  private goBack(layer: Layer) {
    if (this.keyboard.isOpen) this.keyboard.close();
    else leave(layer);
  }

  /** Starts the game on the start screen, and closes a window. */
  private pressMenu(layer: Layer) {
    if (layer.root.id === 'menu') layer.root.querySelector<HTMLElement>('.go')?.click();
    else this.goBack(layer);
  }

  private tabsOf({ root }: Layer): HTMLElement[] {
    const list = [...root.querySelectorAll<HTMLElement>('[role=tablist]')].find(canBeMarked);
    return [...(list?.querySelectorAll<HTMLElement>('[role=tab]') ?? [])];
  }

  /** The button for the page before or after this one, where a window has pages. */
  private pageButton({ root }: Layer, step: number) {
    return root.querySelector<HTMLElement>(`[data-turn="${step}"]`);
  }

  private turnTab(layer: Layer, step: number) {
    const page = this.pageButton(layer, step);
    if (page) {
      page.click();
      return;
    }
    const tabs = this.tabsOf(layer);
    const open = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
    const next = tabs[(open + step + tabs.length) % tabs.length];
    const isAtTabs = this.marked?.getAttribute('role') === 'tab';
    next?.click();
    if (next && isAtTabs) this.setMark(next, true);
  }

  private slide(step: number) {
    const input = this.marked as HTMLInputElement;
    const [min, max] = [Number(input.min), Number(input.max)];
    input.value = String(Number(input.value) + (step * (max - min)) / SLIDER_STEPS);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ---- what the buttons do ----

  private helpText(layer: Layer): string {
    const entry = (label: MessageKey, ...symbols: PadSymbol[]) =>
      `<span>${symbols.map((symbol) => padCap(symbol)).join('')} ${t(label)}</span>`;
    const back = [...layer.root.querySelectorAll<HTMLElement>('[data-back]')].some(canBeMarked);
    return [
      isSlider(this.marked) ? entry('pad.change', 'dpadLeft', 'dpadRight') : entry('pad.select', selectButton()),
      back || layer.root.matches('dialog') ? entry('pad.back', backButton()) : '',
      this.tabsOf(layer).length > 1 ? entry('pad.tabs', 'l1', 'r1') : '',
      this.pageButton(layer, 1) ? entry('pad.chapters', 'l1', 'r1') : '',
      layer.root.id === 'menu' ? entry('pad.start', PAUSE_BUTTON) : '',
    ].join('');
  }
}
