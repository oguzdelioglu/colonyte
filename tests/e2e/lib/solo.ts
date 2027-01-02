// A player with a grown bee who does one of the livelier tasks after the other, each from its start to its end. Only the
// ways are shortened by teleport; everything else is done with the keys.
import type { Page } from 'playwright-core';
import type { Hint } from '../../../shared/actions.ts';
import type { ScenePart } from '../../../shared/scenes.ts';
import { HAS_JOINED, hasTask, PAGE_IS_READY } from './conditions.ts';
import { hasBeenTold, hasPart, REMEMBER_ANNOUNCEMENTS } from './couple.ts';
import { comesTrue, evaluate, sendDev, type View, waitUntil } from './page.ts';
import { flyTo, HEALTHY, hoverAt, type Place, type Spot } from './standing.ts';
import { DESKTOP, type TestGame } from './test-game.ts';
import { en } from './texts.ts';

/** An ordinary task, for the time between two of them. */
const WORK = 'visit';
const HEIGHT = 22;
/** So often the player goes after something that flies or runs away. */
const MOST_TRIES = 60;
/** A short press, and the pause after it: without one, two presses would be a single long one for the server. */
const PRESS_MS = 60;
const PAUSE_MS = 80;

/** The being that the task is about, as the page draws it. Undefined while the page does not see it. */
const FOE = 'game.seen(game.guide.duty.foe?.[0])';
export const SEES_FOE = `!!${FOE}`;
export const isOffered = (hint: Hint) => `game.self.hint===${hint}`;

export class Solo {
  readonly page: Page;
  private readonly start: Spot;
  private task = '';

  private constructor(page: Page, start: Spot) {
    this.page = page;
    this.start = start;
  }

  /** `start`: there the bee is when a task begins. */
  static async open(testGame: TestGame, name: string, start: Spot) {
    const page = await testGame.openPage(DESKTOP);
    await page.goto(`${testGame.stage.url}/?auto=${name}&q=low`);
    await waitUntil(page, `${PAGE_IS_READY}&&${HAS_JOINED}`);
    await sendDev(page, { set: HEALTHY, taught: 1, duty: WORK });
    await evaluate(page, REMEMBER_ANNOUNCEMENTS);
    return new Solo(page, start);
  }

  /** Nothing hunts the bee, and the task begins. `load`: what it carries. */
  async begin(task: string, load: object = {}) {
    const { page } = this;
    this.task = task;
    await sendDev(page, { clear: 1, duty: WORK });
    await hoverAt(page, this.start, HEIGHT, load);
    await waitUntil(page, hasTask(WORK));
    await sendDev(page, { duty: task });
    await waitUntil(page, hasTask(task));
    await evaluate(page, 'window.told.length=0');
  }

  get isOver() {
    return `!(${hasTask(this.task)})`;
  }

  /** At least so much of it is done. */
  hasDone = (count: number) => `(${this.isOver}||game.guide.duty.n>=${count})`;
  /** It wants something else by now. */
  hasLeft = (...parts: ScenePart[]) => `(${this.isOver}||!${hasPart(...parts)})`;

  /** The reward is announced, and there is another task. */
  async checkEnd() {
    await waitUntil(this.page, this.isOver);
    const { title } = en.tasks.duties[this.task as keyof typeof en.tasks.duties];
    await waitUntil(this.page, hasBeenTold(title));
  }

  /** To the place where the task wants the bee to be, `offset` beside it. */
  async toPlace([dx, dy, dz]: Place = [0, 0, 0]) {
    const [x, y, z] = await evaluate<Place>(this.page, 'game.guide.duty.at');
    await flyTo(this.page, [x + dx, y + dy, z + dz]);
  }

  /** Keeps the bee there until the condition is true: the wind carries away whoever only hovers. */
  async stay(until: string) {
    for (let i = 0; i < MOST_TRIES && !(await comesTrue(this.page, until, 700)); i++) {
      const place = await evaluate<Place | null>(this.page, 'game.guide.duty.at??null');
      if (place) await flyTo(this.page, place);
    }
    await waitUntil(this.page, until);
  }

  /** The bee is so near to where the task wants it to be, in cm. */
  isWithin = (distance: number) =>
    `((at)=>!!at&&Math.hypot(at[0]-game.self.x,at[1]-game.self.y,at[2]-game.self.z)<${distance})(game.guide.duty.at)`;

  /** Flies after the being that the task is about until the condition is true. */
  async follow(until: string) {
    for (let i = 0; i < MOST_TRIES && !(await evaluate<boolean>(this.page, until)); i++) {
      const place = await this.placeOfFoe();
      if (place) await flyTo(this.page, place);
      await comesTrue(this.page, until, 300);
    }
    await waitUntil(this.page, until);
  }

  placeOfFoe() {
    return evaluate<Place | null>(this.page, `(()=>{const foe=${FOE};return foe?[foe.x,foe.y,foe.z]:null})()`);
  }
}

/** One short press of the use key, as soon as this work is offered. */
export async function press(page: View & Page, hint: Hint) {
  await waitUntil(page, isOffered(hint));
  await page.keyboard.press('KeyE', { delay: PRESS_MS });
  await page.waitForTimeout(PAUSE_MS);
}
