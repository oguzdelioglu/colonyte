// What the game stores about its players.
import { LATER_CHAT } from '../../../../shared/chat-rules.ts';
import { list, paragraphs } from '../../guide/page/html.ts';
import { COUNTING_POLICIES } from '../../links.ts';
import { createOwner, link, links, linkTo, type Section } from './parts.ts';
import type { LegalText } from './text.ts';

/** On a phone every row is a block of its own, and its cells say what they are about. */
function storedTable({ legal: { privacy }, fill }: LegalText): string {
  const { stored, rows } = privacy;
  const cell = (label: string, text: string) => `<td data-label="${label}">${fill(text)}</td>`;
  const body = rows.map(
    ({ name, what, purpose, time }) =>
      `<tr><th scope="row">${name}</th>${cell(stored.what, what)}${cell(stored.purpose, purpose)}${cell(stored.time, time)}</tr>`,
  );
  const head = ['', stored.what, stored.purpose, stored.time].map((name) => `<th scope="col">${name}</th>`).join('');
  return `<div class="scroll"><table class="stored"><thead><tr>${head}</tr></thead><tbody>${body.join('')}</tbody></table></div>`;
}

/** The countries in which the chat opens later than usual. */
function laterTable({ legal: { privacy }, fill, countries }: LegalText): string {
  const rows = LATER_CHAT.map(
    ({ age, countries: codes }) =>
      `<div><dt>${fill(privacy.ageFrom, { n: age })}</dt><dd>${countries(codes)}</dd></div>`,
  );
  return `<dl class="ages">${rows.join('')}</dl>`;
}

export function createPrivacy(text: LegalText): Section[] {
  const { legal, fill } = text;
  const { privacy } = legal;
  const [chatFrom, ...others] = privacy.age.map((paragraph) => fill(paragraph));
  const { google, posthog } = privacy.statisticsLinks;
  return [
    createOwner(text),
    { id: 'stored', title: privacy.storedTitle, body: storedTable(text) },
    { id: 'others', title: privacy.othersTitle, body: paragraphs(...privacy.others.map((one) => fill(one))) },
    { id: 'browser', title: privacy.browserTitle, body: list(...privacy.browser.map((one) => fill(one))) },
    {
      id: 'statistics',
      title: privacy.statisticsTitle,
      body:
        paragraphs(...privacy.statistics) +
        links(link(COUNTING_POLICIES.google, google), link(COUNTING_POLICIES.posthog, posthog)),
    },
    { id: 'partners', title: privacy.partnersTitle, body: list(...privacy.partners.map((one) => fill(one))) },
    { id: 'age', title: privacy.ageTitle, body: paragraphs(chatFrom!) + laterTable(text) + paragraphs(...others) },
    { id: 'rights', title: privacy.rightsTitle, body: paragraphs(...privacy.rights) + links(linkTo('erase', text)) },
    { id: 'changes', title: privacy.changesTitle, body: paragraphs(privacy.changes) },
  ];
}
