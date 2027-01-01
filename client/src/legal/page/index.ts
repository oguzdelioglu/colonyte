// The pages about the law as complete pages. The build calls this once for every page and language.
import { headTags, icon } from '../../guide/page/html.ts';
import { LANGUAGE_CODES, LANGUAGES, type Language, type LegalPage } from '../../i18n/languages.ts';
import { REPO, SITE } from '../../links.ts';
import { logo } from '../../ui/dom.ts';
import { CHANGED } from '../facts.ts';
import { createErase } from './erase.ts';
import { link, linkTo, type Section } from './parts.ts';
import { createPrivacy } from './privacy.ts';
import { createTerms } from './terms.ts';
import { createText, type LegalText } from './text.ts';

const SECTIONS: Record<LegalPage, (text: LegalText) => Section[]> = {
  privacy: createPrivacy,
  terms: createTerms,
  erase: createErase,
};
export const LEGAL_PAGES = Object.keys(SECTIONS) as LegalPage[];

function header(page: LegalPage, { language, legal }: LegalText): string {
  const contents = `<button class="toc-b" type="button" aria-expanded="false" aria-controls="toc">${icon('layers')}<span>${legal.page.contents}</span></button>`;
  const languages = LANGUAGE_CODES.filter((code) => code !== language).map((code) => {
    const { name, legalPaths } = LANGUAGES[code];
    return `<a class="lang" href="${legalPaths[page]}" hreflang="${code}" lang="${code}">${name}</a>`;
  });
  return `<header class="top"><a class="mark" href="/" aria-label="COLONYTE">${logo()}</a>${contents}${languages.join('')}<a class="btn go" href="/">${legal.page.play}</a></header>`;
}

/** Title, day, what the page is about, and for the long ones the most important things in a few lines. */
function opening(page: LegalPage, { legal, date, fill }: LegalText): string {
  const own = legal[page];
  const short = 'short' in own ? `<ul class="short">${own.short.map((line) => `<li>${line}</li>`).join('')}</ul>` : '';
  const day = `<p class="day">${fill(legal.page.asOf, { date: date(CHANGED[page]) })}</p>`;
  return `<header class="opening"><h1>${own.title}</h1>${day}<p class="intro">${own.intro}</p>${short}</header>`;
}

function footer(page: LegalPage, text: LegalText): string {
  const { language, legal } = text;
  const others = LEGAL_PAGES.filter((other) => other !== page).map((other) => linkTo(other, text));
  const guide = link(LANGUAGES[language].guidePath, legal.page.guide);
  const history = link(`${REPO}/commits/main/client/src/legal/locales/${language}.ts`, legal.page.history);
  return `<footer><nav class="links" aria-label="${legal.page.others}">${[...others, guide, history].join('')}</nav></footer>`;
}

/** The content of the body. */
export function render(page: LegalPage, language: Language): string {
  const text = createText(language);
  const { legal } = text;
  const sections = SECTIONS[page](text);
  const contents = sections.map(({ id, title }) => `<li><a href="#${id}">${title}</a></li>`).join('');
  const chapters = sections.map(({ id, title, body }) => `<section id="${id}"><h2>${title}</h2>${body}</section>`);
  return [
    `<a class="skip" href="#start">${legal.page.skip}</a>`,
    header(page, text),
    `<div class="page"><nav id="toc" aria-label="${legal.page.contents}"><ol><li><b>${legal[page].title}</b><ul>${contents}</ul></li></ol></nav>`,
    `<main id="start">${opening(page, text)}${chapters.join('\n')}</main></div>`,
    footer(page, text),
  ].join('\n');
}

export function head(page: LegalPage, language: Language): string {
  const { title, description } = createText(language).legal[page];
  return headTags({
    title: `${title} · COLONYTE`,
    description,
    address: SITE + LANGUAGES[language].legalPaths[page],
    translations: LANGUAGE_CODES.map((code) => [code, SITE + LANGUAGES[code].legalPaths[page]] as const),
  });
}
