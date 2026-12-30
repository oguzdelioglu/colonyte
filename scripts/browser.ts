// Headless Chrome with the real graphics card, for tests and screenshots.
import { type Browser, chromium, type Page } from 'playwright-core';

/**
 * Starts the browser. The sound is always off.
 * @param vsync keeps the game loop at the frame rate of the display, as for a player (for end-to-end tests)
 * @param extraArgs further command line arguments for Chrome
 */
export async function launch(vsync = false, extraArgs: string[] = []): Promise<Browser> {
  return chromium.launch({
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
