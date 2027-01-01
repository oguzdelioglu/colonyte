// The rules for everybody who plays. Those of the chat are the ones that the game shows before the first message.
import { list, paragraphs } from '../../guide/page/html.ts';
import { CHAT_RULES } from '../../i18n/chat-rules.ts';
import { REPO } from '../../links.ts';
import { createOwner, link, links, linkTo, type Section } from './parts.ts';
import type { LegalText } from './text.ts';

const LICENSE = `${REPO}/blob/main/LICENSE`;

export function createTerms(text: LegalText): Section[] {
  const { legal, fill, t } = text;
  const { terms } = legal;
  return [
    createOwner(text),
    {
      id: 'who',
      title: terms.whoTitle,
      body: paragraphs(...terms.who.map((one) => fill(one))) + links(linkTo('privacy', text)),
    },
    { id: 'account', title: terms.accountTitle, body: paragraphs(...terms.account) },
    {
      id: 'rules',
      title: terms.rulesTitle,
      body: paragraphs(terms.rules) + list(...CHAT_RULES.map((rule) => t(rule))),
    },
    { id: 'fair', title: terms.fairTitle, body: list(...terms.fair) },
    { id: 'otherwise', title: terms.otherwiseTitle, body: paragraphs(...terms.otherwise) },
    { id: 'own', title: terms.ownTitle, body: paragraphs(terms.own) },
    { id: 'game', title: terms.gameTitle, body: paragraphs(terms.game) + links(link(LICENSE, terms.license)) },
    { id: 'promise', title: terms.promiseTitle, body: paragraphs(...terms.promise) },
    { id: 'end', title: terms.endTitle, body: paragraphs(terms.end) + links(linkTo('erase', text)) },
    { id: 'changes', title: terms.changesTitle, body: paragraphs(terms.changes) },
  ];
}
