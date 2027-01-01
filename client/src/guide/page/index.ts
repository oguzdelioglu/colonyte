// The game guide as a static page. The build calls this once per language; adding a language needs no change here.
import { LANGUAGE_CODES, LANGUAGES, type Language } from '../../i18n/languages.ts';
import { REPO, SITE } from '../../links.ts';
import { logo } from '../../ui/dom.ts';
import { type Chapter, chapters } from './chapters.ts';
import { headTags, IMAGES, icon } from './html.ts';
import { createText, type Text } from './text.ts';

const tableOfContents = (all: readonly Chapter[]) =>
  all
    .map(({ title, sections }) => {
      const links = sections.map((section) => `<li><a href="#${section.id}">${section.title}</a></li>`).join('');
      return `<li><b>${title}</b><ul>${links}</ul></li>`;
    })
    .join('');

/** Links to the guide in every other language. */
const languageLinks = (current: Language) =>
  LANGUAGE_CODES.filter((code) => code !== current)
    .map((code) => {
      const { name, guidePath } = LANGUAGES[code];
      return `<a class="lang" href="${guidePath}" hreflang="${code}" lang="${code}">${name}</a>`;
    })
    .join('');

function searchBox({ g }: Text): string {
  const label = g('page.search');
  const input = `<input id="q" type="search" autocomplete="off" placeholder="${label}" role="combobox" aria-expanded="false" aria-controls="hits">`;
  const results = `<ul id="hits" role="listbox" hidden data-none="${g('page.noResults')}"></ul>`;
  return `<div class="find"><label class="sr" for="q">${label}</label>${input}${results}</div>`;
}

function header(text: Text): string {
  const { g, language } = text;
  const contentsButton = `<button class="toc-b" type="button" aria-expanded="false" aria-controls="toc">${icon('layers')}<span>${g('page.chapters')}</span></button>`;
  return `<header class="top"><a class="mark" href="/" aria-label="COLONYTE">${logo()}</a>${contentsButton}${searchBox(text)}${languageLinks(language)}<a class="btn go" href="/">${g('page.play')}</a></header>`;
}

const hero = ({ g }: Text) =>
  `<div class="hero"><img src="${IMAGES}hero.webp" alt="" width="1920" height="900" fetchpriority="high"><div><h1>${g('page.title')}</h1><p>${g('page.subtitle')}</p></div></div>`;

function footer({ g, t, language }: Text): string {
  const { privacy, terms } = LANGUAGES[language].legalPaths;
  const links = [
    [REPO, t('menu.source')],
    [privacy, t('account.privacy')],
    [terms, t('account.terms')],
  ].map(([href, label]) => `<a class="link" href="${href}">${label}</a>`);
  return `<footer><a class="btn go" href="/">${g('page.back')}</a><p class="links">${links.join('')}</p></footer>`;
}

/** The content of the page's body. */
export function render(language: Language): string {
  const text = createText(language);
  const { g } = text;
  const all = chapters(text);
  const sections = all
    .flatMap((chapter) => chapter.sections)
    .map(({ id, title, body }) => `<section id="${id}"><h2>${title}</h2>${body}</section>`);
  return [
    `<a class="skip" href="#start">${g('page.skip')}</a>`,
    header(text),
    hero(text),
    `<div class="page"><nav id="toc" aria-label="${g('page.chapters')}"><ol>${tableOfContents(all)}</ol></nav><main>${sections.join('\n')}</main></div>`,
    footer(text),
  ].join('\n');
}

export function head(language: Language): string {
  const { g } = createText(language);
  return headTags({
    title: g('page.metaTitle'),
    description: g('page.metaDescription'),
    address: SITE + LANGUAGES[language].guidePath,
    translations: LANGUAGE_CODES.map((code) => [code, SITE + LANGUAGES[code].guidePath] as const),
  });
}
