// The lineage of a player: the news of a level, the tree, the notebook and the look that others see, then the life card,
// the second life with the same tree, the album, and the start screen afterwards. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { Mode } from '../../shared/actions.ts';
import { HAS_JOINED, inMode, PAGE_IS_READY, showsToast, VEIL_IS_GONE } from './lib/conditions.ts';
import { evaluate, holdKey, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, hoverAboveMeadow, joinFromMenu, PHONE, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

limitTime(110);
const report = new Report();
const testGame = await TestGame.start();

/** Skill for the first level, and for the one that opens the seventh place for an ability. One skill is ten points. */
const FIRST_LEVEL = 1;
const FIRST_SKILL = 6;
const PLACE_LEVEL = 15;
const PLACE_SKILL = 1125;
/** The lavender field, where the player has not been yet, and its entry in the notebook. */
const LAVENDER = { x: -780, z: 280 };
const LAVENDER_ENTRY = 'zone:1';

const levelTitle = (level: number) => messagePattern(en.lineage.titleWithLevel, { level });
const pointsGiven = `Object.values(game.kin.tree).reduce((sum,points)=>sum+points,0)`;
const key = (name: string) => `dialog [data-key="${name}"]`;
const entry = (name: string) => `dialog [data-entry="${name}"]`;
const openTab = (page: Page, tab: string) => page.click(`dialog .tab[data-k=${tab}]`);
const isClosed = (page: Page) => waitUntil(page, `!document.querySelector('dialog')&&game.input.enabled`);
/** One of the large announcements has said this. */
const announces = (text: RegExp) =>
  `[...document.querySelectorAll('.fest.f-kin')].some(({textContent})=>${text}.test(textContent))`;

async function openLineage(page: Page) {
  await page.keyboard.press('Escape');
  await page.click('dialog .kin-way');
  await page.locator('dialog .kin-head h2').waitFor();
}
async function closeLineage(page: Page) {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await isClosed(page);
}

const [ada, bora] = await Promise.all([testGame.openPage(DESKTOP), testGame.openFitPlayer(PHONE)]);
const pages = () => [ada, bora];
ada.setDefaultTimeout(6000);
bora.setDefaultTimeout(6000);
await ada.goto(`${testGame.stage.url}/?q=low`);
await waitUntil(ada, PAGE_IS_READY, 30_000);

const story = report.story('lineage', pages);

await story('a new player has none yet, and the first level says what it is', async () => {
  assert.equal(await ada.locator('.m-ways .kin-way').isVisible(), false);
  await joinFromMenu(ada, 'Ada');
  await waitUntil(ada, VEIL_IS_GONE);
  await sendDev(ada, { set: FIT });
  await hoverAboveMeadow(ada);
  await sendDev(ada, { gain: FIRST_SKILL });
  await waitUntil(ada, showsToast(messagePattern(en.lineage.firstLevel, { level: FIRST_LEVEL })), 15_000);
});

await story('a higher level announces what it opens', async () => {
  await sendDev(ada, { gain: PLACE_SKILL });
  await waitUntil(ada, `game.kin.level===${PLACE_LEVEL}`);
  await waitUntil(ada, announces(messagePattern(en.lineage.morePlaces, { n: 7 })), 20_000);
});

await story('the tree: single points, all the others at once, and nothing back before the next life', async () => {
  await hoverAboveMeadow(ada);
  await openLineage(ada);
  await ada.getByRole('heading', { name: levelTitle(PLACE_LEVEL) }).waitFor();
  await ada.click(key('grow-wing'));
  await waitUntil(ada, 'game.kin.tree.wing===1');
  await ada.click(key('grow-wing'));
  await waitUntil(ada, 'game.kin.tree.wing===2');
  await ada.click(key('spread'));
  await waitUntil(ada, `${pointsGiven}===${PLACE_LEVEL}`);
  assert.equal(await ada.locator(key('spread')).count(), 0);
  await ada.getByText(en.lineage.takeBackLater).waitFor();
  await ada.click(key('side-hornet'));
  await ada.click(key('spread'));
  await ada.locator('dialog [data-branch=claw] small', { hasText: '5/10' }).waitFor();
});

await story('the notebook knows the season, and a new place is written down', async () => {
  await openTab(ada, 'notebook');
  await ada.locator(`${entry('season:1')}.found`).waitFor();
  assert.equal(await ada.locator(`${entry(LAVENDER_ENTRY)}.found`).count(), 0);
  await closeLineage(ada);
  // the lessons of a new player come first, so the news of the notebook wait until they are over
  await sendDev(ada, { duty: 'nectar' });
  await waitUntil(ada, showsToast(en.moments.flight), 15_000);
  await hoverAboveMeadow(ada, LAVENDER);
  await waitUntil(ada, showsToast(en.places.lavender), 15_000);
  await openLineage(ada);
  await ada.locator(`${entry(LAVENDER_ENTRY)}.found`).waitFor();
});

await story('a look is put on, and the others see it beside the name', async () => {
  await openTab(ada, 'look');
  for (const place of ['crest', 'shimmer', 'flower', 'trail']) {
    await ada.click(key(`look-${place}-1`));
    await ada.locator(`${key(`look-${place}-1`)}[aria-checked=true]`).waitFor();
  }
  assert.equal(await ada.locator(key('look-crest-3')).isDisabled(), true);
  await ada.locator('dialog .kin-preview .kin-mark svg').waitFor();
  await closeLineage(ada);
  await Promise.all([hoverAboveMeadow(ada), hoverAboveMeadow(bora, { x: 312, z: 100 })]);
  const looksAtAda = `(()=>{
    const ada=[...game.net.remotes.values()].find(({net})=>net.name==='Ada');
    const place=ada&&game.seen(ada.net.id);
    if(!place)return false;
    game.input.yaw=Math.atan2(game.self.x-place.x,game.self.z-place.z);
    game.input.pitch=0;
    const mark=[...document.querySelectorAll('.nm')].find(({textContent})=>textContent.includes('Ada'))?.querySelector('.kin-mark');
    return mark?.textContent==='${PLACE_LEVEL}'&&!!mark.querySelector('svg')&&ada.net.style>0})()`;
  await waitUntil(bora, looksAtAda);
});

await story('the life card counts the points of the life, and the tree can be planted anew', async () => {
  await sendDev(ada, { kill: 'hornet' });
  await ada.locator('.finale .kin-way').waitFor({ timeout: 9000 });
  await ada.locator('.finale .kin-way', { hasText: messagePattern(en.lineage.lifePoints) }).click();
  await openTab(ada, 'tree');
  // asks before it takes the points back
  await ada.click('dialog .kin-back');
  await ada.click('dialog .kin-back');
  await ada.locator('dialog [data-branch=wing] small', { hasText: '0/10' }).waitFor();
  for (let points = 1; points <= 3; points++) {
    await ada.click(key('grow-honey'));
    await ada.locator('dialog [data-branch=honey] small', { hasText: `${points}/10` }).waitFor();
  }
  await ada.click(key('spread'));
  await ada.locator(key('spread')).waitFor({ state: 'detached' });
  await ada.keyboard.press('Escape');
  await ada.locator('dialog').waitFor({ state: 'detached' });
  assert.equal(await ada.locator('.finale').count(), 1, 'only the window above the card closes');
});

await story('the next life begins with level, tree and look', async () => {
  await ada.click('.finale .btn.go');
  await waitUntil(ada, `!document.querySelector('.finale')&&${inMode(Mode.cell)}&&game.self.age<1`);
  await waitUntil(ada, `game.kin.level>=${PLACE_LEVEL}&&${pointsGiven}===${PLACE_LEVEL}&&game.kin.tree.honey>=3`);
  assert.ok(await evaluate(ada, 'game.kin.style>0'));
});

await story('the album keeps the card of the first life', async () => {
  await openLineage(ada);
  await openTab(ada, 'album');
  await ada.click('dialog .kin-life');
  await ada.locator('dialog canvas.photo').waitFor({ timeout: 9000 });
  await ada.getByRole('button', { name: en.lifeCard.saveImage }).waitFor();
  await ada.getByRole('button', { name: en.album.all }).click();
  await ada.locator('dialog .kin-life').waitFor();
  await closeLineage(ada);
  await holdKey(ada, 'KeyE', inMode(Mode.walk));
});

await story('the start screen shows the level and opens the same window beside the bee', async () => {
  await ada.goto(`${testGame.stage.url}/?q=low`);
  await waitUntil(ada, PAGE_IS_READY, 30_000);
  const way = ada.locator('.m-ways .kin-way');
  await way.waitFor();
  assert.match((await way.textContent())!, levelTitle(PLACE_LEVEL));
  await way.click();
  await openTab(ada, 'look');
  await ada.click(key('look-flower-0'));
  await ada.locator(`${key('look-flower-0')}[aria-checked=true]`).waitFor();
  await ada.keyboard.press('Escape');
  await ada.locator('dialog').waitFor({ state: 'detached' });
  await ada.click('.btn.go');
  await waitUntil(ada, HAS_JOINED, 15_000);
  await waitUntil(ada, `game.kin.level>=${PLACE_LEVEL}`);
});

await report.step(
  'on a phone every page opens by touch',
  async () => {
    await bora.locator('.tb.sm').last().tap();
    await bora.locator('dialog .kin-way').tap();
    for (const [tab, content] of [
      ['notebook', '.kin-total'],
      ['album', `p`],
      ['look', '.kin-preview'],
      ['tree', '.kin-tree'],
    ] as const) {
      await bora.locator(`dialog .tab[data-k=${tab}]`).tap();
      await bora.locator(`dialog .sbody ${content}`).first().waitFor();
    }
    const width = await evaluate<number>(bora, `document.querySelector('dialog .sbody').scrollWidth-innerWidth`);
    assert.ok(width <= 0, `the page is ${width} px too wide`);
    await bora.getByRole('button', { name: en.pause.back }).last().tap();
    await bora.locator('dialog .kin-way').waitFor();
  },
  () => [bora],
);

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
