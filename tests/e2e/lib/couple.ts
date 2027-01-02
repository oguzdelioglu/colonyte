// Two players of one party, each on a page of their own, who do something together from its start to its end. Shared by the
// tests of the work for two and of the contests.
import type { Page } from 'playwright-core';
import { Mode } from '../../../shared/actions.ts';
import type { JointPart, JointTask } from '../../../shared/joint.ts';
import { hasTask, inMode } from './conditions.ts';
import { evaluate, sendDev, waitUntil } from './page.ts';
import { HEALTHY, hoverAt, MEADOW, type Spot } from './standing.ts';
import { DESKTOP, type TestGame } from './test-game.ts';

/** An ordinary task, which waits while the two do something together. */
const WORK = 'visit';
/** Both hover so far apart above the meadow before something begins, in cm. */
const APART = 30;
const HEIGHT = 22;
/** From here on a place counts as reached. */
const REACHED = 14;

type Offset = readonly [number, number, number];

/** Keeps the text of every announcement, because each of them stays for a few seconds only. */
const REMEMBER_ANNOUNCEMENTS = `(()=>{
  window.told=[];
  const stage=document.querySelector('.fests');
  new MutationObserver(()=>{for(const one of stage.querySelectorAll('.fest'))window.told.push(one.innerText)})
    .observe(stage,{childList:true});
})()`;

/** One of the announcements since the task began had this text. */
export const hasBeenTold = (text: string) =>
  `window.told.some((announcement)=>announcement.includes(${JSON.stringify(text)}))`;

export const hasPart = (...parts: JointPart[]) => `${JSON.stringify(parts)}.includes(game.guide.duty.part)`;
/** At least so much is done. */
export const hasDone = (count: number) => `game.guide.duty.n>=${count}`;

export class Couple {
  readonly ada: Page;
  readonly bora: Page;
  readonly pages: readonly [Page, Page];

  private constructor(ada: Page, bora: Page) {
    this.ada = ada;
    this.bora = bora;
    this.pages = [ada, bora];
  }

  /** Two grown bees who know the lessons. */
  static async open(testGame: TestGame) {
    const open = async (name: string, query = '') => {
      const page = await testGame.openPage(DESKTOP);
      await page.goto(`${testGame.stage.url}/?auto=${name}&q=low${query}`);
      await waitUntil(page, `window.ready===true&&window.game&&game.joined&&game.self`);
      await sendDev(page, { set: HEALTHY, taught: 1, duty: WORK });
      await evaluate(page, REMEMBER_ANNOUNCEMENTS);
      return page;
    };
    const ada = await open('Ada');
    const bora = await open('Bora', `&with=${await evaluate<string>(ada, 'session.inv')}`);
    const couple = new Couple(ada, bora);
    await couple.bothSee('game.party.mates.length===1');
    return couple;
  }

  bothSee(condition: string) {
    return Promise.all(this.pages.map((page) => waitUntil(page, condition)));
  }

  other(page: Page): Page {
    return page === this.ada ? this.bora : this.ada;
  }

  /** The one who has one of these parts, and the other one. */
  async whoHas(...parts: JointPart[]): Promise<[Page, Page]> {
    const waiting = this.pages.map((page) => waitUntil(page, hasPart(...parts)).then(() => page));
    const page = await Promise.any(waiting);
    return [page, this.other(page)];
  }

  /** Both hover above the meadow, nobody is hunting them, and the task begins. */
  async begin(task: JointTask) {
    const places: Spot[] = this.pages.map((_page, index) => ({ x: MEADOW.x + index * APART, z: MEADOW.z }));
    await Promise.all(this.pages.map((page, index) => hoverAt(page, places[index]!, HEIGHT)));
    await sendDev(this.ada, { joint: task, clear: 1 });
    await this.bothSee(hasTask(task));
    for (const page of this.pages) await evaluate(page, 'window.told.length=0');
  }

  /** The reward is announced to both, and each of them has a task of their own again. */
  async checkEnd(...texts: [adas: string, boras: string]) {
    await this.bothSee('game.guide.duty.mate===undefined');
    await Promise.all(this.pages.map((page, index) => waitUntil(page, hasBeenTold(texts[index]!))));
  }

  /** To the place where the task wants this player to be, `offset` beside it. */
  async toPlace(page: Page, [dx, dy, dz]: Offset = [0, 0, 0]) {
    const [x, y, z] = await evaluate<[number, number, number]>(page, 'game.guide.duty.at');
    await this.flyTo(page, [x + dx, y + dy, z + dz]);
  }

  /** Both to their place, one on each side of it. */
  sideBySide(distance: number, height = 0) {
    return Promise.all(
      this.pages.map((page, index) => this.toPlace(page, [(index ? -distance : distance) / 2, height, 0])),
    );
  }

  async flyTo(page: Page, [x, y, z]: Offset) {
    await sendDev(page, { set: { energy: 90, hp: 100, heat: 36 }, tp: [x, y, z] });
    await waitUntil(
      page,
      `${inMode(Mode.fly)}&&Math.hypot(game.self.x-(${x}),game.self.y-(${y}),game.self.z-(${z}))<${REACHED}`,
    );
  }
}
