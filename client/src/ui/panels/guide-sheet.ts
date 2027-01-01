// The game guide in a window. With a gamepad nobody can use another tab, and an app has none: then the guide comes to the
// player.
import { languageInfo, t } from '../../i18n/index.ts';
import { openLinksOutside, pageAddress } from '../../platform/addresses.ts';
import { shell } from '../../platform/shell.ts';
import { createElement, icon, padCapOf, usesPad } from '../dom.ts';
import { backButton, closeSheet, sheet } from './sheet.ts';

/** A chapter counts as open when its heading is at most this far below the upper edge (px). */
const CHAPTER_LINE = 140;

/** Goes to the chapter before or after the one that is open. */
function turnPage(frame: HTMLIFrameElement, step: number) {
  const chapters = [...(frame.contentDocument?.querySelectorAll('main > section') ?? [])];
  const open = chapters.findLastIndex((chapter) => chapter.getBoundingClientRect().top < CHAPTER_LINE);
  const next = chapters[Math.max(0, Math.min(chapters.length - 1, open + step))];
  next?.scrollIntoView({ behavior: 'instant' });
}

/** The ways back to the game are of no use in the window. With a gamepad the keys in the texts become its buttons. */
function prepare(guide: Document) {
  const { documentElement: page } = guide;
  openLinksOutside(guide);
  // after a click in the guide its page has the keyboard, and the window would not hear of this key
  guide.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented) closeSheet();
  });
  page.classList.add('in-game');
  if (!usesPad()) return;
  for (const cap of page.querySelectorAll<HTMLElement>('[data-k]')) {
    const picture = padCapOf(cap.dataset.k!);
    if (picture) cap.innerHTML = picture;
  }
}

/** For the links to the guide. Returns whether it has opened in a window; otherwise the browser follows the link. */
export function openGuideHere(event: Event, onClose: () => void = () => {}): boolean {
  if (!shell && !usesPad()) return false;
  event.preventDefault();
  sheet(
    () => {
      const frame: HTMLIFrameElement = createElement('iframe', 'guide-frame', {
        src: pageAddress(languageInfo().guidePath),
        title: t('menu.guide'),
        onload: () => frame.contentDocument && prepare(frame.contentDocument),
      });
      const turn = (step: number, label: 'tour.back' | 'tour.next') =>
        createElement(
          'button',
          'btn',
          { type: 'button', 'aria-label': t(label), 'data-turn': step, onclick: () => turnPage(frame, step) },
          icon('fold'),
        );
      return [frame, createElement('div', 'guide-foot', {}, turn(-1, 'tour.back'), backButton(), turn(1, 'tour.next'))];
    },
    onClose,
    { className: 'guide-window' },
  );
  return true;
}
