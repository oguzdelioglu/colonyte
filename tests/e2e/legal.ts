// The pages about the law: complete in every language, and the form that deletes an account with the key of this browser or
// with a code from another device. Silent, opens no window. First: npm run build
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { LANGUAGE_CODES, LANGUAGES, type Language, type LegalPage } from '../../client/src/i18n/languages.ts';
import { OWNER } from '../../client/src/legal/facts.ts';
import { LEGAL_LANGUAGES } from '../../client/src/legal/languages.ts';
import { PAGE_IS_READY } from './lib/conditions.ts';
import { evaluate, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, joinFromMenu, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { auditPage, findWrongMarks, isClean, OTHER_LANGUAGE } from './lib/text-page.ts';
import { ENGLISH, en, messagePattern, TURKISH } from './lib/texts.ts';

const LOCALES: Record<Language, string> = { en: ENGLISH, tr: TURKISH };
const PAGES: readonly LegalPage[] = ['privacy', 'terms', 'erase'];
const READY_MS = 30_000;
/** What only the owner of the game can fill in. */
const GAPS = [OWNER.name, OWNER.address, OWNER.email].filter((fact) => !fact).length;

const { erase } = LEGAL_LANGUAGES.en;
const ERASE_PATH = LANGUAGES.en.legalPaths.erase;

limitTime(80);
const report = new Report();
const testGame = await TestGame.start();
const { url } = testGame.stage;

async function visit(language: Language, name: LegalPage, screen: Screen) {
  const page = await testGame.openPage(screen, { locale: LOCALES[language] });
  await page.goto(url + LANGUAGES[language].legalPaths[name]);
  const audit = await auditPage(page);
  assert.ok(isClean(audit), JSON.stringify(audit));
  assert.equal(await page.locator('html').getAttribute('lang'), language);
  assert.equal(await page.locator('h1').textContent(), LEGAL_LANGUAGES[language][name].title);
  assert.equal(await page.locator('.gap').count(), GAPS, 'what is missing has to be marked');

  const paths = await page
    .locator('a[href^="/"]')
    .evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute('href')!))]);
  for (const path of paths) assert.equal((await page.request.get(url + path)).status(), 200, path);
  for (const other of PAGES.filter((one) => one !== name))
    assert.ok(paths.includes(LANGUAGES[language].legalPaths[other]), `no link to ${other}`);

  if (!screen.touch) assert.deepEqual(await findWrongMarks(page), []);
  await page.locator('.lang').click();
  await page.waitForURL((address) => address.pathname === LANGUAGES[OTHER_LANGUAGE[language]].legalPaths[name]);
  await page.close();
}

/** Begins to play in this browser, which then has an account. */
async function play(page: Page, name: string) {
  await page.goto(`${url}/?q=low`);
  await waitUntil(page, PAGE_IS_READY, READY_MS);
  await joinFromMenu(page, name);
}

const lineOf = (page: Page, name: string) => page.locator('#accounts li').filter({ hasText: name });

/** Presses the button of an account twice and waits for the good news. */
async function eraseAccount(page: Page, name: string) {
  const line = lineOf(page, name);
  await line.getByRole('button', { name: erase.now, exact: true }).click();
  await line.getByRole('button', { name: erase.sure, exact: true }).click();
  await page.getByText(messagePattern(erase.done, { name })).waitFor();
  assert.equal(await line.count(), 0);
}

const visits = LANGUAGE_CODES.flatMap((language) => PAGES.map((name) => ({ language, name })));
await report.step('the three pages are complete in every language, on a computer and on a phone', async () => {
  await Promise.all(visits.map(({ language, name }) => visit(language, name, DESKTOP)));
  await Promise.all(visits.map(({ language, name }) => visit(language, name, PHONE)));
});

const [own, device, stranger, childPage] = await Promise.all([
  testGame.openPage(DESKTOP),
  testGame.openPage(DESKTOP),
  testGame.openPage(PHONE),
  testGame.openPage(DESKTOP),
]);

await Promise.all([
  report.step('the account of this browser is deleted with two presses, and the game begins anew', async () => {
    await play(own, 'Clover');
    await own.goto(url + ERASE_PATH);
    await lineOf(own, 'Clover')
      .getByText(messagePattern(erase.about, { life: 1 }))
      .waitFor();
    await eraseAccount(own, 'Clover');
    await own.getByText(erase.none).waitFor();
    assert.doesNotMatch(await evaluate<string>(own, 'JSON.stringify(localStorage)'), /Clover/);
    await own.goto(`${url}/?q=low`);
    await waitUntil(own, PAGE_IS_READY, READY_MS);
    assert.equal(await evaluate(own, 'session.token'), '', 'the cookie has brought the key back');
    for (const page of ['privacy', 'terms'] as const)
      assert.equal(await own.locator(`.m-foot a[href="${LANGUAGES.en.legalPaths[page]}"]`).count(), 1, page);
  }),

  report.step('a code from another device deletes that account, and whoever plays there is told', async () => {
    await play(device, 'Nettle');
    await device.keyboard.press('Escape');
    await device.getByText(en.account.devices, { exact: true }).click();
    await waitUntil(device, `/^\\w{4}-\\w{4}$/.test(document.querySelector('.transfer .code').textContent)`);
    const code = (await device.locator('.transfer .code').textContent())!;

    await stranger.goto(url + ERASE_PATH);
    await stranger.getByText(erase.none).waitFor();
    const tryCode = async (text: string) => {
      await stranger.getByLabel(erase.code).fill(text);
      await stranger.getByRole('button', { name: erase.find, exact: true }).tap();
    };
    await tryCode('AAAA-BBBB');
    await stranger.getByText(erase.wrong).waitFor();
    await tryCode(code.toLowerCase());
    await lineOf(stranger, 'Nettle').waitFor();
    assert.equal(await stranger.getByText(erase.wrong).count(), 0);
    await eraseAccount(stranger, 'Nettle');
    await device.getByText(en.account.erased).waitFor();
  }),

  report.step('the profile of a child has no button, and without the server the page says so', async () => {
    await play(childPage, 'Ladybird');
    await evaluate(childPage, `localStorage.setItem('colonyte.child','1')`);
    await childPage.goto(url + ERASE_PATH);
    await lineOf(childPage, 'Ladybird').getByText(erase.child).waitFor();
    assert.equal(await childPage.locator('#accounts button').count(), 0);
    await childPage.route('**/api/erase', (route) => route.abort());
    await childPage.reload();
    await childPage.getByText(erase.offline).waitFor();
  }),
]);

// a wrong code is answered with 404, and the last page cannot reach the server
report.checkConsole(testGame.consoleErrors(/Failed to load resource/));
await testGame.close();
report.finish();
