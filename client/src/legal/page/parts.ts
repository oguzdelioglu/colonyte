// What the pages about the law share: sections, links between them, and who answers for the game.

import { paragraphs, terms } from '../../guide/page/html.ts';
import { LANGUAGES, type LegalPage } from '../../i18n/languages.ts';
import { escapeHtml } from '../../ui/dom.ts';
import { OWNER } from '../facts.ts';
import type { LegalText } from './text.ts';

export interface Section {
  id: string;
  title: string;
  /** HTML */
  body: string;
}

export const link = (href: string, label: string) => `<a class="link" href="${href}">${label}</a>`;

/** A link to another one of these pages, in the same language. */
export const linkTo = (page: LegalPage, { language, legal }: LegalText) =>
  link(LANGUAGES[language].legalPaths[page], legal[page].title);

/** A line with links below a text. */
export const links = (...all: string[]) => `<p class="links">${all.join('')}</p>`;

/** Both pages with rules say whom they come from. Whatever the owner has not given yet stands there as a gap. */
export function createOwner({ legal: { owner, page } }: LegalText): Section {
  const given = (value: string) => (value ? escapeHtml(value) : `<span class="gap">${page.gap}</span>`);
  const facts = terms([
    [owner.account, link(OWNER.accountUrl, OWNER.account)],
    [owner.name, given(OWNER.name)],
    [owner.address, given(OWNER.address)],
    [owner.email, given(OWNER.email)],
    [owner.contact, `${link(OWNER.contactUrl, owner.contactLink)}<small>${owner.contactNote}</small>`],
  ]);
  return { id: 'owner', title: owner.title, body: `${paragraphs(owner.text)}<dl class="owner">${facts}</dl>` };
}
