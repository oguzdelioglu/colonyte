// Game guide and the links of the start screen: opens the built package with the file code of the server itself.
// Silent, opens no window. First: npm run build
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright-core';
import { LANGUAGES, type Language } from '../../client/src/i18n/languages.ts';
import { launch } from '../../scripts/browser.ts';
import { serveStatic } from '../../server/static.ts';
import { limitTime, Report } from './lib/report.ts';
import { openPage, type Screen } from './lib/test-game.ts';
import { ENGLISH, en, TURKISH, tr } from './lib/texts.ts';

const BROWSER_LOCALES: Record<Language, string> = { en: ENGLISH, tr: TURKISH };
const OTHER_LANGUAGE: Record<Language, Language> = { en: 'tr', tr: 'en' };

limitTime(60);
const report = new Report();
const serveFile = serveStatic(process.env.DIST ?? 'dist');
const server = createServer((request, response) => void serveFile(request, response));
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const browser = await launch(true);

/** The details are printed only when the check fails. */
const check = (name: string, passed: boolean, detail?: unknown) =>
  report.check(name, passed, passed ? '' : JSON.stringify(detail));

async function open(path: string, screen: Screen, language: Language) {
  const opened = await openPage(browser, screen, { locale: BROWSER_LOCALES[language] });
  opened.page.setDefaultTimeout(8000);
  await opened.page.goto(origin + path);
  return opened;
}

/** Overflow, repeated ids, dead links inside the page, placeholders without a value, pictures that do not open. */
const auditPage = (page: Page) =>
  page.evaluate(async () => {
    const ids = [...document.querySelectorAll('[id]')].map((element) => element.id);
    const pictures = [...document.images];
    for (const picture of pictures) picture.loading = 'eager';
    await Promise.all(pictures.map((picture) => picture.decode().catch(() => {})));
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      repeatedIds: ids.filter((id, index) => ids.indexOf(id) !== index),
      deadLinks: [...document.querySelectorAll('a[href^="#"]')]
        .map((link) => link.getAttribute('href')!.slice(1))
        .filter((id) => !ids.includes(id)),
      unfilled: document.body.textContent!.match(/\{[a-z]+\}|undefined|NaN|<!--/g) ?? [],
      brokenPictures: pictures.filter((picture) => !picture.naturalWidth).map((picture) => picture.src),
      pictureCount: pictures.length,
    };
  });

/** Every section in the list marks itself, by click and by scrolling. Returns the ones that do not. */
const findWrongMarks = (page: Page) =>
  page.evaluate(async () => {
    const waitTwoFrames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const markedLink = () => document.querySelector('#toc [aria-current]')?.getAttribute('href');
    const wrong: string[] = [];
    const links = [...document.querySelectorAll<HTMLAnchorElement>('#toc a')];
    document.documentElement.style.scrollBehavior = 'auto';
    for (const link of links) {
      link.click();
      await waitTwoFrames();
      if (markedLink() !== link.getAttribute('href')) wrong.push(`click ${link.hash} → ${markedLink()}`);
    }
    for (const link of links) {
      const section = document.querySelector(link.hash)!;
      dispatchEvent(new WheelEvent('wheel'));
      section.scrollIntoView();
      await waitTwoFrames();
      const isAtEnd = innerHeight + scrollY > document.documentElement.scrollHeight - 4;
      if (!isAtEnd && markedLink() !== link.getAttribute('href')) wrong.push(`scroll ${link.hash} → ${markedLink()}`);
    }
    document.documentElement.style.scrollBehavior = '';
    return wrong;
  });

/** Opens the list of sections on a phone and goes to one of them. */
async function goToSectionOnPhone(page: Page) {
  await page.locator('.toc-b').click();
  await page.locator('#toc a[href="#combat"]').click();
  return page
    .waitForFunction(() => Math.abs(document.querySelector('#combat')!.getBoundingClientRect().top) < 200, undefined, {
      timeout: 5000,
    })
    .then(
      () => true,
      () => false,
    );
}

interface GuideVisit {
  language: Language;
  screen: Screen;
  /** Typed in capitals, for Turkish without its special letters. */
  typed: string;
  /** Expected in the first result, in lower case. */
  expected: string;
}

async function visitGuide({ language, screen, typed, expected }: GuideVisit) {
  const path = LANGUAGES[language].guidePath;
  const { page, errors } = await open(path, screen, language);

  const audit = await auditPage(page);
  const isClean =
    audit.overflow <= 0 &&
    !audit.repeatedIds.length &&
    !audit.deadLinks.length &&
    !audit.unfilled.length &&
    !audit.brokenPictures.length;
  check(`${path} layout is clean, ${audit.pictureCount} pictures`, isClean && audit.pictureCount > 20, audit);
  check(`${path} is in the language ${language}`, (await page.locator('html').getAttribute('lang')) === language);

  await page.locator('#q').fill(typed);
  const firstResult = (await page.locator('#hits li').first().textContent()) ?? '';
  check(`${path} search`, firstResult.toLocaleLowerCase(language).includes(expected), firstResult);
  await page.locator('#q').press('Enter');
  await page.waitForTimeout(900);
  const scrolled = await page.evaluate(() => scrollY);
  check(`${path} goes to the result`, scrolled > 500, scrolled);

  if (screen.touch) {
    const hasArrived = await goToSectionOnPhone(page);
    check(`${path} list of sections`, hasArrived && !(await page.locator('#toc').isVisible()));
  } else {
    const wrongMarks = await findWrongMarks(page);
    check(`${path} the table of contents marks the right section`, !wrongMarks.length, wrongMarks);
  }

  await page.locator('.lang').click();
  await page.waitForURL((url) => url.pathname === LANGUAGES[OTHER_LANGUAGE[language]].guidePath);
  check(`${path} the language link keeps the section`, new URL(page.url()).hash.length > 1, page.url());
  check(`${path} no errors in the console`, !errors.length, errors);
}

const measureStartScreen = (page: Page) =>
  page.evaluate(() => {
    const [top, main, foot] = ['.m-top', '.m-main', '.m-foot'].map((selector) => {
      const { left, top, right, bottom } = document.querySelector(selector)!.getBoundingClientRect();
      return { left, top, right, bottom };
    }) as [Box, Box, Box];
    interface Box {
      left: number;
      top: number;
      right: number;
      bottom: number;
    }
    const overlaps = (a: Box, b: Box) =>
      a.left < b.right && b.left < a.right && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const isOutside = (box: Box) =>
      box.left < 0 || box.right > innerWidth + 1 || box.top < 0 || box.bottom > innerHeight + 1;
    return {
      guideLink: document.querySelector('.m-guide')!.getAttribute('href'),
      sourceLink: document.querySelector('.m-foot a')!.getAttribute('href'),
      hasOverlap: overlaps(top, main) || overlaps(main, foot),
      hasBoxOutside: [top, main, foot].some(isOutside),
      boxes: [top, main, foot],
    };
  });

async function visitStartScreen(screen: Screen, language: Language) {
  const { page } = await open('/', screen, language);
  await page.locator('a.m-guide').waitFor();
  const start = await measureStartScreen(page);
  const hasLinks =
    start.guideLink === LANGUAGES[language].guidePath && start.sourceLink!.startsWith('https://github.com/');
  check(
    `start screen ${screen.width}×${screen.height}: links to the guide and the source code`,
    hasLinks && !start.hasOverlap && !start.hasBoxOutside,
    start,
  );
  if (process.env.SHOT) await page.screenshot({ path: `.shots/start-${screen.width}.png` });
}

await Promise.all([
  visitGuide({
    language: 'tr',
    screen: { width: 1366, height: 800 },
    typed: 'KRALICE',
    expected: String(tr.creatures.queen).toLocaleLowerCase('tr'),
  }),
  visitGuide({
    language: 'en',
    screen: { width: 390, height: 844, touch: true },
    typed: 'MANTIS',
    expected: en.creatures.mantis.toLowerCase(),
  }),
]);
await visitStartScreen({ width: 1366, height: 768 }, 'tr');
await visitStartScreen({ width: 390, height: 844, touch: true }, 'en');
await visitStartScreen({ width: 844, height: 390, touch: true }, 'tr');
await visitStartScreen({ width: 360, height: 640, touch: true }, 'tr');
await browser.close();
server.close();
report.finish();
