// Several fingers on a touch screen. Playwright itself only knows a single tap.
import type { Page } from 'playwright-core';

export interface Finger {
  id: number;
  x: number;
  y: number;
}

export async function connectFingers(page: Page) {
  const session = await page.context().newCDPSession(page);
  const dispatch = (type: 'touchStart' | 'touchMove' | 'touchEnd', fingers: Finger[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: fingers });
  return {
    press: (...fingers: Finger[]) => dispatch('touchStart', fingers),
    move: (...fingers: Finger[]) => dispatch('touchMove', fingers),
    /** Lifts fingers. The given ones stay on the screen. */
    lift: (...remaining: Finger[]) => dispatch('touchEnd', remaining),
  };
}
