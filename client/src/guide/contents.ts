// The list of contents: marks the chapter the reader is in, and opens and closes on a phone.
import { find, findChapters } from './find.ts';

/** A chapter counts as open when its top is so near to the place where a link would put it. */
const SLACK = 24;
/** So near to the end of the page the last chapter is open. */
const END_SLACK = 4;

const pixels = (value: string) => parseFloat(value) || 0;

export function startContents() {
  const contents = find<HTMLElement>('#toc');
  const openButton = find<HTMLButtonElement>('.toc-b');
  const openChapterLabel = openButton.querySelector('span')!;
  const defaultLabel = openChapterLabel.textContent!;
  const chapters = findChapters();
  const links = new Map([...contents.querySelectorAll('a')].map((link) => [link.hash.slice(1), link]));

  let openChapter = '';
  /**
   * The chapter a link just led to. It stays marked until the reader scrolls: near the end of the page it may never
   * reach the top.
   */
  let pinnedChapter = '';

  /** Height at which a link puts the top of a chapter: scroll padding and margin. */
  const chapterLine = () =>
    pixels(getComputedStyle(document.documentElement).scrollPaddingTop) +
    pixels(getComputedStyle(chapters[0]!).scrollMarginTop) +
    SLACK;

  const chapterAtLine = () => {
    const isAtEnd = innerHeight + scrollY > document.documentElement.scrollHeight - END_SLACK;
    if (isAtEnd) return chapters.at(-1)!.id;
    const line = chapterLine();
    const isAboveLine = (chapter: HTMLElement) => chapter.getBoundingClientRect().top < line;
    return chapters.filter(isAboveLine).at(-1)?.id ?? '';
  };

  /** Beside the text the list scrolls along with the reader. */
  const scrollToLink = (link: HTMLElement) => {
    if (getComputedStyle(contents).position !== 'sticky') return;
    const top = link.offsetTop - contents.clientHeight / 2;
    if (Math.abs(top - contents.scrollTop) > contents.clientHeight / 3) contents.scrollTop = top;
  };

  const markChapter = () => {
    const chapter = pinnedChapter || chapterAtLine();
    if (chapter === openChapter) return;
    links.get(openChapter)?.removeAttribute('aria-current');
    openChapter = chapter;
    const link = links.get(chapter);
    link?.setAttribute('aria-current', 'true');
    openChapterLabel.textContent = link?.textContent ?? defaultLabel;
    if (link) scrollToLink(link);
  };

  const pinAddress = () => {
    const chapter = decodeURIComponent(location.hash.slice(1));
    pinnedChapter = links.has(chapter) ? chapter : '';
    markChapter();
  };

  const unpin = () => {
    if (!pinnedChapter) return;
    pinnedChapter = '';
    markChapter();
  };

  const setListOpen = (isOpen: boolean) => {
    contents.classList.toggle('on', isOpen);
    openButton.setAttribute('aria-expanded', String(isOpen));
  };

  followScrolling(markChapter, unpin);
  addEventListener('hashchange', pinAddress);
  contents.addEventListener('click', (event) => {
    const link = (event.target as Element).closest('a');
    if (!link) return;
    pinnedChapter = link.hash.slice(1);
    markChapter();
    setListOpen(false);
  });
  openButton.addEventListener('click', () => setListOpen(!contents.classList.contains('on')));
  pinAddress();
  keepChapterInOtherLanguage(() => openChapter);
}

/**
 * `onScroll` runs at most once per frame and also when the chapters move by themselves, `onReaderScroll` when the reader
 * and not a link moves the page.
 */
function followScrolling(onScroll: () => void, onReaderScroll: () => void) {
  let isWaiting = false;
  const scheduleScroll = () => {
    if (isWaiting) return;
    isWaiting = true;
    requestAnimationFrame(() => {
      isWaiting = false;
      onScroll();
    });
  };
  addEventListener('scroll', scheduleScroll, { passive: true });
  // pictures arrive, and in the window of the game the page has no head
  new ResizeObserver(scheduleScroll).observe(document.body);
  addEventListener('wheel', onReaderScroll, { passive: true });
  addEventListener('touchmove', onReaderScroll, { passive: true });
  document.addEventListener('keydown', (event) => {
    const isScrollKey = /^(Arrow|Page|Home|End| )/.test(event.key);
    if (isScrollKey && document.activeElement !== find('#q')) onReaderScroll();
  });
  document.addEventListener('pointerdown', (event) => {
    const isOnScrollBar = event.clientX >= document.documentElement.clientWidth;
    if (isOnScrollBar) onReaderScroll();
  });
}

/** The link to the other language leads to the same chapter, and the game remembers the language. */
function keepChapterInOtherLanguage(openChapter: () => string) {
  const link = find<HTMLAnchorElement>('.lang');
  link.addEventListener('click', () => {
    const chapter = openChapter();
    if (chapter) link.hash = chapter;
    try {
      localStorage.setItem('colonyte.lang', link.lang);
    } catch {
      // Storage is blocked, for example in a private window.
    }
  });
}
