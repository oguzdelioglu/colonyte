// A player who holds nothing but a gamepad: moves the mark from button to button and presses, the way a person would.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { PadButton } from '../../../client/src/game/pad-maps.ts';
import { PAD_IDS, VirtualPad } from '../../../scripts/virtual-pad.ts';
import { pageOf, type View, waitUntil } from './page.ts';

/** What the caps in the texts show, by the device in use. */
export const CAP_PICTURES = { keys: 'kbd', touch: '.tk', pad: '.pg' } as const;

/** More steps than any way through a window needs. */
const MAX_STEPS = 60;
/** So often in a row a list can be built again while the mark is on its way to a button. */
const MAX_REBUILDS = 5;
/** A window that has just opened takes no press for a quarter of a second. */
const GUARD_MS = 300;

/** What is true when the mark lies on an element. */
export const isMarked = (selector: string) =>
  `!!document.querySelector('.pad-on')?.matches(${JSON.stringify(selector)})`;

export class PadPlayer<V extends View = Page> {
  /** The page of the player, or their half of it. */
  readonly page: V;
  readonly pad: VirtualPad;
  private readonly id: string;

  /** index: the number of the pad, when there are several. */
  constructor(page: V, id: string = PAD_IDS.xbox, index = 0) {
    this.page = page;
    this.pad = new VirtualPad(pageOf(page), index);
    this.id = id;
  }

  /** The button that chooses in windows, and the one that goes back: as on the pad. */
  get select(): PadButton {
    return this.id === PAD_IDS.switch ? 'east' : 'south';
  }
  get back(): PadButton {
    return this.id === PAD_IDS.switch ? 'south' : 'east';
  }

  plug() {
    return this.pad.plug(this.id);
  }

  /** Moves the mark to an element with the cross: first to its height, then to the side. */
  async markTo(selector: string) {
    await waitUntil(
      this.page,
      `!!document.querySelector('.pad-on')&&!!document.querySelector(${JSON.stringify(selector)})`,
    );
    await this.reaches(selector);
  }

  /** Moves the mark to an element that is there. Returns false when the element has gone on the way. */
  private async reaches(selector: string): Promise<boolean> {
    const names: string[] = [];
    /** How many presses in a row have not moved the mark. */
    let stuck = 0;
    for (let step = 0; step < MAX_STEPS; step++) {
      const way = await this.wayTo(selector);
      if (way === 'there') return true;
      if (way === 'gone') return false;
      stuck = way.hasMoved ? 0 : stuck + 1;
      // around something that is in the way
      await this.pad.press(stuck % 2 ? way.other : way.direction);
      names.push(way.name);
    }
    assert.fail(`the mark does not reach ${selector}: ${names.join(' → ')}`);
  }

  /** Moves the mark to a button and presses it. */
  async choose(selector: string) {
    await this.markTo(selector);
    await this.page.waitForTimeout(GUARD_MS);
    await this.pad.press(this.select);
  }

  /** Writes with the keyboard on the screen, which is open. Capitals come by themselves, and the button is not needed. */
  async write(text: string) {
    for (const character of text) {
      if (character === ' ') await this.pad.press('north');
      else {
        await this.markTo(`.gk-key[data-c="${character.toLowerCase()}"]`);
        await this.pad.press(this.select);
      }
    }
  }

  /** Goes to every button of the window on top, one after the other. Returns how many there are. */
  async visitAll(): Promise<number> {
    for (let index = 0; ; index++) {
      for (let rebuilds = 0; ; rebuilds++) {
        const count = await this.numberButtons();
        if (index >= count) return count;
        if (await this.reaches(`[data-visit="${index}"]`)) break;
        // with news for a list its buttons are new ones, without a number
        assert.ok(rebuilds < MAX_REBUILDS, `button ${index} of ${count} does not stay`);
      }
    }
  }

  /** Gives the buttons of the window on top numbers, from 0 on. Returns how many there are. */
  private numberButtons(): Promise<number> {
    return this.page.evaluate(() => {
      for (const old of document.querySelectorAll<HTMLElement>('[data-visit]')) delete old.dataset.visit;
      const roots = ['dialog[open]', '#menu:not([hidden])'].map((selector) => document.querySelector(selector));
      const buttons = [...roots.find(Boolean)!.querySelectorAll<HTMLElement>('a[href], button, input')].filter(
        (button) => button.getClientRects().length > 0 && button.dataset.pad !== 'no' && !button.matches(':disabled'),
      );
      for (const [index, button] of buttons.entries()) button.dataset.visit = String(index);
      return buttons.length;
    });
  }

  /** Holds a button until a condition is true. */
  async holdUntil(button: PadButton, condition: string) {
    await this.pad.set(button, 1);
    try {
      await waitUntil(this.page, condition);
    } finally {
      await this.pad.set(button, 0);
      await this.pad.waitFrames();
    }
  }

  /** The caps that show more than one picture, or the one of another device. Without a picture at all there is no cap. */
  async wrongCaps(device: keyof typeof CAP_PICTURES): Promise<string[]> {
    return this.page.evaluate((picture) => {
      const wrong: string[] = [];
      let count = 0;
      for (const cap of document.querySelectorAll('.cap')) {
        const visible = [...cap.children].filter((child) => child.getClientRects().length > 0);
        if (visible.length) count++;
        if (visible.length > 1 || (visible[0] && !visible[0].matches(picture)))
          wrong.push(
            `${visible.map(({ outerHTML }) => outerHTML.slice(0, 40)).join(' + ')} in ${cap.parentElement?.textContent}`,
          );
      }
      if (!count) wrong.push('no cap is visible');
      return wrong;
    }, CAP_PICTURES[device]);
  }

  /** The direction to an element, and another one for the case that the first leads nowhere. */
  private wayTo(selector: string) {
    return this.page.evaluate((wanted) => {
      const marked = document.querySelector('.pad-on');
      const target = document.querySelector(wanted);
      if (!marked || !target) return 'gone';
      if (marked === target) return 'there';
      const from = marked.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const middle = ({ left, top, width, height }: DOMRect) => [left + width / 2, top + height / 2] as const;
      const [fromX, fromY] = middle(from);
      const [toX, toY] = middle(to);
      const vertical = toY > fromY ? ('dpadDown' as const) : ('dpadUp' as const);
      const horizontal = toX > fromX ? ('dpadRight' as const) : ('dpadLeft' as const);
      const isBeside =
        Math.min(from.bottom, to.bottom) - Math.max(from.top, to.top) > 0.5 * Math.min(from.height, to.height);
      const memory = window as { markedBefore?: Element };
      const hasMoved = memory.markedBefore !== marked;
      memory.markedBefore = marked;
      return {
        direction: isBeside ? horizontal : vertical,
        other: isBeside ? vertical : horizontal,
        hasMoved,
        name: (marked as HTMLElement).dataset.key ?? marked.ariaLabel ?? marked.textContent ?? '',
      };
    }, selector);
  }
}
