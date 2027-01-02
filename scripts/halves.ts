// Two people at one screen, for tests and pictures: the page /couch/ as if both had sat down in front of it before.
import type { Frame, Page } from 'playwright-core';
import type { CouchRecord } from '../client/src/couch/record.ts';
import type { Seat } from '../client/src/game/seat.ts';

/** The names of the two players. */
const NAMES = { name: 'Maya', '2.name': 'Elif', who2: '2' };

interface Sitting {
  /** The halves that are open. */
  halves?: Seat[];
  isTv?: boolean;
  /** Both have seen the tour of the screen. */
  knowsTour?: boolean;
}

/** A script that has to run before the page opens. The first player has the keyboard, the second one waits for a gamepad. */
export function sitDown({ halves = [1, 2], isTv = false, knowsTour = false }: Sitting = {}): string {
  const record: CouchRecord = { halves, keyboard: 1, pads: {}, isSwapped: false, screen: '' };
  const values = { ...NAMES, tv: isTv ? '1' : '', ...(knowsTour ? { tour: '1', '2.tour': '1' } : {}) };
  return `sessionStorage.setItem('colonyte.couch', '${JSON.stringify(record)}');
    for (const [key, value] of Object.entries(${JSON.stringify(values)})) localStorage.setItem('colonyte.' + key, value);`;
}

/** One half of the screen, as soon as it is there. */
export async function halfOf(page: Page, seat: Seat): Promise<Frame> {
  for (;;) {
    const half = page.frames().find((frame) => frame.url().includes(`seat=${seat}`));
    if (half) return half;
    await page.waitForTimeout(20);
  }
}
