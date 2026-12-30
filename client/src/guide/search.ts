// The search of the guide: headings, rows of tables, list items and paragraphs.
import { find, findChapters } from './find.ts';

/** A place in the page that can be found. */
interface Entry {
  element: HTMLElement;
  /** Title of its chapter. */
  chapter: string;
  heading: string;
  text: string;
  /** The text as it is compared with the words. */
  searchText: string;
  hasHeading: boolean;
}

const SEARCHABLE = 'h2,h3,tbody tr,li,p,.cal-r,.beast,.zones article,details,.facts>div';
/** These are found as a whole, so their parts are left out. */
const WHOLE = '.beast,.zones article,details';
const HEADING = 'h2,h3';
const HEADING_WITHIN = 'th,summary,h3,b,[role=rowheader]';
const MAX_HEADING_LENGTH = 60;
const MAX_HITS = 8;
/** How long the place that was found stays marked. */
const HIGHLIGHT_MS = 2600;

/** Makes texts comparable: lower case, without accents, and with one kind of i for Turkish and English. */
const normalize = (text: string) =>
  text
    .toLocaleLowerCase(document.documentElement.lang)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('\u0131', 'i');

const isPartOfWhole = (element: HTMLElement) =>
  element.matches('h3,p,li') && !!element.closest(WHOLE) && !element.matches('.beast,article');

function createEntry(element: HTMLElement, chapter: string): Entry {
  const isHeading = element.matches(HEADING);
  const inner = element.querySelector<HTMLElement>(HEADING_WITHIN) ?? element;
  const heading = (isHeading ? element : inner).textContent!.trim();
  // biome-ignore lint/performance/useDomNodeTextContent: innerText leaves hidden text out and separates table cells
  const text = element.innerText.replace(/\s+/g, ' ').trim();
  return {
    element,
    chapter,
    heading: heading.length > MAX_HEADING_LENGTH ? `${heading.slice(0, MAX_HEADING_LENGTH - 2)}…` : heading,
    text,
    searchText: normalize(text),
    hasHeading: isHeading || inner !== element,
  };
}

const createIndex = (): Entry[] =>
  findChapters().flatMap((chapter) => {
    const title = chapter.querySelector('h2')!.textContent!;
    return [...chapter.querySelectorAll<HTMLElement>(SEARCHABLE)]
      .filter((element) => !isPartOfWhole(element))
      .map((element) => createEntry(element, title));
  });

/** How well an entry fits the words; 0 when one of them is missing. */
function scoreOf(entry: Entry, words: string[]): number {
  if (!words.every((word) => entry.searchText.includes(word))) return 0;
  const heading = normalize(entry.heading);
  let score = words.every((word) => heading.includes(word)) ? 4 : 1;
  if (heading.startsWith(words[0]!)) score += 2;
  if (entry.hasHeading) score += 1;
  if (entry.element.matches('h2')) score += 2;
  return score;
}

const findEntries = (index: Entry[], words: string[]): Entry[] =>
  index
    .map((entry) => ({ entry, score: scoreOf(entry, words) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_HITS)
    .map(({ entry }) => entry);

/** The line under the heading of a hit: chapter and text. */
function detailsOf({ element, chapter, heading, text }: Entry): string {
  if (element.matches('h2')) return '';
  const rest = text.startsWith(heading) ? text.slice(heading.length).trim() : text;
  return `${chapter}${rest ? ` · ${rest}` : ''}`;
}

function highlight(element: HTMLElement) {
  element.classList.remove('lit');
  // Reading the layout restarts the animation.
  void element.offsetWidth;
  element.classList.add('lit');
  setTimeout(() => element.classList.remove('lit'), HIGHLIGHT_MS);
}

function scrollTo(element: HTMLElement) {
  const reducesMotion = matchMedia('(prefers-reduced-motion:reduce)').matches;
  element.scrollIntoView({
    block: element.matches(HEADING) ? 'start' : 'center',
    behavior: reducesMotion ? 'auto' : 'smooth',
  });
}

export function startSearch() {
  const input = find<HTMLInputElement>('#q');
  const list = find<HTMLUListElement>('#hits');
  /** Created with the first search, because reading all texts takes time. */
  let index: Entry[] | null = null;
  let hits: Entry[] = [];
  /** Position of the hit that the arrow keys selected, or -1. */
  let selected = -1;

  const setListOpen = (isOpen: boolean) => {
    list.hidden = !isOpen;
    input.setAttribute('aria-expanded', String(isOpen));
  };

  const goTo = (position: number) => {
    const hit = hits[position];
    if (!hit) return;
    if (hit.element instanceof HTMLDetailsElement) hit.element.open = true;
    setListOpen(false);
    input.blur();
    scrollTo(hit.element);
    highlight(hit.element);
  };

  const createHit = (entry: Entry, position: number) => {
    const item = document.createElement('li');
    const heading = document.createElement('b');
    const details = document.createElement('span');
    item.role = 'option';
    item.id = `hit${position}`;
    heading.textContent = entry.heading;
    details.textContent = detailsOf(entry);
    item.append(heading, details);
    item.addEventListener('mousedown', (event) => {
      // Otherwise the field would lose the focus, and the list would close too early.
      event.preventDefault();
      goTo(position);
    });
    return item;
  };

  const createNoHits = () => {
    const item = document.createElement('li');
    item.className = 'none';
    item.textContent = list.dataset.none!;
    return item;
  };

  const search = () => {
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    selected = -1;
    input.removeAttribute('aria-activedescendant');
    if (!words.length) {
      setListOpen(false);
      return;
    }
    index ??= createIndex();
    hits = findEntries(index, words);
    list.replaceChildren(...(hits.length ? hits.map(createHit) : [createNoHits()]));
    setListOpen(true);
  };

  /** Moves the selection with the arrow keys, around the ends of the list. */
  const select = (position: number) => {
    selected = position;
    [...list.children].forEach((item, other) => {
      item.setAttribute('aria-selected', String(other === selected));
    });
    input.setAttribute('aria-activedescendant', `hit${selected}`);
  };
  const nextPosition = () => (selected + 1) % hits.length;
  const previousPosition = () => (selected <= 0 ? hits.length : selected) - 1;

  input.addEventListener('input', search);
  input.addEventListener('focus', () => {
    if (input.value) search();
  });
  input.addEventListener('blur', () => setListOpen(false));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      input.value = '';
      search();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      goTo(Math.max(0, selected));
      return;
    }
    const isArrow = event.key === 'ArrowDown' || event.key === 'ArrowUp';
    if (!isArrow || !hits.length) return;
    event.preventDefault();
    select(event.key === 'ArrowDown' ? nextPosition() : previousPosition());
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || document.activeElement === input) return;
    event.preventDefault();
    input.focus();
  });
}
