// Headless Chrome with the real graphics card, for tests and screenshots.
import { type Browser, chromium, type Page } from 'playwright-core';

/**
 * Captures the mouse only inside the page. Chrome without a window would otherwise ask the operating system for it, and
 * the real pointer of the person at this computer would stop or jump.
 */
const PRETEND_POINTER_LOCK = `(() => {
  let captured = null;
  const change = (element) => {
    if (element === captured) return;
    captured = element;
    setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')));
  };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => captured });
  Document.prototype.exitPointerLock = () => change(null);
  Element.prototype.requestPointerLock = async function () { change(this); };
})()`;

/**
 * A real gamepad of the person at this computer would play along in every test, and the game would make it rumble. A
 * virtual one, see virtual-pad.ts, is set on the object itself and therefore comes first.
 */
const HIDE_REAL_PADS = `Navigator.prototype.getGamepads = () => [null, null, null, null];`;

/**
 * Starts the browser. The sound is always off.
 * @param vsync keeps the game loop at the frame rate of the display, as for a player (for end-to-end tests)
 * @param extraArgs further command line arguments for Chrome
 */
export async function launch(vsync = false, extraArgs: string[] = []): Promise<Browser> {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--use-angle=metal',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      ...(vsync ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync']),
      '--mute-audio',
      '--allow-file-access-from-files',
      ...extraArgs,
    ],
  });
  const newContext = browser.newContext.bind(browser);
  // browser.newPage comes through here as well
  browser.newContext = async (options) => {
    const context = await newContext(options);
    await context.addInitScript(PRETEND_POINTER_LOCK);
    await context.addInitScript(HIDE_REAL_PADS);
    return context;
  };
  return browser;
}

/** Collects the errors and warnings of a page. The tests expect none at the end. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}\n${error.stack ?? ''}`));
  page.on('console', (message) => {
    const type = message.type();
    if (type === 'error' || type === 'warning') errors.push(`${type}: ${message.text()}`);
  });
  return errors;
}
