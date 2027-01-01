// Checks for the pages that are only text: the guide and the pages about the law.
import type { Page } from 'playwright-core';
import type { Language } from '../../../client/src/i18n/languages.ts';

/** Where the link in the bar on top leads to. */
export const OTHER_LANGUAGE: Record<Language, Language> = { en: 'tr', tr: 'en' };

/** Overflow, repeated ids, dead links inside the page, placeholders without a value, pictures that do not open. */
export const auditPage = (page: Page) =>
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
      unfilled: document.body.textContent!.match(/\{[a-zA-Z]+\}|undefined|NaN|<!--/g) ?? [],
      brokenPictures: pictures.filter((picture) => !picture.naturalWidth).map((picture) => picture.src),
      pictureCount: pictures.length,
    };
  });

/** Whether the audit has found nothing. */
export const isClean = (audit: Awaited<ReturnType<typeof auditPage>>) =>
  audit.overflow <= 0 &&
  !audit.repeatedIds.length &&
  !audit.deadLinks.length &&
  !audit.unfilled.length &&
  !audit.brokenPictures.length;

/** Every section in the list marks itself, by click and by scrolling. Returns the ones that do not. */
export const findWrongMarks = (page: Page) =>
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
