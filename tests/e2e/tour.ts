// The tour of the screen: a new player gets it once, on a phone and on a computer; every light lies on something, every
// bubble is on the screen and beside its light; the pause window starts it again. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { HAS_JOINED, PAGE_IS_READY, VEIL_IS_GONE } from './lib/conditions.ts';
import { evaluate, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, joinFromMenu, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en, TURKISH, tr } from './lib/texts.ts';

const SIDEWAYS: Screen = { width: 740, height: 340, touch: true };
const IS_OPEN = `!!document.querySelector('.tour .greeting')`;
const IS_CLOSED = `!document.querySelector('.tour')`;
const SEEN = `localStorage.getItem('colonyte.tour')`;
/** The light needs this long to reach the next part. */
const GLIDE_MS = 480;

limitTime(80);
const report = new Report();
const testGame = await TestGame.start();

async function begin(screen: Screen, name: string, locale?: string) {
  const page = await testGame.openPage(screen, { hasTour: true, ...(locale ? { locale } : {}) });
  await page.goto(`${testGame.stage.url}/?q=low`);
  await waitUntil(page, PAGE_IS_READY, 30_000);
  if (screen.touch) {
    // a click would be one of a mouse, and the game would show its keys
    await page.fill('#name', name);
    await page.tap('.btn.go');
    await waitUntil(page, HAS_JOINED, 15_000);
  } else await joinFromMenu(page, name);
  await waitUntil(page, IS_OPEN, 15_000);
  return page;
}

/** What is wrong with the page of the tour that is open. */
const faults = (page: Page) =>
  page.evaluate(() => {
    const bubble = document.querySelector('.tour-bubble')!.getBoundingClientRect();
    const light = document.querySelector('.tour-light')!;
    const lit = light.getBoundingClientRect();
    const found: string[] = [];
    if (bubble.left < 0 || bubble.top < 0 || bubble.right > innerWidth || bubble.bottom > innerHeight)
      found.push('the bubble leaves the screen');
    if (light.classList.contains('none')) return found;
    if (lit.width < 20 || lit.height < 20) found.push('the light is empty');
    const isApart =
      bubble.right <= lit.left || bubble.left >= lit.right || bubble.bottom <= lit.top || bubble.top >= lit.bottom;
    if (!isApart) found.push('the bubble covers what it explains');
    return found;
  });

/** Goes through all stops and returns their titles. */
async function walkThrough(page: Page, next: () => Promise<unknown>) {
  const titles: string[] = [];
  for (let round = 0; round < 12; round++) {
    await next();
    if (await evaluate(page, IS_CLOSED)) return titles;
    await page.waitForTimeout(GLIDE_MS);
    const title = await evaluate<string>(page, `document.querySelector('.tour h2').firstChild.textContent`);
    assert.deepEqual(await faults(page), [], title);
    titles.push(title);
  }
  throw new Error('the tour does not end');
}

const [computer, phone, sideways] = await Promise.all([
  begin(DESKTOP, 'Ada'),
  begin(PHONE, 'Bora', TURKISH),
  begin(SIDEWAYS, 'Cem'),
]);

await report.step('computer: keys turn the pages, afterwards the player steers', async () => {
  await waitUntil(computer, VEIL_IS_GONE);
  const titles = await walkThrough(computer, () => computer.keyboard.press('ArrowRight'));
  const { taskTitle, bodyTitle, moveTitle, workTitle, mapTitle, leagueTitle, chatTitle, sensesTitle } = en.tour;
  const expected = [taskTitle, bodyTitle, moveTitle, workTitle, mapTitle, leagueTitle, chatTitle, sensesTitle];
  assert.deepEqual(titles, expected);
  assert.equal(await evaluate(computer, SEEN), '1');
  await waitUntil(computer, 'game.input.enabled');
});

await report.step('phone, upright and sideways: a touch anywhere goes on, every button is explained', async () => {
  const [upright, across] = await Promise.all([
    walkThrough(phone, () => phone.tap('.tour .go')),
    walkThrough(sideways, () => sideways.touchscreen.tap(370, 6)),
  ]);
  assert.equal(upright.length, 10, upright.join());
  assert.equal(upright[0], tr.tour.taskTitle);
  assert.equal(across.length, 10, across.join());
  assert.equal(await evaluate(phone, `document.querySelector('#touch').hidden`), false);
  // the small map belongs to the meadow again
  await waitUntil(phone, `document.querySelector('.minimap').hidden`);
});

await report.step('the same player does not get it again, but the pause window has it', async () => {
  await computer.reload();
  await waitUntil(computer, PAGE_IS_READY, 30_000);
  await computer.click('.btn.go');
  await waitUntil(computer, `${HAS_JOINED}&&${VEIL_IS_GONE}`, 15_000);
  await computer.waitForTimeout(900);
  assert.equal(await evaluate(computer, IS_CLOSED), true);
  await computer.keyboard.press('Escape');
  // leaving the captured mouse can already have opened the window
  if (!(await computer.locator('dialog .list').count())) await computer.keyboard.press('Escape');
  await computer.getByRole('button', { name: en.pause.tour, exact: true }).click();
  await waitUntil(computer, `document.querySelector('.tour h2')?.textContent.startsWith('${en.tour.taskTitle}')`);
  assert.equal(await computer.getByRole('button', { name: en.tour.back, exact: true }).count(), 0);
  await computer.keyboard.press('Escape');
  await waitUntil(computer, IS_CLOSED);
});

assert.deepEqual(testGame.consoleErrors(), []);
await testGame.close();
report.finish();
