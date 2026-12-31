// Counting visits: it is on from the beginning, a no ends it for good and removes what was stored, and the note covers
// no button. The game runs under the name of the public site, but the name leads to a server of the test, and stand-ins
// answer for Google and PostHog, so no real visit is ever counted.
// Silent, opens no window. First: npm run build
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { launch } from '../../scripts/browser.ts';
import { server } from '../../scripts/stage.ts';
import { HAS_JOINED } from './lib/conditions.ts';
import { evaluate } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, openPage, PHONE, type Screen } from './lib/test-game.ts';
import { ENGLISH, en, TURKISH } from './lib/texts.ts';

const SITE = 'colonyte.com';
const GOOGLE = /^https:\/\/[^/]*(google|googletagmanager|google-analytics)\.com\//;
/** Our own server passes these on to PostHog. The server of the test would refuse them. */
const MILESTONES = /\/api\/milestone$/;
const QUESTION = 'section.consent';
/** Stands for the script of Google: leaves the cookie and sends one request, which the content policy has to allow. */
const STAND_IN = `document.cookie='_ga=test;path=/;domain=.${SITE}';document.cookie='_ga_TEST=test;path=/';
fetch('https://region1.google-analytics.com/g/collect?v=2',{method:'POST',mode:'no-cors'});window.standIn=true`;
const TIMEOUT_MS = 12_000;
const POLLING_MS = 50;
const LANDSCAPE: Screen = { width: 844, height: 390, touch: true, density: 2 };

limitTime(80);
mkdirSync('.shots', { recursive: true });
const report = new Report();
const game = await server({ LIMIT_IP: '50' });
const browser = await launch(true, [
  // requests of a page that is closing slip past the stand-ins: no other name leads anywhere
  `--host-resolver-rules=MAP ${SITE} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`,
  `--unsafely-treat-insecure-origin-as-secure=http://${SITE}:${game.port}`,
]);
interface PosthogEvent {
  event: string;
  distinct_id: string;
  properties: Record<string, unknown>;
}
const allErrors: string[][] = [];

async function visit(screen: Screen, { host = SITE, locale = ENGLISH, path = '/' } = {}) {
  const { page, errors } = await openPage(browser, screen, { locale });
  allErrors.push(errors);
  const requests: string[] = [];
  await page.context().route(GOOGLE, (route) => {
    requests.push(route.request().url());
    return route.fulfill({ contentType: 'text/javascript', body: STAND_IN });
  });
  const events: PosthogEvent[] = [];
  await page.context().route(MILESTONES, (route) => {
    events.push(JSON.parse(route.request().postData()!));
    return route.fulfill({ status: 204 });
  });
  await page.goto(`http://${host}:${game.port}${path}`);
  await page.waitForSelector('.btn.go');
  return { page, requests, events };
}

/** Waits for a condition from outside: the content policy of the page forbids the usual way of the test tools. */
async function waitUntil(page: Page, condition: string) {
  for (const end = Date.now() + TIMEOUT_MS; Date.now() < end; await page.waitForTimeout(POLLING_MS))
    if (await evaluate(page, `!!(${condition})`)) return;
  throw new Error(`waited in vain for ${condition}`);
}

async function join(page: Page, name: string) {
  await page.fill('#name', name);
  await page.click('.btn.go');
  await waitUntil(page, HAS_JOINED);
}

/** Everything that the page has handed over to Google: name of the event and values. */
const handedOver = (page: Page) =>
  evaluate<[string, string, Record<string, unknown>][]>(page, '(window.dataLayer??[]).map(entry=>[...entry])');
const googleCookies = async (page: Page) =>
  (await page.context().cookies()).filter(({ name }) => name.startsWith('_ga')).map(({ name }) => name);

/** Buttons, fields and links of the start screen that lie under the question. */
const coveredControls = (page: Page) =>
  page.evaluate((selector) => {
    const question = document.querySelector(selector)!.getBoundingClientRect();
    const outside =
      question.left < 0 || question.top < 0 || question.right > innerWidth || question.bottom > innerHeight;
    const covered = [...document.querySelectorAll('#menu :is(button, input, a, h1)')].filter((control) => {
      const box = control.getBoundingClientRect();
      const isApart =
        box.right <= question.left ||
        box.left >= question.right ||
        box.bottom <= question.top ||
        box.top >= question.bottom;
      return box.width > 0 && !isApart;
    });
    return [...(outside ? ['outside the screen'] : []), ...covered.map((control) => control.textContent || control.id)];
  }, QUESTION);

await report.step('the counting is on before the answer, without private values; OK keeps it on', async () => {
  const { page, requests, events } = await visit(DESKTOP, { path: '/?with=SECRET&utm_source=test' });
  await page.waitForSelector(QUESTION);
  await waitUntil(page, 'window.ready');
  await waitUntil(page, 'window.standIn');
  assert.ok(events.some(({ event }) => event === 'visit'));
  await page.getByRole('button', { name: en.menu.consentYes, exact: true }).click();
  assert.equal(await page.locator(QUESTION).count(), 0);
  await join(page, 'Hidden Name');
  await waitUntil(page, `dataLayer.some(entry=>entry[1]==='join_game')`);
  const entries = await handedOver(page);
  const config = entries.find(([command]) => command === 'config')!;
  assert.equal(config[2].page_location, `http://${SITE}:${game.port}/?utm_source=test`);
  assert.equal(config[2].allow_google_signals, false);
  assert.deepEqual(entries.find(([, name]) => name === 'join_game')![2], { side: 'bee' });
  assert.doesNotMatch(JSON.stringify(entries), /Hidden Name|SECRET/);
  assert.ok(
    requests.some((url) => url.includes('/g/collect')),
    'the content policy blocks the data',
  );

  await page.waitForTimeout(6500);
  // requests of a page that is already closing are invisible to the test tools
  await evaluate(page, `dispatchEvent(new Event('pagehide'))`);
  await page.waitForTimeout(100);
  await page.reload();
  await page.waitForSelector('.btn.go');
  await waitUntil(page, 'window.standIn');
  const names = events.map(({ event }) => event);
  for (const name of ['visit', 'game_ready', 'join_game', 'play_time'])
    assert.ok(names.includes(name), `${name} is missing in ${names}`);
  assert.doesNotMatch(JSON.stringify(events), /Hidden Name|SECRET/);
  assert.equal(new Set(events.map((event) => event.distinct_id)).size, 1);
  assert.ok(events.every(({ properties }) => properties.$process_person_profile === false));
  const visits = events.filter(({ event }) => event === 'visit');
  assert.deepEqual(
    visits.map(({ properties }) => properties.is_returning),
    [false, true],
  );
  assert.equal(await page.locator(QUESTION).count(), 0);
  await page.goto(`http://${SITE}:${game.port}/guide/`);
  await waitUntil(page, 'window.standIn');
});

await report.step('no: it ends at once and stays off; the settings can change it', async () => {
  const { page, requests, events } = await visit(DESKTOP);
  await waitUntil(page, 'window.ready&&window.standIn');
  await page.getByRole('button', { name: en.menu.consentNo, exact: true }).click();
  assert.equal(await page.locator(QUESTION).count(), 0);
  assert.deepEqual(await googleCookies(page), []);
  assert.equal(await evaluate(page, `localStorage.getItem('colonyte.visitor')`), null);
  await page.waitForTimeout(300);
  requests.length = 0;
  events.length = 0;
  await page.reload();
  await page.waitForSelector('.btn.go');
  await waitUntil(page, 'window.ready');
  assert.equal(await page.locator(QUESTION).count(), 0);
  assert.deepEqual([requests, events], [[], []]);

  await page.getByRole('button', { name: en.pause.settings, exact: true }).click();
  await page.getByRole('tab', { name: en.settings.tabInterface }).click();
  const usage = page.getByRole('switch', { name: en.settings.usage, exact: true });
  assert.equal(await usage.getAttribute('aria-checked'), 'false');
  await usage.click();
  await waitUntil(page, 'window.standIn');
  assert.notDeepEqual(await googleCookies(page), []);
  await usage.click();
  assert.deepEqual(await googleCookies(page), []);
  assert.equal(await evaluate(page, `localStorage.getItem('colonyte.visitor')`), null);
  assert.equal(await evaluate(page, `Object.keys(window).some(key=>key.startsWith('ga-disable')&&window[key])`), true);
});

await report.step('the question covers no control and disappears with the start screen', async () => {
  const visits = [
    { name: 'desktop', screen: DESKTOP },
    { name: 'laptop', screen: { width: 1366, height: 768 } },
    { name: 'phone', screen: PHONE },
    { name: 'small-phone', screen: { width: 360, height: 640, touch: true } },
    { name: 'low-phone', screen: { width: 375, height: 667, touch: true } },
    { name: 'landscape', screen: LANDSCAPE },
  ];
  await Promise.all(
    visits.map(async ({ name, screen }) => {
      const { page } = await visit(screen, { locale: TURKISH });
      await page.getByRole('link', { name: 'PostHog' }).waitFor();
      await page.waitForTimeout(900);
      await page.screenshot({ path: `.shots/consent-${name}.png` });
      assert.deepEqual(await coveredControls(page), [], name);
      if (name !== 'phone') return;
      await join(page, 'Tester');
      await page.locator(QUESTION).waitFor({ state: 'hidden' });
    }),
  );
});

await report.step('other addresses never ask and never count', async () => {
  const { page, requests, events } = await visit(DESKTOP, { host: '127.0.0.1' });
  await page.waitForTimeout(500);
  assert.equal(await page.locator(QUESTION).count(), 0);
  assert.deepEqual([requests, events], [[], []]);
});

assert.deepEqual([...new Set(allErrors.flat())], []);
await Promise.all([browser.close(), game.close()]);
report.finish();
