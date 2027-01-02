// Talking to an open page of the game. The page offers its insides as the globals `game`, `session` and `sound`.
import type { Frame, Page } from 'playwright-core';

/** Where a game is: in a page of its own, or in one half of a divided screen. */
export type View = Page | Frame;

/** Keyboard, mouse and gamepads belong to the page around both halves. */
export const pageOf = (view: View): Page => ('mainFrame' in view ? view : view.page());

/**
 * Waits end after this time. A computer with other work to do draws only a few pictures per second, and everything takes
 * longer then. A test that passes never waits this long, so the limit costs nothing.
 */
export const PATIENCE_MS = 40_000;
/** How often a condition is looked at. */
const POLLING_MS = 30;

export const evaluate = <T>(page: View, expression: string) => page.evaluate(expression) as Promise<T>;

/** Waits until an expression is true in the page. A failure tells which one it was. */
export async function waitUntil(page: View, condition: string, timeout = PATIENCE_MS) {
  try {
    await page.waitForFunction(condition, undefined, { timeout, polling: POLLING_MS });
  } catch (cause) {
    throw new Error(`${(cause as Error).message.split('\n')[0]} It waited for ${condition}`, { cause });
  }
}

/** Gives something that need not happen a little time. Returns whether it has happened. */
export const comesTrue = (page: View, condition: string, timeout: number) =>
  waitUntil(page, condition, timeout).then(
    () => true,
    () => false,
  );

/** Sends a developer command to the server: moves the bee, sets its values, starts tasks, brings animals. */
export const sendDev = (page: View, command: object) =>
  evaluate(page, `game.net.send(${JSON.stringify({ t: 'dev', ...command })})`);

/** Holds a key down until a condition is true. */
export async function holdKey(page: View, key: string, condition: string) {
  const { keyboard } = pageOf(page);
  await keyboard.down(key);
  try {
    await waitUntil(page, condition);
  } finally {
    await keyboard.up(key);
  }
}

/** The ring of timed work is in its bright zone. */
export const IS_BRIGHT = `!!document.querySelector('.prompt.now')`;
/** One well-timed press: holds the use key and lets go when the ring says so. */
export const releaseInBrightZone = (page: Page) => holdKey(page, 'KeyE', IS_BRIGHT);

/** Moves a slider and fires its input event. */
export const setSlider = (page: Page, label: string, value: number) =>
  page.getByLabel(label, { exact: true }).evaluate((slider, newValue) => {
    (slider as HTMLInputElement).value = String(newValue);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);

declare const game: any;
declare const session: any;

/** What a failed step prints: task, place, load, enemies and messages on the screen. */
export const describeGame = (view: View) =>
  // a half has the same method
  (view as Page)
    .evaluate(() => {
      const status = (window as any).session?.status;
      if (!(window as any).game?.self) return JSON.stringify({ status });
      const { self, guide, assist, threats, input, predictor } = game;
      return JSON.stringify({
        name: self.id,
        status: session.status,
        mode: self.mode,
        action: self.act,
        position: [self.x, self.y, self.z].map((value: number) => Number(value.toFixed(1))),
        surface: [predictor.body.tag, predictor.body.ref],
        task: guide.duty?.k,
        taskStep: guide.step?.messageKey,
        taskFlower: guide.step?.flower,
        distanceToTask: guide.far,
        hint: self.hint,
        hintTarget: self.hintTarget,
        load: [self.nectar, self.water, self.pollen, self.resin, self.flags],
        energy: self.energy,
        assist: [assist.busy, assist.spot?.id, assist.foe?.distance],
        threats: threats.list.length,
        buttons: input.buttons,
        inputEnabled: input.enabled,
        toasts: [...document.querySelectorAll('.toast')].map((toast) => toast.textContent),
      });
    })
    .catch(() => '?');
