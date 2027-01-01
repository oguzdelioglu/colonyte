// The game inside of an app from a store: what a browser cannot do, the app lends to the page (client/src/platform/).
// Three players, each in another app, with stand-ins for the apps. The game server has the name of the public site, which
// leads to the server of the test, and a stand-in answers for the counting, so no real visit is ever counted.
// Silent, opens no window.
import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { en as guideEn } from '../../client/src/guide/locales/en.ts';
import { PAGE_ORIGIN, SERVER_ORIGIN } from '../../scripts/stage.ts';
import type { StoreName } from '../../shared/page-version.ts';
import { callsOf, insideApp, pressBack } from './lib/app-shell.ts';
import { HAS_JOINED, PAGE_IS_READY, VEIL_IS_GONE } from './lib/conditions.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { catchMilestones, SITE, SITE_IS_HERE } from './lib/public-site.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, LANDSCAPE, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';

const VERSION = '1.2.0';
/** Skill for the tenth level of the lineage. One skill is ten points. */
const SKILL_FOR_LEVEL_10 = 500;

limitTime(80);
const report = new Report();
const testGame = await TestGame.start({ APP_ORIGINS: PAGE_ORIGIN }, [SITE_IS_HERE]);
const server = SERVER_ORIGIN.replace('127.0.0.1', SITE);

async function openApp(store: StoreName, screen: Screen) {
  const initScript = insideApp({ store, version: VERSION, server, canQuit: store === 'steam' });
  const page = await testGame.openPage(screen, { initScript });
  page.setDefaultTimeout(8000);
  const addresses: string[] = [];
  page.on('request', (request) => addresses.push(request.url()));
  const milestones = await catchMilestones(page.context());
  await page.goto(`${testGame.stage.url}/?q=low`);
  await waitUntil(page, PAGE_IS_READY, 40_000);
  /** Without a finger the game would believe that the player has gone on with a mouse. */
  const press = (button: Locator) => (screen.touch ? button.tap() : button.click());
  const join = async (name: string) => {
    await page.fill('#name', name);
    await press(page.locator('.btn.go'));
    await waitUntil(page, `${HAS_JOINED}&&${VEIL_IS_GONE}&&!menu.visible`, 15_000);
    await sendDev(page, { set: FIT });
  };
  await press(page.getByRole('button', { name: en.menu.consentYes, exact: true }));
  return { page, join, milestones, addresses };
}
const window = (page: Page) => page.locator('dialog');
const isInGame = (page: Page) => waitUntil(page, `!document.querySelector('dialog')&&game.input.enabled`);
const isChatOpen = (page: Page) => waitUntil(page, 'hud.chat.isOpen');
const sent = (page: Page, text: string) => page.locator('.ch-feed .cl', { hasText: text });
/** The last address that the app was asked to open. */
const openedOutside = async (page: Page) => (await callsOf(page, 'openPage')).at(-1)?.[0];

async function playOnComputer() {
  const { page, join, milestones, addresses } = await openApp('steam', DESKTOP);
  const story = report.story('a computer', () => [page]);

  await story('a button ends the app, and a link opens in the browser of the device', async () => {
    await page.getByRole('button', { name: en.menu.quit, exact: true }).click();
    assert.equal((await callsOf(page, 'quit')).length, 1);
    await page.locator('#menu').getByRole('link', { name: en.menu.privacy }).click();
    assert.equal(await openedOutside(page), `${server}/privacy/`);
    assert.equal(page.url(), `${testGame.stage.url}/?q=low`);
  });

  await story('the guide opens in a window, and its links outside', async () => {
    await page.locator('#menu .m-guide').first().click();
    const guide = page.frameLocator('dialog iframe');
    // the head of the page is left out here, so the first chapter is open
    await guide.locator('#toc a[aria-current]', { hasText: guideEn.sections.start }).waitFor({ state: 'attached' });
    const link = guide.locator('a[href="/terms/"]').first();
    await guide
      .locator('details', { has: page.locator('a[href="/terms/"]') })
      .first()
      .locator('summary')
      .click();
    await link.click();
    assert.equal(await openedOutside(page), `${server}/terms/`);
    await page.keyboard.press('Escape');
    await window(page).waitFor({ state: 'detached' });
  });

  await story('without an age from the device the player is asked for the year', async () => {
    await join('Ada');
    await page.keyboard.press('Enter');
    await isChatOpen(page);
    await page.keyboard.type('hello from a computer');
    await page.keyboard.press('Enter');
    await page.getByLabel(en.chat.birthYear).fill('1990');
    await page.keyboard.press('Enter');
    await sent(page, 'hello from a computer').waitFor();
    assert.deepEqual(await callsOf(page, 'age'), [[13]]);
  });

  await story('the lineage unlocks achievements, each of them once', async () => {
    await sendDev(page, { gain: SKILL_FOR_LEVEL_10 });
    await waitUntil(page, `calls.some(([name,value])=>name==='achieve'&&value==='level_10')`, 12_000);
    const names = (await callsOf(page, 'achieve')).map(([name]) => name);
    assert.equal(new Set(names).size, names.length, names.join(' '));
  });

  await story('the app brings the account back after the storage was emptied', async () => {
    const token = await evaluate<string>(page, 'session.token');
    await evaluate(page, 'localStorage.clear()');
    await page.reload();
    await waitUntil(page, PAGE_IS_READY, 30_000);
    assert.equal(await evaluate<string>(page, 'session.token'), token);
    assert.equal(await page.inputValue('#name'), 'Ada');
  });

  await story('visits are counted by the server of the game, which hears the app and its version', async () => {
    const names = milestones.map(({ event }) => event);
    for (const name of ['visit', 'game_ready', 'join_game']) assert.ok(names.includes(name), `no ${name} in ${names}`);
    for (const { properties } of milestones) {
      assert.deepEqual([properties.app, properties.app_version], ['steam', VERSION]);
      assert.match(String(properties.$current_url), new RegExp(`^${server}/`));
    }
    const strangers = addresses.filter(
      (address) => !/^(http:\/\/(127\.0\.0\.1|colonyte\.com):|data:|blob:)/.test(address),
    );
    assert.deepEqual(strangers, []);
  });
}

async function playOnPhone() {
  const { page, join } = await openApp('ios', LANDSCAPE);
  const story = report.story('a phone', () => [page]);

  await story('the back button leaves the app on the start screen, and opens the pause menu in the game', async () => {
    assert.equal(await page.locator('.m-quit').count(), 0);
    assert.equal(await pressBack(page), false);
    await join('Bora');
    assert.equal(await pressBack(page), true);
    await window(page).getByRole('heading', { name: en.pause.title }).waitFor();
  });

  await story('it goes back from the guide to the pause menu, and from there to the game', async () => {
    await window(page).getByRole('link', { name: en.menu.guide }).tap();
    await page.locator('dialog iframe').waitFor();
    assert.equal(await pressBack(page), true);
    await window(page).getByRole('heading', { name: en.pause.title }).waitFor();
    assert.equal(await pressBack(page), true);
    await isInGame(page);
  });

  await story('the device knows the age, so the chat asks for nothing but its rules', async () => {
    await evaluate(page, 'window.ageOfPlayer=16');
    await page.tap('.tb.talk');
    await isChatOpen(page);
    await page.locator('.ch-write input').fill('hello from a phone');
    await page.tap('.ch-send');
    await window(page).getByText(en.chat.ageKnown).waitFor();
    assert.equal(await page.getByLabel(en.chat.birthYear).count(), 0);
    await page.getByRole('button', { name: en.chat.rulesAccept }).tap();
    await sent(page, 'hello from a phone').waitFor();
    await page.tap('.tb.talk');
    await isChatOpen(page);
    assert.equal(await pressBack(page), true);
    await waitUntil(page, '!hud.chat.isOpen');
  });

  await story('a blow lets the phone vibrate', async () => {
    const before = (await callsOf(page, 'vibrate')).length;
    await sendDev(page, { hurt: 5 });
    await waitUntil(page, `calls.filter(([name])=>name==='vibrate').length>${before}`);
    for (const [pattern] of await callsOf(page, 'vibrate'))
      assert.ok(
        (pattern as number[]).every((ms) => Number.isInteger(ms) && ms > 0),
        String(pattern),
      );
  });
}

async function playAsChild() {
  const { page, join } = await openApp('android', PHONE);
  await report.step(
    'a child, whose age the device knows, finds the chat closed',
    async () => {
      await join('Mina');
      await evaluate(page, 'window.ageOfPlayer=11');
      await page.tap('.tb.talk');
      await isChatOpen(page);
      await page.locator('.ch-write input').fill('can I come too?');
      await page.tap('.ch-send');
      await page.getByText(en.chat.ageKnown).waitFor();
      await page.getByRole('button', { name: en.chat.rulesAccept }).tap();
      await page.getByRole('heading', { name: en.chat.closedTitle }).waitFor();
      assert.equal(await pressBack(page), true);
      await isInGame(page);
      await page.locator('.tb.talk').waitFor({ state: 'hidden' });
    },
    () => [page],
  );
}

await Promise.all([playOnComputer(), playOnPhone(), playAsChild()]);
report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
