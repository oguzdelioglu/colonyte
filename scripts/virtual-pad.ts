// A gamepad that exists only inside a page, for tests and pictures. The game reads it like a real one.
import type { Page } from 'playwright-core';
import { PAD_BUTTONS, type PadButton } from '../client/src/game/pad-maps.ts';

/** Names under which browsers know some gamepads. */
export const PAD_IDS = {
  xbox: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)',
  playstation: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
  switch: 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)',
  unknown: 'USB Gamepad (Vendor: 0079 Product: 0011)',
} as const;

/** The first axis of each stick. */
const STICKS = { left: 0, right: 2 } as const;
/** A press lasts so many frames, and so does the pause after it: the game looks at the pad once in every frame. */
const PRESS_FRAMES = 3;

/** Takes the place of the real pads of this computer. */
const INSTALL = `(() => {
  const slots = [null, null, null, null];
  const button = (value) => ({ value, pressed: value > 0.5, touched: value > 0 });
  navigator.getGamepads = () =>
    slots.map((pad) => pad && { ...pad, axes: [...pad.axes], buttons: pad.buttons.map(button) });
  window.virtualPads = slots;
  window.rumbles = 0;
})()`;

interface PadOptions {
  /** '': the browser does not know the order of the buttons. */
  mapping?: 'standard' | '';
  buttons?: number;
  /** Values of the axes at rest. */
  axes?: number[];
}

export class VirtualPad {
  private readonly page: Page;
  private readonly index: number;

  /** index: the number of the pad, when there are several. */
  constructor(page: Page, index = 0) {
    this.page = page;
    this.index = index;
  }

  /** Has to run before the page opens. */
  static install(page: Page) {
    return page.addInitScript(INSTALL);
  }

  /** Connects the pad. */
  async plug(id: string = PAD_IDS.xbox, options: PadOptions = {}) {
    const { mapping = 'standard', buttons = PAD_BUTTONS.length + 1, axes = [0, 0, 0, 0] } = options;
    await this.page.evaluate(
      ([index, pad, count]) => {
        const slots = (window as any).virtualPads;
        const playEffect = async () => {
          (window as any).rumbles++;
        };
        slots[index] = {
          ...pad,
          index,
          connected: true,
          buttons: Array.from({ length: count }, () => 0),
          vibrationActuator: { playEffect },
        };
      },
      [this.index, { id, mapping, axes }, buttons] as const,
    );
    await this.waitFrames();
  }

  async unplug() {
    await this.page.evaluate((index) => {
      (window as any).virtualPads[index] = null;
    }, this.index);
    await this.waitFrames();
  }

  /** Sets a button by its name or its number, 0..1. */
  set(button: PadButton | number, value: number) {
    const number = typeof button === 'number' ? button : PAD_BUTTONS.indexOf(button);
    return this.page.evaluate(
      ([index, at, level]) => {
        (window as any).virtualPads[index].buttons[at] = level;
      },
      [this.index, number, value] as const,
    );
  }

  setAxis(axis: number, value: number) {
    return this.page.evaluate(
      ([index, at, level]) => {
        (window as any).virtualPads[index].axes[at] = level;
      },
      [this.index, axis, value] as const,
    );
  }

  /** Pushes a stick. Right and down are positive, as in the browser. */
  async push(stick: keyof typeof STICKS, x: number, y: number) {
    await this.setAxis(STICKS[stick], x);
    await this.setAxis(STICKS[stick] + 1, y);
  }

  /** Presses the buttons one after the other. */
  async press(...buttons: (PadButton | number)[]) {
    for (const button of buttons) {
      await this.set(button, 1);
      await this.waitFrames();
      await this.set(button, 0);
      await this.waitFrames();
    }
  }

  async hold(button: PadButton | number, milliseconds: number) {
    await this.set(button, 1);
    await this.page.waitForTimeout(milliseconds);
    await this.set(button, 0);
    await this.waitFrames();
  }

  waitFrames(count = PRESS_FRAMES) {
    return this.page.evaluate(
      (frames) =>
        new Promise<void>((resolve) => {
          let left = frames;
          const next = () => (left-- > 0 ? requestAnimationFrame(next) : resolve());
          next();
        }),
      count,
    );
  }
}
