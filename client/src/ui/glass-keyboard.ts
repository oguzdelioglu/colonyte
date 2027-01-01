// A keyboard on the screen for players with a gamepad. Its keys are ordinary buttons, so the mark of ui/pad-focus.ts
// moves over them; some buttons of the gamepad do the work of a key right away.
import type { PadButton } from '../game/pad-maps.ts';
import { language, languageInfo, type MessageKey, t } from '../i18n/index.ts';
import { createElement, type IconName, icon, setText } from './dom.ts';
import { padCap } from './key-caps.ts';
import type { PadSymbol } from './pad-glyphs.ts';

const DIGITS = '1234567890';
const SIGNS = ".,!?'-:)";
/** Codes consist of capitals and digits. */
const CODE_LETTERS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const SPACE = ' ';
const MIDDLE_LETTER = 'g';
const MIDDLE_DIGIT = '5';
const CARET = '▏';

/** Buttons of the gamepad that do the work of a key. */
const SHORTCUTS: Partial<Record<PadButton, string>> = {
  west: 'erase',
  north: 'space',
  l1: 'left',
  r1: 'right',
  l2: 'shift',
};

export class GlassKeyboard {
  readonly root = createElement('section', 'glass-keys');
  private input: HTMLInputElement | null = null;
  private readonly line = createElement('output', 'gk-line');
  private letters: HTMLButtonElement[] = [];
  /** Place of the caret in the text. */
  private caret = 0;
  private isUpper = false;
  /** Called when it closes. isDone: the player has finished the text. */
  private onClose: (isDone: boolean) => void = () => {};

  get isOpen(): boolean {
    return this.input !== null;
  }

  /** The field that is being filled. */
  get field(): HTMLInputElement | null {
    return this.input;
  }

  /** The key on which the mark begins, in the middle of the letters. */
  get middle(): HTMLElement | null {
    const middle = this.isNumber ? MIDDLE_DIGIT : MIDDLE_LETTER;
    return this.letters.find((button) => button.dataset.c?.toLowerCase() === middle) ?? null;
  }

  open(input: HTMLInputElement, parent: HTMLElement, onClose: (isDone: boolean) => void) {
    this.input = input;
    this.onClose = onClose;
    this.caret = input.value.length;
    this.root.setAttribute('aria-label', input.getAttribute('aria-label') ?? t('pad.keyboard'));
    this.build();
    parent.append(this.root);
  }

  /** Leaves the text as it is. */
  close(isDone = false) {
    if (!this.input) return;
    this.input = null;
    this.root.remove();
    this.onClose(isDone);
  }

  /** A button of the gamepad. Returns false when it means nothing here. */
  press(button: PadButton): boolean {
    if (button === 'menu') {
      this.finish();
      return true;
    }
    const work = SHORTCUTS[button];
    if (work) this.edit(work);
    return !!work;
  }

  private get isCode(): boolean {
    return this.input?.autocapitalize === 'characters';
  }
  /** Only digits, like a year. */
  private get isNumber(): boolean {
    return this.input?.inputMode === 'numeric';
  }

  // ---- keys ----

  private build() {
    const letters = this.isCode ? CODE_LETTERS : languageInfo().letters;
    const rows = this.isNumber ? [] : letters;
    const isText = !this.isCode && !this.isNumber;
    this.letters = [];
    const row = (characters: string) =>
      createElement('div', 'gk-row', {}, ...[...characters].map((c) => this.letter(c)));
    const work = (name: string, label: MessageKey, symbol: PadSymbol, picture: IconName | null, className = '') => {
      const attributes = {
        type: 'button',
        tabindex: -1,
        'data-work': name,
        'aria-label': t(label),
        onclick: () => this.edit(name),
      };
      const button = createElement('button', `gk-key wide ${className}`.trim(), attributes);
      button.append(picture ? icon(picture) : t(label));
      button.insertAdjacentHTML('beforeend', padCap(symbol));
      return button;
    };
    const done = createElement('button', 'gk-key wide go', {
      type: 'button',
      tabindex: -1,
      onclick: () => this.finish(),
    });
    done.append(t(this.input?.enterKeyHint === 'send' ? 'chat.send' : 'pad.done'));
    done.insertAdjacentHTML('beforeend', padCap('menu'));
    this.root.replaceChildren(
      this.line,
      row(DIGITS),
      ...rows.map(row),
      ...(isText ? [row(SIGNS)] : []),
      createElement(
        'div',
        'gk-row',
        {},
        ...(isText
          ? [work('shift', 'pad.capitals', 'l2', 'up'), work('space', 'pad.space', 'north', null, 'space')]
          : []),
        work('erase', 'pad.erase', 'west', 'erase'),
        done,
      ),
    );
    this.setCase();
    this.show();
  }

  private letter(character: string): HTMLButtonElement {
    const button = createElement(
      'button',
      'gk-key',
      { type: 'button', tabindex: -1, 'data-c': character, onclick: () => this.write(button.textContent ?? '') },
      character,
    );
    this.letters.push(button);
    return button;
  }

  /** A name begins with a capital, a word after a space as well. In a message only the first letter is one. */
  private setCase() {
    const before = this.input?.value.slice(0, this.caret) ?? '';
    const isStart = !before || (this.input?.autocapitalize === 'words' && before.endsWith(SPACE));
    this.showCase(!this.isCode && isStart);
  }

  private showCase(isUpper: boolean) {
    this.isUpper = isUpper;
    this.root.classList.toggle('upper', isUpper);
    for (const button of this.letters) {
      const character = button.dataset.c!;
      setText(button, isUpper ? character.toLocaleUpperCase(language()) : character);
    }
  }

  // ---- text ----

  private edit(work: string) {
    const length = this.input?.value.length ?? 0;
    if (work === 'shift') this.showCase(!this.isUpper);
    else if (work === 'erase') this.replace(this.caret - 1, '');
    else if (work === 'left') this.moveTo(this.caret - 1);
    else if (work === 'right') this.moveTo(Math.min(length, this.caret + 1));
    else if (!this.isCode && !this.isNumber) this.write(SPACE);
  }

  private moveTo(caret: number) {
    this.caret = Math.max(0, caret);
    this.show();
  }

  private write(text: string) {
    const { input } = this;
    if (!input || (input.maxLength >= 0 && input.value.length + text.length > input.maxLength)) return;
    this.replace(this.caret, text);
  }

  /** Puts a text in the place of everything from `start` to the caret. */
  private replace(start: number, text: string) {
    const { input } = this;
    if (!input || start < 0) return;
    input.value = input.value.slice(0, start) + text + input.value.slice(this.caret);
    this.caret = start + text.length;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    this.setCase();
    this.show();
  }

  private show() {
    const { value } = this.input!;
    const caret = createElement('i', '', {}, CARET);
    this.line.replaceChildren(value.slice(0, this.caret), caret, value.slice(this.caret));
  }

  /** Done: a message is sent, anything else stays in its field. */
  private finish() {
    const { input } = this;
    this.close(true);
    if (input?.enterKeyHint === 'send')
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
  }
}
