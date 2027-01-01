// Finding the way in the hive: whether the goal is on this side of the comb, on the other side or on another comb. The pin,
// the card of the task and the map of the combs say the same. At a computer and on a phone. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { COMB, HIVE } from '../../shared/world.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { cellAt, MEADOW, standAt, standOnCell } from './lib/standing.ts';
import { DESKTOP, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

limitTime();
const report = new Report();
const testGame = await TestGame.start();

/** The player climbs on the right side of the middle comb, near the front edge. */
const HERE = cellAt(3, 47, 44);
/** Goals on all kinds of sides. */
const ON_THIS_SIDE = cellAt(3, 44, 32);
const BEHIND = cellAt(2, 44, 40);
const ON_THE_RIGHT = cellAt(4, 40, 36);
const ON_THE_LEFT_FAR = cellAt(0, 44, 36);
/** The same place as HERE, on the other side of the wax. */
const THERE = cellAt(2, 47, 44);

/** The pin of the goal and the place in the card of the task. */
const PIN = `document.querySelector('.mk.goal')`;
const CARD = `document.querySelector('.duty .far')?.textContent`;
/** Colours of the map of the hive: the combs, and the side with the goal. */
const WAX = [168, 116, 42];
const GOAL = [255, 207, 90];

/** Gives the player a goal in a cell. The step is written here, so that the cell can be chosen. */
const lookFor = (page: Page, cell: number) =>
  evaluate(
    page,
    `void(game.guide.plan=()=>({messageKey:'steps.larva',target:game.guide.finder.cellPoint(${cell}),radius:0,cell:${cell}}))`,
  );
const leaveTheHive = (page: Page) =>
  evaluate(page, `void(game.guide.plan=()=>({messageKey:'steps.leaveHive',target:game.world.gate(-8),radius:0}))`);

/** Pixels of a colour on the small map, as a share of all. */
const shareOnMap = (page: Page, [red, green, blue]: number[]) =>
  evaluate<number>(
    page,
    `(()=>{const{width,height}=document.querySelector('.minimap canvas');
      // a copy, because Chrome complains about a canvas that is read again and again
      const copy=new OffscreenCanvas(width,height).getContext('2d');
      copy.drawImage(document.querySelector('.minimap canvas'),0,0);
      const{data}=copy.getImageData(0,0,width,height);
      let found=0;
      for(let i=0;i<data.length;i+=4)
        if(Math.abs(data[i]-${red})+Math.abs(data[i+1]-${green})+Math.abs(data[i+2]-${blue})<24)found++;
      return found/(data.length/4)})()`,
  );

/** The pin is hollow, turns around the edge of a comb and says where the goal is. So does the card. */
async function leadsAround(page: Page, place: string) {
  await waitUntil(page, `${PIN}?.classList.contains('around')&&${PIN}.textContent.includes(${JSON.stringify(place)})`);
  await waitUntil(page, `${CARD}?.includes(${JSON.stringify(place)})`);
  const { x, y, z } = await evaluate<{ x: number; y: number; z: number }>(
    page,
    `(({x,y,z})=>({x,y:y-game.world.hiveY,z}))([...game.guide.marks.values()].find(({kind})=>kind==='goal').detour)`,
  );
  const isBesideTheWax = Math.abs(z - HIVE.z) >= COMB.halfZ || y < COMB.top - COMB.rows * COMB.row;
  assert.ok(isBesideTheWax, `the pin stands at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`);
}
/** The golden pin of always. It only names another comb. */
async function pointsAtIt(page: Page, comb = '') {
  const others = Object.values(en.combs).filter((place) => place !== comb);
  const names = (words: string, places: string[]) =>
    `[${places.map((place) => messagePattern(place)).join()}].some((place)=>place.test(${words}))`;
  await waitUntil(page, `${PIN}&&!${PIN}.classList.contains('around')`);
  // the card follows a moment later
  for (const words of [`${PIN}.textContent`, CARD]) {
    await waitUntil(page, `!${names(words, others)}`);
    if (comb) await waitUntil(page, names(words, [comb]));
  }
}

async function open(screen: Screen) {
  const page = await testGame.openFitPlayer(screen);
  await sendDev(page, { taught: 1, clear: 1, duty: 'feed', wx: 'clear' });
  return page;
}
const pages = await Promise.all([open(DESKTOP), open(PHONE)]);

for (const [index, name] of (['computer', 'phone'] as const).entries()) {
  const page = pages[index]!;
  const story = report.story(name, () => [page]);
  await story('a goal on this side has the golden pin', async () => {
    await standOnCell(page, HERE);
    await lookFor(page, ON_THIS_SIDE);
    await pointsAtIt(page);
  });
  await story('a goal on the other side: the pin stands at the edge of the comb and says so', async () => {
    await lookFor(page, BEHIND);
    await leadsAround(page, en.combs.behind);
    const { width } = index ? PHONE : DESKTOP;
    for (const part of ['.mk.goal .l', '.mk.goal .d']) {
      const { left, right } = await page.locator(part).evaluate((element) => element.getBoundingClientRect());
      assert.ok(left >= 0 && right <= width, `${part} reaches from ${left} to ${right}`);
    }
  });
  await story('the small map shows the combs from above, with the side of the goal in gold', async () => {
    assert.ok((await shareOnMap(page, WAX)) > 0.02, 'the combs');
    assert.ok((await shareOnMap(page, GOAL)) > 0.002, 'the side of the goal');
  });
  await story('once the bee is on that side, the pin is golden again', async () => {
    await standOnCell(page, THERE);
    await lookFor(page, BEHIND);
    await pointsAtIt(page);
  });
  await story('the other combs are called by their place, and the far side of them as well', async () => {
    await standOnCell(page, HERE);
    await lookFor(page, ON_THE_RIGHT);
    // across the gap, without wax in between
    await pointsAtIt(page, en.combs.right);
    await lookFor(page, ON_THE_LEFT_FAR);
    await leadsAround(page, en.combs.farSide.replace('{comb}', en.combs.left));
  });
  await story('the way out is called so', async () => {
    await standOnCell(page, THERE);
    await leaveTheHive(page);
    await waitUntil(page, `${PIN}?.textContent.includes(${JSON.stringify(en.status.exit)})`);
  });
  await story('outside the small map shows the meadow', async () => {
    await standAt(page, { x: MEADOW.x + 90 * index, z: MEADOW.z });
    await waitUntil(page, `!game.guide.way`);
    assert.ok((await shareOnMap(page, WAX)) < 0.01);
  });
}

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
